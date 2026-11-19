export const goalDefinitions={daily:[
 {id:'capture10',name:'Первый квартал',text:'Захвати 100 разных домов',kind:'captures',target:100,cash:15000,xp:200,destination:'Map'},
 {id:'capture40',name:'Расширение владений',text:'Захвати 400 разных домов',kind:'captures',target:400,cash:35000,xp:400,destination:'Map'},
 {id:'income50',name:'Доход работает',text:'Собери $500 дохода домов',kind:'income',target:500,cash:15000,xp:200,destination:'Income'}],weekly:[
 {id:'capture200',name:'Новый район',text:'Захвати 4 000 разных домов',kind:'captures',target:4000,cash:100000,xp:1000,destination:'Map'},
 {id:'capture750',name:'Город растёт',text:'Захвати 15 000 разных домов',kind:'captures',target:15000,cash:250000,xp:2000,destination:'Map'},
 {id:'income1000',name:'Устойчивая экономика',text:'Собери $20 000 дохода домов',kind:'income',target:20000,cash:75000,xp:1000,destination:'Income'}]};
export function goalPeriod(kind,now=Date.now()){const date=new Date(now);let start=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate());if(kind==='weekly')start-=((date.getUTCDay()+6)%7)*86400000;return {id:new Date(start).toISOString().slice(0,10),end:start+(kind==='weekly'?7:1)*86400000};}
export function goalsStatus(p,kind='daily',now=Date.now()){const period=goalPeriod(kind,now),data=p.recurringGoals?.[kind],current=data?.id===period.id?data:{};return {...period,kind,goals:goalDefinitions[kind].map(g=>({...g,gear:current.rewards?.[g.id]||null,progress:Math.min(g.target,current[g.kind]||0),claimed:!!current.claims?.includes(g.id)}))};}

export function goalsSummary(p,now=Date.now()){const goals=['daily','weekly'].flatMap(kind=>goalsStatus(p,kind,now).goals);return {cashRemaining:goals.filter(g=>!g.claimed).reduce((n,g)=>n+g.cash,0),total:goals.length,remaining:goals.filter(g=>!g.claimed&&g.progress<g.target).length,ready:goals.filter(g=>!g.claimed&&g.progress>=g.target).length};}
