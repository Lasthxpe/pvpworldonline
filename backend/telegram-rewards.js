import {randomBytes,randomUUID} from 'node:crypto';
import {tokenHash} from './security.js';
import {grantShopProduct} from '../economy-core.js';
import {settleOwnerIncome,checkpointOwnerIncome} from '../world-systems.js';
import {telegramReward,telegramMember} from '../assets/telegram-reward-rules.js';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export const telegramState=g=>g.state.telegram??={links:{},challenges:{},claims:{}};
export const telegramAvailable=(g,p)=>!!p&&!p.ai&&!p.deleted&&!g.state.accountLifecycle?.[p.id];
export function telegramProfile(user){
 if(!user||!Number.isSafeInteger(user.id)||user.id<=0||user.is_bot)throw fail('Нужен личный Telegram-аккаунт.');
 const clean=(s,n)=>typeof s==='string'?s.replace(/[\p{Cc}]/gu,'').slice(0,n):'';
 return {id:String(user.id),firstName:clean(user.first_name,64),lastName:clean(user.last_name,64),username:clean(user.username,64),languageCode:clean(user.language_code,35),isPremium:user.is_premium===true};
}
function challenge(g,hash,now=Date.now()){const t=telegramState(g).challenges[hash];if(!t||t.expiresAt<=now||t.usedAt||!telegramAvailable(g,g.state.players[t.gameAccountId]))throw fail('Ссылка истекла. Открой подарок заново в игре.');return t;}
export function createTelegramChallenge(g,p,now=Date.now()){
 if(!telegramAvailable(g,p))throw fail('Подарок недоступен для этого персонажа.',403);const s=telegramState(g);if(s.claims[p.id])return {claimed:true};
 for(const [key,t]of Object.entries(s.challenges))if(t.gameAccountId===p.id||t.expiresAt<=now)delete s.challenges[key];
 if(Object.keys(s.challenges).length>=2000)throw fail('Сейчас много запросов. Попробуй чуть позже.',429);
 const token='g_'+randomBytes(24).toString('base64url'),hash=tokenHash(token);s.challenges[hash]={gameAccountId:p.id,createdAt:now,expiresAt:now+15*60000,consentedAt:now};return {token,expiresAt:now+15*60000};
}
export function startTelegramLink(g,hash,user,now=Date.now()){
 const t=challenge(g,hash,now),s=telegramState(g),profile=telegramProfile(user),id=t.gameAccountId,claim=s.claims[id];if(claim)throw fail('Подарок уже получен.');
 if(Object.values(s.claims).some(c=>c.telegramUserId===profile.id))throw fail('Этот Telegram уже получил подарок. Повторная выдача недоступна.');
 const old=Object.values(s.links).find(l=>l.telegramUserId===profile.id&&l.gameAccountId!==id);if(old){if(old.rewardClaimed||old.expiresAt>now)throw fail('Этот Telegram уже связан с другим персонажем.');delete s.links[old.gameAccountId];}
 if(t.telegramUserId&&t.telegramUserId!==profile.id)throw fail('Эта ссылка уже открыта другим аккаунтом. Начни заново в игре.');
 t.telegramUserId=profile.id;s.links[id]={gameAccountId:id,telegramUserId:profile.id,profile,channel:telegramReward.channel,challengeHash:hash,linkedAt:now,lastSeenAt:now,consentedAt:t.consentedAt,expiresAt:t.expiresAt,membershipVerified:false,membershipStatus:'unchecked',rewardClaimed:false};return id;
}
export function verifyTelegramLink(g,hash,user,member,now=Date.now()){
 const t=challenge(g,hash,now),s=telegramState(g),profile=telegramProfile(user),link=s.links[t.gameAccountId];if(!link||link.challengeHash!==hash||link.telegramUserId!==profile.id||t.telegramUserId!==profile.id)throw fail('Сначала открой свою ссылку из игры.');
 if(String(member?.user?.id)!==profile.id)throw fail('Не удалось проверить именно твой аккаунт.');
 link.profile=profile;link.lastSeenAt=now;link.lastCheckedAt=now;link.membershipStatus=member.status;link.membershipVerified=telegramMember(member);if(link.membershipVerified)link.verifiedAt=now;return link.membershipVerified;
}
export function claimTelegramReward(g,p,hash,member,checkedAt,now=Date.now()){
 if(!telegramAvailable(g,p))throw fail('Получатель сейчас недоступен.',403);const s=telegramState(g);if(s.claims[p.id])return s.claims[p.id];
 const t=challenge(g,hash,now),link=s.links[p.id];if(t.gameAccountId!==p.id||!link||link.challengeHash!==hash||t.telegramUserId!==link.telegramUserId)throw fail('Привязка изменилась. Открой подарок заново.');
 if(now-checkedAt>15000||checkedAt>now+1000||String(member?.user?.id)!==link.telegramUserId||!telegramMember(member))throw fail('Подпишись на канал и проверь подписку ещё раз.');
 if(Object.values(s.claims).some(c=>c.telegramUserId===link.telegramUserId))throw fail('На этот Telegram подарок уже выдавался.');
 settleOwnerIncome(g,p);grantShopProduct(g,p,{kind:'premium',days:telegramReward.premiumDays},now);checkpointOwnerIncome(g,p);g._citySummaries?.delete(p.id);
 p.skins??=[];if(!p.skins.includes(telegramReward.skin))p.skins.push(telegramReward.skin);
 const receipt={receiptId:randomUUID(),rewardKey:telegramReward.key,gameAccountId:p.id,telegramUserId:link.telegramUserId,membershipVerified:true,rewardClaimed:true,verifiedAt:checkedAt,claimedAt:now,skin:telegramReward.skin,premiumDays:telegramReward.premiumDays,premiumUntil:p.commerce.premiumUntil};
 s.claims[p.id]=receipt;Object.assign(link,{membershipVerified:true,membershipStatus:member.status,verifiedAt:checkedAt,lastCheckedAt:checkedAt,rewardClaimed:true,claimedAt:now,receiptId:receipt.receiptId});t.usedAt=now;
 p.telegramRewardNotice={id:receipt.receiptId,at:now,seen:false};return receipt;
}
export function telegramRewardStatus(g,p,now=Date.now()){
 const s=g.state.telegram,receipt=s?.claims[p.id],link=s?.links[p.id],pending=Object.entries(s?.challenges||{}).find(([,t])=>t.gameAccountId===p.id&&!t.usedAt&&t.expiresAt>now),current=link&&(receipt||pending?.[0]===link.challengeHash)?link:null;
 return {claimed:!!receipt,membershipVerified:!!current?.membershipVerified,profile:current?{firstName:current.profile.firstName,username:current.profile.username}:null,expiresAt:pending?.[1].expiresAt||null,pending:!!pending,skinOwned:p.skins?.includes(telegramReward.skin)||false,premiumUntil:p.commerce?.premiumUntil||0,receiptId:receipt?.receiptId||null};
}
