const fetch=globalThis.fetch;
globalThis.fetch=(url,options)=>{const u=new URL(String(url));if(!['127.0.0.1','[::1]','localhost'].includes(u.hostname))throw Error('External HTTP forbidden in isolated payment tests');return fetch(url,options);};
