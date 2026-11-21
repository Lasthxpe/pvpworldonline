// Loopback client only. Never opens PostgreSQL or writes a world snapshot.
import fs from 'node:fs/promises';

try{
 const file=process.argv[2];if(!file||process.argv.length!==3)throw Error('Usage: node scripts/payment-operations.mjs PRIVATE_ACTION_JSON|--stdin');
 let text='';if(file==='--stdin'){for await(const part of process.stdin){text+=part;if(Buffer.byteLength(text)>4096)throw Error('Invalid input');}}else{const st=await fs.lstat(file);if(!st.isFile()||st.size>4096||process.platform!=='win32'&&((st.mode&0o077)!==0||st.uid!==process.getuid()))throw Error('Action file must be a private regular file owned by this user');text=await fs.readFile(file,'utf8');}
 const token=process.env.PAYMENT_OPERATIONS_TOKEN||'';if(token.length<32)throw Error('A dedicated PAYMENT_OPERATIONS_TOKEN is required');
 const port=Number(process.env.PAYMENT_OPERATIONS_PORT||process.env.PORT||8770);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid loopback port');
 const action=JSON.parse(text);
 const r=await fetch(`http://127.0.0.1:${port}/api/payments/operations`,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(action),signal:AbortSignal.timeout(30000)});
 const result=await r.json();if(!r.ok)throw Error('Operation refused (HTTP '+r.status+'). Inspect private operator evidence; do not issue a different request ID blindly.');
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e instanceof SyntaxError?'Invalid action JSON':e.message?.startsWith('Operation refused')||e.message?.startsWith('Usage:')||e.message?.startsWith('Action file')||e.message?.startsWith('A dedicated')||e.message?.startsWith('Invalid loopback')?e.message:'Payment operation failed; retain the request ID and inspect the server before retrying.');process.exitCode=1;}
