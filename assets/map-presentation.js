// Reduce captured-house HSL saturation by 10%, preserving lightness and identity.
export function territoryColor(color){
 const hsl=/^hsl\(\s*([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%\s*\)$/.exec(color||'');if(hsl)return `hsl(${hsl[1]},${Number(hsl[2])*.9}%,${hsl[3]}%)`;
 const hex=/^#([0-9a-f]{6})$/i.exec(color||'');if(!hex)return color||'#adb2b5';const rgb=[0,2,4].map(i=>parseInt(hex[1].slice(i,i+2),16)),mid=(Math.max(...rgb)+Math.min(...rgb))/2;return '#'+rgb.map(v=>Math.round(mid+(v-mid)*.9).toString(16).padStart(2,'0')).join('');
}
export const mapModelSpan=vehicle=>vehicle==='foot'?12:['drodster','primus','camry','huesla','kubatura','brabus','royce'].includes(vehicle)?21:null;
export const playerPinVisible=zoom=>zoom<16.2;

export const mapAircraftScale=vehicle=>['heli','jet'].includes(vehicle)?2.5:1;
