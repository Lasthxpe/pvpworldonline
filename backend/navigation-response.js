// Route feedback is presentation only. The final packet is sent after durable commit.
export async function streamNavigation(res,preview,commit){
 res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no','X-Content-Type-Options':'nosniff'});
 res.flushHeaders?.();res.write(JSON.stringify({preview})+'\n');
 try{const result=await commit();if(!res.destroyed)res.end(JSON.stringify({result})+'\n');}
 catch(error){if(!res.destroyed)res.end(JSON.stringify({error:error.message||'Не удалось начать движение',status:error.status||400})+'\n');}
}
