import {shopProducts} from '../economy-rules.js';
import {commercialPlacement} from './commerce-rules.js';
export function validPurchaseIntent(value,now=Date.now()){
 if(!value||!shopProducts.some(p=>p.id===value.product)||!['product','gift'].includes(value.kind)||!Number.isFinite(value.at)||value.at>now+60000||now-value.at>86400000)return null;
 if(value.kind==='gift'&&(!value.recipient||!value.wishId))return null;
 return {kind:value.kind,product:value.product,placement:commercialPlacement(value.placement),at:value.at,...(value.owner?{owner:value.owner}:{}),...(value.kind==='gift'?{recipient:value.recipient,wishId:value.wishId}:{})};
}
export function rememberPurchaseIntent(value){const intent=validPurchaseIntent({...value,at:Date.now()});try{if(intent)sessionStorage.setItem('pvp-commerce-intent',JSON.stringify(intent));}catch{}return intent;}
export function rememberedPurchaseIntent(){try{const intent=validPurchaseIntent(JSON.parse(sessionStorage.getItem('pvp-commerce-intent')||'null'));if(!intent)sessionStorage.removeItem('pvp-commerce-intent');return intent;}catch{return null;}}
