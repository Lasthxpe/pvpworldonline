export const initialOnlineBlock='// No listener has accepted clients yet. Keep ordinary offline characters inactive.\ngame.online=new Set();game.activePlayers=game.online;\n';
export function initialOnlineSource(url,raw,variant){
 if(!['reference','candidate'].includes(variant))throw Error('Invalid initial-online variant');
 if(!url.endsWith('/server.js'))return raw;const s=raw.replaceAll('\r\n','\n'),needle='const tickTimer=setInterval(()=>{';
 if(s.split(needle).length!==2||s.includes(initialOnlineBlock))throw Error('Initial-online source mismatch');
 return variant==='candidate'?s.replace(needle,initialOnlineBlock+needle):raw;
}
