import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import {Engine} from '../../engine.js';
import {PostgresStore} from '../store.js';
import {Runtime} from '../runtime.js';
import {acceptLegal,legalAccepted,legalRelease} from '../legal.js';

test('new disclosure acceptance persists across reopen without financial or ownership changes',
 {skip:!process.env.COINREMITTER_TEST_DATABASE_URL},async()=>{
  const options={databaseURL:process.env.COINREMITTER_TEST_DATABASE_URL,world:'legal-release-'+randomUUID()};
  let store=await new PostgresStore(options).open();
  try{
   const game=new Engine([],{nearest:p=>({point:p})}),player=game.join('synthetic-legal','Synthetic Legal');
   const old=JSON.parse(await fs.readFile(new URL('../../legal/versions/1.0/release.json',import.meta.url),'utf8'));
   const historic={version:old.version,hash:old.hash,adult:true,at:123,method:'test',notice:'privacy-presented'};
   player.legalAcceptance=historic;game.state.legalAcceptanceHistory={[player.id+':'+old.hash]:{player:player.id,...historic}};
   await store.commit(game.state,{reason:'legal.synthetic-initial'});
   const financial=async()=>{
    const results=[];
    for(const table of ['currency_ledger','wallets','building_ownership','command_receipts']){
     const {rows}=await store.pool.query('SELECT to_jsonb(t) AS row FROM '+table+' t WHERE world_id=$1 ORDER BY to_jsonb(t)::text',[store.world]);
     results.push(rows);
    }
    return results;
   };
   const before=await financial(),revision=store.revision,cash=player.cash,runtime=new Runtime(game,store);
   assert.equal(legalAccepted(player),false);
   await runtime.run(g=>acceptLegal(g.state,g.state.players[player.id],{hash:legalRelease.hash,adult:true},'test',456),{reason:'legal.synthetic-accept'});
   assert.equal(store.revision,revision+1);assert.deepEqual(await financial(),before);
   await store.close();store=await new PostgresStore(options).open();
   const restored=await store.load(),current=restored.players[player.id];
   assert.equal(legalAccepted(current),true);assert.equal(current.legalAcceptance.version,'1.1');assert.equal(current.cash,cash);
   assert.equal(restored.legalAcceptanceHistory[player.id+':'+old.hash].at,123);
   assert.equal(restored.legalAcceptanceHistory[player.id+':'+legalRelease.hash].at,456);
   assert.deepEqual(await financial(),before);
  }finally{await store.close();}
 });
