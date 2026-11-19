import pg from '/app/node_modules/pg/lib/index.js';
const {Pool}=pg;
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1}),c=await pool.connect();
try{
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const tables=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
 const result={format:1,tables:{}};
 for(const {tablename:t} of tables){const quoted='"'+t.replaceAll('"','""')+'"';result.tables[t]=(await c.query(`SELECT count(*)::text AS rows,coalesce(sum(('x'||substr(md5(row_to_json(t)::text),1,15))::bit(60)::bigint)::numeric,0)::text AS fingerprint FROM ${quoted} t`)).rows[0];}
 result.migrations=(await c.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
 result.worlds=(await c.query('SELECT id,revision::text FROM worlds ORDER BY id')).rows;
 result.wallets=(await c.query('SELECT world_id,currency,count(*)::text AS wallets,sum(balance)::text AS balance FROM wallets GROUP BY world_id,currency ORDER BY world_id,currency')).rows;
 const bad=(await c.query('SELECT count(*)::int AS n FROM wallets WHERE balance<0')).rows[0].n;if(bad)throw Error('Invalid wallet balance');
 await c.query('COMMIT');console.log(JSON.stringify(result,null,2));
}finally{c.release();await pool.end();}
