// Observe only genuinely new server timestamps. Repainting the same packet must
// never restart the clock, and a delayed packet must never move time backwards.
export class CombatClock{
 constructor(){this.packet=-Infinity;this.base=0;this.at=0;this.ready=false;}
 observe(serverAt,now){if(!Number.isFinite(serverAt)||serverAt<=this.packet)return;const predicted=this.ready?this.time(now):serverAt;this.packet=serverAt;this.base=Math.max(serverAt,predicted);this.at=now;this.ready=true;}
 time(now){return this.base+Math.max(0,now-this.at);}
}
