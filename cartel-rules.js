// Initial playtest balance. Plantations have their own economy and fixed timer.
export const cartelRules=Object.freeze({version:1,unlockLevel:8,plantationHeadquartersLevel:2,maxMembers:20,maxPlantations:3,captureMs:60000,stabilizationMs:900000,payoutMs:600000,memberGraceMs:600000,activityWindowMs:86400000,activityCaptures:10,operationsCycles:6,operationsDailyCycles:6,attackNoticeCooldownMs:180000,maxAttemptMs:240000,createCost:0,creationCooldownMs:300000,financeLimit:256});
export const plantationTiers=Object.freeze({small:{name:'Малая',revenueCents:300000},medium:{name:'Средняя',revenueCents:600000},large:{name:'Крупная',revenueCents:1000000},estate:{name:'Большое поместье',revenueCents:3000000}});
// Fictional objectives on supported real roads, outside safe/PvP districts.
export const plantationSeeds=Object.freeze([
 {id:'yarkon',name:'Сады Яркона',location:'Тель-Авив · Яркон',center:[34.783417515537636,32.093497369509016],radius:100,tier:'small'},
 {id:'ayalon',name:'Долина Аялона',location:'Рамат-Ган · Аялон',center:[34.803950589742506,32.07895317956213],radius:100,tier:'medium'},
 {id:'old-port',name:'Южные террасы',location:'Тель-Авив · юг',center:[34.77319168974309,32.04450078222868],radius:100,tier:'large'},
 {id:'east-gardens',name:'Восточные сады',location:'Восточный округ',center:[34.8432896,32.1059748],radius:100,tier:'small'},
 {id:'northern-estate',name:'Северное поместье',location:'Северный округ · Рамат-ха-Шарон',center:[34.8161823,32.137984],radius:200,tier:'estate',kind:'cooperative',requiredPlayers:3,captureMs:300000},
 {id:'moscow-river',name:'Москворецкие террасы',location:'Москва · юг центра',center:[37.59996100404762,55.73096512789524],radius:100,tier:'small'},
 {id:'moscow-sokolniki',name:'Сады Сокольников',location:'Москва · Сокольники',center:[37.673995592645625,55.79405574627048],radius:100,tier:'medium'},
 {id:'moscow-izmailovo',name:'Измайловские угодья',location:'Москва · Измайлово',center:[37.782933815962295,55.78702061272757],radius:100,tier:'large'},
 {id:'moscow-estate',name:'Северная усадьба',location:'Москва · север',center:[37.55493813766243,55.83511504202431],radius:200,tier:'estate',kind:'cooperative',requiredPlayers:3,captureMs:300000}
]);
export const cartelEmblems=Object.freeze(['crown','shield','target','flag','star','spark']);

export function plantationCaptureRules(site){const d=site.definition||site;return {requiredPlayers:d.requiredPlayers||1,captureMs:d.captureMs||cartelRules.captureMs,maxAttemptMs:d.requiredPlayers>1?(d.captureMs||cartelRules.captureMs)*4:cartelRules.maxAttemptMs};}
