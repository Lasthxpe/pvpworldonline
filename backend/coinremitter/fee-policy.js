import {decimal,compare,digest,requireValue} from './values.js';

export function lowFeePolicy(rows,policy,targetPercent=10){
  requireValue(Array.isArray(rows)&&rows.length<=128,'fee_metadata');
  const selected=rows.filter(row=>row.coin_symbol===policy.asset);requireValue(selected.length===1,'fee_metadata');
  const row=selected[0];requireValue(row.network_name===policy.network,'fee_network');
  const low=row.fees?.low;
  requireValue(low?.transaction_fees_type==='flat'&&low.processing_fees_type==='percentage','fee_types');
  const flat=higher(low.transaction_fee,low.transaction_fee_with_gasstation);
  const percent=higher(low.processing_fee,low.processing_fee_with_gasstation);
  requireValue(Number.isSafeInteger(targetPercent)&&targetPercent>=1&&targetPercent<100,'fee_policy');
  requireValue(compare(percent,String(targetPercent))<0,'fee_policy');
  return {asset:policy.asset,flat,percent,targetPercent,speed:'low',sourceHash:digest({asset:policy.asset,network:row.network_name,low})};
}
function higher(normal,alternate){
  decimal(normal);if(alternate===undefined)return normal;
  decimal(alternate);return compare(normal,alternate)>=0?normal:alternate;
}
function margin(fee){
  const p=decimal(fee.percent),allowed=BigInt(fee.targetPercent)*10n**BigInt(p.scale)-p.n;
  requireValue(allowed>0n,'fee_policy');return {scale:p.scale,allowed};
}
export function feeMinimumCents(fee,rate){
  const flat=decimal(fee.flat),unit=decimal(rate),m=margin(fee);requireValue(unit.n>0n,'rate');
  const numerator=flat.n*10n**BigInt(unit.scale+m.scale)*10000n;
  const denominator=unit.n*10n**BigInt(flat.scale)*m.allowed;
  return (numerator+denominator-1n)/denominator;
}
export function feeWithinCap(due,fee){
  const gross=decimal(due),flat=decimal(fee.flat),m=margin(fee);requireValue(gross.n>0n,'due');
  return flat.n*10n**BigInt(gross.scale+m.scale)*100n<=gross.n*10n**BigInt(flat.scale)*m.allowed;
}
