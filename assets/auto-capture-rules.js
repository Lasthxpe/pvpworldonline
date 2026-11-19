// Shared entitlement check; never changes the player's stored energy.
export function autoCaptureEnergy(p,now=Date.now()){
 return (p.commerce?.premiumUntil||0)>now&&(p.commerce?.autoCapture?.endsAt||0)>now;
}

export function autoCaptureRefillLabel(a,now=Date.now()){
 const left=Math.max(0,Math.ceil(((a?.nextFillAt||0)-now)/1000));
 if(!left)return a?.seconds>0&&!a?.endsAt?'Час готов к запуску':'Следующий час — через 24 часа после запуска';
 return 'Следующий час через '+[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':');
}
