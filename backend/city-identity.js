// Stable city identity is independent of a map source's display language.
const groups=[
 ['moscow','Москва',['Moscow','Moskva','Москва']],
 ['tel-aviv','Тель-Авив',['278472603','Tel Aviv','Tel Aviv-Yafo','tel-aviv-yafo','Тель-Авив','תל אביב','תל אביב-יפו']],
 ['140377675','Нагария',['14089638681','Nahariyya','Nahariah','Nahariya','Нагария','נהריה']],
 ['29090735','Иерусалим',['Jerusalem','Иерусалим','ירושלים']],
 ['1656107649','Хайфа',['Haifa','Хайфа','חיפה']],
 ['27132996','Эйлат',['Eilat','Эйлат','אילת']],
];
const normalized=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s_–—-]+/g,' ').trim();
const aliases=new Map(groups.flatMap(([id,name,variants])=>[id,name,...variants].map(v=>[normalized(v),{id,name}])));
export const cityIdentity=value=>aliases.get(normalized(value));
export function normalizeWorldCities(points,players){
 const byOldId=new Map();
 for(const q of points){if(q.contestedZone)continue;const identity=cityIdentity(q.city)||cityIdentity(q.cityName);if(!identity)continue;byOldId.set(q.city||'tel-aviv',identity.id);q.city=identity.id;q.cityName=identity.name;}
 const key=id=>byOldId.get(id)||cityIdentity(id)?.id||id;
 for(const p of Object.values(players||{})){
  if(p.protection){const merged={};for(const [id,until]of Object.entries(p.protection))merged[key(id)]=Math.max(merged[key(id)]||0,until||0);p.protection=merged;}
  if(p.protectionPolicy){const merged={};for(const [id,policy]of Object.entries(p.protectionPolicy)){const k=key(id),prior=merged[k];if(!prior){merged[k]={...policy,covered:{...policy.covered}};continue;}
   // Retain every individually paid expiry. Merging cities must not grant coverage
   // to other houses, discard coverage, or charge for the same house twice.
   const preferred=(policy.until||0)>(prior.until||0)?policy:prior,covered={...prior.covered};for(const [point,until]of Object.entries(policy.covered||{}))covered[point]=Math.max(covered[point]||0,until);
   merged[k]={...preferred,until:Math.max(prior.until||0,policy.until||0),covered,auto:!!(prior.auto||policy.auto),paused:prior.auto&&!prior.paused||policy.auto&&!policy.paused?false:!!(prior.paused||policy.paused)};
  }p.protectionPolicy=merged;}
  if(p.protectionNotice?.city)p.protectionNotice.city=key(p.protectionNotice.city);
 }
}
