export const firstVehicleRules=Object.freeze({version:1,level:2,cash:3000,vehicle:'primus'});
export const firstVehiclePending=p=>!!p?.firstVehicle?.grantedAt&&!['completed','legacy'].includes(p.firstVehicle.status);
