export const telegramReward=Object.freeze({key:'telegram-community-v1',skin:'telegram-shadow',model:'telegram_shadow',name:'Тень Империи',premiumDays:3,channel:'pvpworldonline',bot:'pvpworldonlinebot'});
export const telegramMember=member=>['creator','administrator','member'].includes(member?.status)||member?.status==='restricted'&&member.is_member===true;
