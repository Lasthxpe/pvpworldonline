export function notificationBadge(value,kind='chat'){
 const count=Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;if(!count)return '';
 const labels={vehicle:'Нового транспорта',chat:'Новых сообщений',gear:'Новых предметов',reward:'Наград к получению',social:'Запросов в друзья',trade:'Входящих обменов',skill:'Свободных очков навыков',protection:'Городов с приостановленной автозащитой',cartel:'Событий картеля',menu:'Всего уведомлений'},type=Object.hasOwn(labels,kind)?kind:'menu';
 return `<em class="notification-badge ${type==='gear'?'gear-unread-badge':type==='chat'?'chat-unread-badge':'menu-notification-badge'}" data-kind="${type}" data-count="${count}" aria-label="${labels[type]}: ${count}">${count>99?'99+':count}</em>`;
}
