// Verified pedestrian-road positions in the frozen OpenStreetMap source.
export const moscowSpawnPoints=Object.freeze([{"id":"tverskaya","name":"Тверская","center":[37.60908736057373,55.76203245305827]},{"id":"dmitrovka","name":"Большая Дмитровка","center":[37.61292910045772,55.76407420357675]},{"id":"kuznetsky","name":"Кузнецкий Мост","center":[37.62070102973546,55.762024761410075]},{"id":"myasnitskaya","name":"Мясницкая","center":[37.635034991911915,55.76198869370833]},{"id":"maroseyka","name":"Маросейка","center":[37.637066214667115,55.75790554241879]}].map(p=>Object.freeze({...p,center:Object.freeze(p.center)})));
export const defaultSpawn=moscowSpawnPoints[0].center;
// Stable distribution: retries/reconnects cannot reroll an existing character.
export function selectSpawnPoint(id,points=moscowSpawnPoints){let hash=2166136261;for(const c of String(id)){hash=Math.imul(hash^c.codePointAt(0),16777619)>>>0;}return points[hash%points.length];}
