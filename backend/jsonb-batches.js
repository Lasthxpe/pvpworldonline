// Bound the FINAL UTF-8 JSON parameter, not JS string length or an estimated row
// size. Small batches also leave ample headroom for PostgreSQL's JSONB overhead.
export const JSONB_BATCH_BYTES=4*1024*1024;
export const JSONB_BATCH_ROWS=2000;
export function* jsonbBatches(rows,{maxBytes=JSONB_BATCH_BYTES,maxRows=JSONB_BATCH_ROWS}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<2||maxBytes>JSONB_BATCH_BYTES||!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>JSONB_BATCH_ROWS)throw Error('Invalid JSONB batch limits');
 let parts=[],bytes=2;
 for(const row of rows){
  const text=JSON.stringify(row);
  if(text===undefined)throw Error('JSONB record is not encodable');
  const size=Buffer.byteLength(text,'utf8');
  if(size+2>maxBytes)throw Object.assign(Error('A single JSONB record exceeds the safe encoded-byte limit'),{code:'JSONB_RECORD_TOO_LARGE'});
  if(parts.length&&(parts.length>=maxRows||bytes+1+size>maxBytes)){
   yield '['+parts.join(',')+']';parts=[];bytes=2;
  }
  bytes+=size+(parts.length?1:0);parts.push(text);
 }
 if(parts.length)yield '['+parts.join(',')+']';
}
// Sequential queries on the caller's connection: deliberately no BEGIN/COMMIT,
// parallelism or retained result rows. A later failure belongs to caller rollback.
export async function jsonbBulk(client,sql,world,rows,extra=[],limits){
 let rowCount=0;
 for(const payload of jsonbBatches(rows,limits)){
  const result=await client.query(sql,[world,payload,...extra]);
  rowCount+=result.rowCount||0;
 }
 return {rowCount};
}
