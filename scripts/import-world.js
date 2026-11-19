import fs from 'node:fs/promises';
import {PostgresStore} from '../backend/store.js';
import {config} from '../backend/config.js';
import {migrateSessions} from '../backend/security.js';

const file=process.argv[2];
if(!file||!process.env.DATABASE_URL)throw Error('Usage: DATABASE_URL=... node scripts/import-world.js path/to/world.json');
const store=await new PostgresStore(config()).open();
try{
 const existing=await store.pool.query('SELECT 1 FROM worlds WHERE id=$1',[store.world]);
 if(existing.rowCount)throw Error('Destination world already exists. Choose a new WORLD_ID.');
 const state=JSON.parse(await fs.readFile(file,'utf8'));
 if(!state.players||!state.owned)throw Error('Invalid game save');
 migrateSessions(state);
 await store.commit(state,{reason:'legacy.import'});
 console.log('Imported '+Object.keys(state.players).length+' characters and '+Object.keys(state.owned).length+' buildings into '+store.world);
}finally{await store.close();}
