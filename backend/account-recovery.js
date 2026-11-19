import {randomBytes} from 'node:crypto';
import {sessionPlayer,tokenHash} from './security.js';
import {requireFresh,secured,recoverySession} from './account-service.js';

const invalid=()=>Object.assign(Error('Резервный код недействителен или уже использован. Проверь код или войди через привязанный Google / Email.'),{status:401});
function codeHash(code){
 if(typeof code!=='string'||code.length>128)throw invalid();
 const value=code.replace(/[\s-]/g,'').toUpperCase();
 if(!/^PVPW[A-F0-9]{32}$/.test(value))throw invalid();
 return tokenHash('account-recovery:'+value);
}
function authorize(state,id,token,now){
 if(sessionPlayer(state,token,now)?.id!==id)throw Object.assign(Error('Войди в игру заново.'),{status:401});
 if(secured(state,id))requireFresh(state,token,now);
 if(state.accountLifecycle?.[id])throw Error('Сначала отмени удаление аккаунта.');
}
export function revokeRecoveryCode(state,id,token,now=Date.now()){
 authorize(state,id,token,now);
 for(const [hash,r]of Object.entries(state.accountRecovery||{}))if(r.playerId===id)delete state.accountRecovery[hash];
}
export function createRecoveryCode(state,id,token,now=Date.now()){
 revokeRecoveryCode(state,id,token,now);
 const code='PVPW-'+randomBytes(16).toString('hex').toUpperCase().match(/.{4}/g).join('-');
 state.accountRecovery??={};state.accountRecovery[codeHash(code)]={playerId:id,createdAt:now};
 return code;
}
export function consumeRecoveryCode(state,code,{token=null,ua='',confirmSwitch=false,now=Date.now()}={}){
 const hash=codeHash(code),entry=state.accountRecovery?.[hash];if(!entry)throw invalid();
 const current=sessionPlayer(state,token,now);
 if(current&&current.id!==entry.playerId&&confirmSwitch!==true)throw Object.assign(Error('Подтверди переход к другому персонажу. Прогресс персонажей не объединяется.'),{status:409});
 const next=recoverySession(state,entry.playerId,token,ua,'recovery-code',now);
 delete state.accountRecovery[hash];
 return next;
}
