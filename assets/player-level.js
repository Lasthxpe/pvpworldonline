export function levelTier(value){const n=Math.max(1,Math.min(50,Math.floor(Number(value)||1)));return n>=50?'legend':n>=40?'gold':n>=30?'violet':n>=20?'blue':n>=10?'mint':'silver';}
export function levelNumber(value){const n=Math.max(1,Math.min(50,Math.floor(Number(value)||1)));return `<b class="player-level-number level-${levelTier(n)}" aria-label="Уровень ${n}">${n}</b>`;}
