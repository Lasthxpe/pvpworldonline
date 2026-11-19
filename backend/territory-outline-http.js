export function outlineRequest(url){
 let range;try{range=JSON.parse(url.searchParams.get('range'));}catch{throw Error('Invalid territory range');}
 if(!Array.isArray(range)||range.length!==4||!range.every(n=>Number.isInteger(n)&&Math.abs(n)<=200000)||range[0]>range[2]||range[1]>range[3])throw Error('Invalid territory range');
 const since=Number(url.searchParams.get('since')||0),view=url.searchParams.get('view')||'';if(!Number.isSafeInteger(since)||since<0||view.length>256)throw Error('Invalid territory revision');return {range,since,view};
}
