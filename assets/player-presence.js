export function lastOnlineLabel(at,now=Date.now()){
 if(!Number.isFinite(at)||at<=0)return 'Не в сети';
 const minutes=Math.floor(Math.max(0,(now||Date.now())-at)/60000);
 if(minutes<1)return 'Был(а) только что';
 if(minutes<60)return `Был(а) ${minutes} мин. назад`;
 const date=new Date(at),today=new Date(now||Date.now()),yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
 const time=date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
 if(date.toDateString()===today.toDateString())return 'Был(а) сегодня в '+time;
 if(date.toDateString()===yesterday.toDateString())return 'Был(а) вчера в '+time;
 return 'Был(а) '+date.toLocaleDateString('ru-RU',{day:'numeric',month:'short',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})})+' в '+time;
}
