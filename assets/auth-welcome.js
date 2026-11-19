import {legalReady} from './legal-gate.js';
import {apiRequest} from './http-client.js';
import {mountAuth} from './account-ui.js';
import {captureReferralLink} from './referral-entry.js';
await legalReady;
window.rmrReferralReady??=captureReferralLink();
const join=document.querySelector('#join'),root=join.querySelector('[data-auth-root]');let installed=false;
async function init(){if(join.dataset.mode!=='welcome'||installed)return;installed=true;try{await window.rmrReferralReady;const status=await apiRequest('/api/auth/status',{sessionRequired:false});const recoveryFailed=new URL(location.href).searchParams.get('auth')==='recovery-failed';mountAuth(root,{status,initial:recoveryFailed?'recoverAccess':status.authenticated?'account':'welcome',initialError:recoveryFailed?(document.documentElement.lang==='en'?'Recovery failed. Use the Google account linked to your character, a backup code, or contact support.':'Не удалось восстановить доступ. Используй привязанный Google, резервный код или напиши в поддержку.'):'',account:false,purpose:recoveryFailed?'recover':status.authenticated?'link':'login',onGuest:async name=>{await window.pvpMarketingReady?.();await apiRequest('/api/auth/cancel',{body:{},retries:0,sessionRequired:false});await apiRequest('/api/join?scope=local',{body:{name},retries:0,sessionRequired:false});location.href='/';}});}catch(e){root.textContent=e.message;installed=false;}}
new MutationObserver(init).observe(join,{attributes:true,attributeFilter:['data-mode']});init();
