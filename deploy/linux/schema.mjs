import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import pg from '/app/node_modules/pg/lib/index.js';
const {Pool}=pg;
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1}),c=await pool.connect();
try{
 if(new URL(process.env.DATABASE_URL).hostname!=='db')throw Error('Expected dedicated Linux database service');
 const worlds=(await c.query("SELECT to_regclass('public.worlds') AS t")).rows[0].t;
 const world=worlds?(await c.query('SELECT metadata FROM worlds WHERE id=$1',[process.env.WORLD_ID])).rows[0]:null;
 if(!world)throw Error('Configured WORLD_ID is absent: restore the approved world before deployment');
 let repairRequired=false;
 if(world.metadata?.usBuildingGeometryVersion!==2)repairRequired=(await c.query("SELECT EXISTS(SELECT 1 FROM building_ownership WHERE world_id=$1 AND building_id LIKE 'us-omt-%' AND data->'mapPoint'->>'country'='US') AS needed",[process.env.WORLD_ID])).rows[0].needed;
 if(repairRequired){const {loadUSRepairEvidence}=await import('/app/backend/us-repair-evidence.js');await loadUSRepairEvidence({required:true,baseDir:'/app'});}
 const exists=(await c.query("SELECT to_regclass('public.schema_migrations') AS t")).rows[0].t;
 const rows=exists?(await c.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows:[];
 const files=(await fs.readdir('/app/backend/migrations')).filter(f=>f.endsWith('.sql')).sort(),pending=[];
 for(const row of rows)if(!files.includes(row.version))throw Error('Release omits applied migration: '+row.version);
 for(const file of files){const sql=await fs.readFile('/app/backend/migrations/'+file,'utf8'),checksum=createHash('sha256').update(sql).digest('hex'),old=rows.find(r=>r.version===file);if(old&&old.checksum!==checksum)throw Error('Applied migration changed: '+file);if(!old)pending.push({file,destructive:/\b(DROP|TRUNCATE|DELETE|UPDATE|ALTER)\b/i.test(sql)});}
 console.log(JSON.stringify({applied:rows.length,pending,privateUSRepairEvidence:repairRequired?'validated':'not-needed'}));
 if(pending.some(x=>x.destructive))throw Error('Manual review/recovery plan required for data-changing migration; old application must remain running');
 if(process.argv.includes('--apply')){
  const {PostgresStore}=await import('/app/backend/store.js');
  // Existing tracked/checksummed migration implementation and authoritative writer lock.
  // Deploy lock prevents a second release; stopped game cannot race these migrations.
  const store=await new PostgresStore({databaseURL:process.env.DATABASE_URL,world:process.env.WORLD_ID}).open();await store.close();
 }
}finally{c.release();await pool.end();}
