import {identifier,compare,requireValue,failure} from './values.js';
import {liveNetworks} from './multi-asset.js';

function fields(value,names){
 requireValue(value&&typeof value==='object'&&!Array.isArray(value),'operational_shape');
 requireValue(Object.keys(value).length===names.length&&names.every(key=>Object.hasOwn(value,key)),'operational_fields');
}
function credential(value,minimum){requireValue(typeof value==='string'&&value.length>=minimum&&value.length<=512&&!/[\u0000-\u001f\u007f]/.test(value),'operational_credentials');return value;}
function wallet(asset,policy,secrets){
 fields(policy,['wallet','network','minimumDeposit','minimumConfirmations']);fields(secrets,['key','password']);
 identifier(policy.wallet);requireValue(policy.network===liveNetworks[asset],'network_policy');
 requireValue(compare(policy.minimumDeposit,'0')>0,'minimum_policy');
 requireValue(/^\d{1,4}$/.test(String(policy.minimumConfirmations)),'confirmation_policy');
 const minimumConfirmations=Number(policy.minimumConfirmations);
 requireValue(minimumConfirmations>=1&&minimumConfirmations<=1000,'confirmation_policy');
 return {...policy,minimumConfirmations,merchant:null,key:credential(secrets.key,8),password:credential(secrets.password,6)};
}
// Qualification is the default. Only the private server bootstrap requests the
// explicit production profile; it still needs runtime authority and a latch.
export async function loadOperationalPolicy(files,{profile='qualification'}={}){
 try{
  const policy=await files.read('wallet-policy.json'),secrets=await files.read('wallet-secrets.json');
  fields(policy,['version','environment','checkout','settlement','maxFeePercent','wallets']);
  fields(secrets,['version','wallets']);requireValue(policy.version==='1'&&secrets.version==='1','operational_version');
  requireValue(['qualification','production'].includes(profile)&&policy.environment===profile,'operational_profile');
  requireValue(typeof policy.checkout==='boolean'&&typeof policy.settlement==='boolean','operational_flags');
  requireValue(!policy.checkout||policy.settlement,'operational_flags');
  requireValue(String(policy.maxFeePercent)==='10','operational_fee');
  const assets=Object.keys(policy.wallets);requireValue(assets.length>=1&&assets.length<=4,'operational_assets');
  fields(secrets.wallets,assets);const wallets={};
  for(const asset of assets){requireValue(Object.hasOwn(liveNetworks,asset),'operational_assets');wallets[asset]=wallet(asset,policy.wallets[asset],secrets.wallets[asset]);}
  return {environment:profile,enabled:policy.checkout,settlement:policy.settlement,maxFeePercent:10,wallets};
 }catch{throw failure('operational_configuration',503);}
}
