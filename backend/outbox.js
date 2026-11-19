export async function processOutbox(pool,world,limit=100){
 const c=await pool.connect();try{
  await c.query('BEGIN');
  const result=await c.query(`SELECT o.id,e.event_type,e.occurred_at FROM outbox o JOIN game_events e ON e.id=o.event_id WHERE e.world_id=$1 AND o.processed_at IS NULL AND o.available_at<=now() ORDER BY o.id FOR UPDATE OF o SKIP LOCKED LIMIT $2`,[world,limit]);
  for(const event of result.rows){
   await c.query(`INSERT INTO analytics_counts(world_id,day,event_type,count) VALUES($1,($2::timestamptz AT TIME ZONE 'UTC')::date,$3,1) ON CONFLICT(world_id,day,event_type) DO UPDATE SET count=analytics_counts.count+1`,[world,event.occurred_at,event.event_type]);
   await c.query('UPDATE outbox SET processed_at=now(),attempts=attempts+1 WHERE id=$1',[event.id]);
  }
  await c.query('COMMIT');return result.rowCount;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
