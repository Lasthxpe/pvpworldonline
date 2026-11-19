import {menuIconArt,hasMenuIcon} from './menu-icon-render.js';
// Approved menu art shares one atlas; small status glyphs retain crisp vector geometry.
const paths={
 menu:'M4 6h16M4 12h16M4 18h16',
 settings:'m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1ZM8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0',
 info:'M12 17v-5M12 7h.01M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0',
 chat:'M4 3h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-8l-6 4v-4H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM7 8h10M7 12h7',
 briefcase:'M8 7V4h8v3M3 8h18v12H3ZM3 12l7 2h4l7-2M10 12v4h4v-4',
 receipt:'M5 2h14v20l-3-2-4 2-4-2-3 2ZM8 7h8M8 11h8M8 15h5',
 bell:'M5 17h14l-2-4V8a5 5 0 0 0-10 0v5ZM10 21h4M12 2v1',
 bag:'M5 8h14l2 13H3ZM8 8V6a4 4 0 0 1 8 0v2M8 13h8v5H8Z',

 headquarters:'M3 21V9l9-6 9 6v12H3ZM8 21V11h8v10M8 15h8M5 7V2h6l-1 2 1 2H5M12 3v5',
 shop:'M3 9h18l-2-6H5L3 9ZM5 12v9h14v-9M9 21v-7h6v7',
 trade:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
 map:'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3ZM9 2v17M15 5v17',
 money:'M3 5h18v14H3ZM3 9h18M14 14h4M6 14h2',
 plantation:'M12 22V9M12 15C3 15 2 8 3 4c7 0 9 4 9 11ZM12 11c0-7 4-9 9-9 0 6-2 10-9 9M3 22h18M4 19h3M17 19h3',
 trophy:'M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v4a4 4 0 0 0 4 4M17 5h4v4a4 4 0 0 1-4 4M12 15v6M7 21h10',
 crown:'M3 7l5 4 4-7 4 7 5-4-2 12H5ZM5 22h14',
 diamond:'M6 3h12l4 6-10 13L2 9ZM2 9h20M8 3 6 9l6 13 6-13-2-6',
 energy:'m14 2-9 11h6l-1 9L20 9h-7Z',
 car:'m4 10 2-6h12l2 6M3 10h18v9H3ZM6 19v3M18 19v3M6 14h2M16 14h2M8 7h8',
 sport:'m3 12 4-6h10l4 6v7H3ZM7 19v3M17 19v3M3 12h18M6 15h3M15 15h3',
 suv:'M4 4h13l3 7v8H3V9ZM4 10h16M7 5v5M13 5v5M6 19v3M17 19v3M6 14h2M15 14h2',
 taxi:'M9 2h6v3H9M4 11l2-6h12l2 6M3 11h18v8H3ZM6 19v3M18 19v3M7 14h2M15 14h2',
 helicopter:'M3 3h18M12 3v5M9 8h7l5 6v3H9l-4-6H2M6 21h16M10 17v4M18 17v4M15 9v5h5',
 plane:'m12 2 2 8 8 5v3l-8-3v5l3 2H7l3-2v-5l-8 3v-3l8-5Z',
 rocket:'M9 16C5 9 12 2 21 3c1 9-6 16-13 13ZM8 12l-5 2v5l6-2M13 17l-2 5H6v-6M4 21l-2 1 1-4M15 7h.01',
 ufo:'M7 11a5 5 0 0 1 10 0M2 12c4-4 16-4 20 0-4 7-16 7-20 0ZM6 20l-1 2M12 20v3M18 20l1 2',
 person:'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 22v-4a8 8 0 0 1 16 0v4Z',
 walk:'M11 4a2 2 0 1 0 4 0 2 2 0 0 0-4 0M9 22l3-7-2-4-3 4H3M13 8l3 5h5M13 8l-3 3M12 15l5 7',
 food:'M4 9a8 7 0 0 1 16 0ZM3 13h18M4 17h16l-1 4H5ZM8 5h.01M12 4h.01M16 5h.01',
 gift:'M3 8h18v5H3ZM5 13v9h14v-9M12 8v14M12 8C2 10 5-3 12 8c7-11 10 2 0 0',
 shield:'m12 2 9 4v6c0 5-6 9-9 10-3-1-9-5-9-10V6ZM8 12l3 3 5-6',
 combat:'m3 2 8 8-3 3-6-9ZM21 2l-8 8 3 3 6-9ZM4 14l6 6M2 21l5-5M14 20l6-6M17 17l5 5',
 city:'M3 22V9h6v13M9 22V2h6v20M15 22V6h6v16M5 12h2M5 16h2M11 6h2M11 10h2M11 14h2M17 10h2M17 14h2M1 22h22',
 house:'M2 11 12 3l10 8M5 9v13h14V9M9 22v-8h6v8',
 crew:'M3 22v-3a6 6 0 0 1 12 0v3M5 6a4 4 0 1 0 8 0 4 4 0 0 0-8 0M17 3a4 4 0 0 1 0 8M18 14a6 6 0 0 1 4 5v3',
 lock:'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v12H4ZM12 15v3',
 unlock:'M6 10V7a6 6 0 0 1 11-3M4 10h16v12H4ZM12 15v3',
 target:'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M7 12a5 5 0 1 0 10 0 5 5 0 0 0-10 0M12 12l9-9M17 3h4v4',
 mine:'M3 7c6-7 13-5 18 1M12 5 5 22M17 5l4 5',
 gloves:'M6 21 3 13V9h3V4h3V2h3v2h3v2h3v9l-4 6ZM6 10v4M9 5v6M12 5v6M15 7v5',
 helmet:'M3 13a9 9 0 0 1 18 0v5h-5v4H8v-4H3ZM3 13h18M8 5v5M16 5v5',
 fist:'M4 21v-8L2 9l3-2 3 5V4h3V3h3v1h3v2h3v10l-4 5ZM11 5v6M14 5v6M17 7v5',
 star:'m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1Z',
 spark:'m12 2 2 8 8 2-8 2-2 8-2-8-8-2 8-2Z',
 mail:'M2 5h20v15H2ZM2 5l10 8L22 5',
 reply:'m8 4-6 6 6 6M2 10h12c5 0 8 3 8 9',
 flag:'M4 23V3c6-5 10 5 16 0v12c-6 5-10-5-16 0',
 hourglass:'M5 2h14M5 22h14M6 2v4l6 6-6 6v4M18 2v4l-6 6 6 6v4M9 6h6M9 19h6',
 check:'m4 12 5 5L20 6',
 expand:'M5 19 19 5M5 5h14v14',
 play:'m6 3 15 9-15 9Z',
 gear:'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1ZM8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0'
};
const labels={profile:'Мой профиль',equipment:'Снаряжение',garage:'Гараж',home:'Личный дом',appearance:'Персонаж',campaign:'Путь к империи',goals:'Цели',specializations:'Специализации',empire:'Империя',business:'Бизнес',bank:'Банк',market:'Рынок',referrals:'Пригласить друзей',cartel:'Картель',arena:'Арена',chats:'Чаты',help:'Как играть',mining:'Майнинг',collect:'Собрать кассу',ranking:'Рейтинг',online:'Онлайн',diamonds:'Алмазы',storage:'Хранилище',inventory:'Инвентарь',workshop:'Мастерская',accounting:'Бухгалтерия',notifications:'Уведомления',premium:'Премиум',locate:'К игроку',world:'Мир',layers:'Слои',sound:'Звук',more:'Ещё',back:'Назад',close:'Закрыть',search:'Поиск',filter:'Фильтры',sort:'Сортировка',friends:'Друзья',menu:'Меню',settings:'Настройки',info:'Информация',chat:'Чаты',briefcase:'Бизнес',receipt:'Бухгалтерия',bell:'Уведомления',bag:'Хранилище',headquarters:'Штаб-квартира',shop:'Рынок',trade:'Обмен',map:'Карта',money:'Игровые деньги',plantation:'Плантация',trophy:'Рейтинг',crown:'Премиум',diamond:'Алмазы',energy:'Энергия',car:'Автомобиль',sport:'Спорткар',suv:'Внедорожник',taxi:'Такси',helicopter:'Вертолёт',plane:'Самолёт',rocket:'Ракета',ufo:'Летающий транспорт',person:'Персонаж',walk:'Пешком',food:'Еда',gift:'Подарок',shield:'Защита',combat:'Сражение',city:'Город',house:'Дом',crew:'Наёмники',lock:'Закрыто',unlock:'Доступно',target:'Цель',mine:'Майнинг',gloves:'Перчатки',helmet:'Шлем',fist:'Сила',star:'Улучшение',spark:'Находка',mail:'Сообщения',reply:'Ответить',flag:'Картель',hourglass:'Ожидание',check:'Выполнено',expand:'Открыть',play:'Предпросмотр',gear:'Снаряжение'};
export const interfaceGlyphs=Object.freeze({'♛':'crown','💎':'diamond','♦':'diamond','⚡':'energy','🚗':'car','🚘':'car','🏎':'sport','🚙':'suv','🚕':'taxi','🚁':'helicopter','✈':'plane','🚀':'rocket','🛸':'ufo','👤':'person','♟':'walk','🍔':'food','🎁':'gift','🛡':'shield','⚔':'combat','♜':'city','♙':'crew','♧':'crew','🔒':'lock','🔓':'unlock','🎯':'target','⛏':'mine','✋':'gloves','⛑':'helmet','✊':'fist','★':'star','✦':'spark','✧':'spark','✉':'mail','↩':'reply','⚑':'flag','⌛':'hourglass','✓':'check','↗':'expand','▶':'play'});
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const pattern=new RegExp('('+Object.keys(interfaceGlyphs).map(escape).join('|')+')[\\uFE0E\\uFE0F]?','gu');
export function interfaceIcon(name){
 if(name==='autocapture')return `<span class="interface-icon interface-icon--art interface-icon--autocapture" role="img" aria-label="Автозахват"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M7 5c6-4 11 5 18 0v12c-7 5-12-4-18 0Z" fill="#d9ae55" stroke="#ffe0a0" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 7c6-3 10 4 15 1v3c-6 2-10-4-15-1Z" fill="#ffe4aa" fill-opacity=".6"/><path d="M6 3v25M3 28h10" stroke="#dce9ee" stroke-width="2.4" stroke-linecap="round"/><circle cx="23" cy="24" r="7.2" fill="#163a36" stroke="#91e1c5" stroke-width="1.6"/><path d="m21 20.6 5.2 3.4-5.2 3.4Z" fill="#b1f5dc" stroke="#b1f5dc" stroke-linejoin="round"/></svg></span>`;
 if(hasMenuIcon(name))return `<span class="interface-icon interface-icon--${name} interface-icon--art${['diamond','diamonds'].includes(name)?' diamond-glint':''}" role="img" aria-label="${labels[name]||name}">${menuIconArt(name)}</span>`;
 if(!paths[name])throw Error('Unknown interface icon: '+name);
 const body=name==='diamond'?'<path d="M6 3h12l4 6-10 13L2 9Z" fill="#68c7ee" fill-opacity=".3"/><path d="M8 3 6 9l6 13 6-13-2-6M2 9h20" stroke="#a9e8ff"/><path d="M6 3h12l4 6-10 13L2 9Z" stroke="#81d6fa"/>':`<path d="${paths[name]}" fill="currentColor" fill-opacity=".09" stroke="none"/><path d="${paths[name]}"/>`;
 return `<span class="interface-icon interface-icon--${name}${name==='diamond'?' diamond-glint':''}" role="img" aria-label="${labels[name]}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg></span>`;
}
export function iconTextParts(text){let last=0,parts=[];for(const match of text.matchAll(pattern)){if(match.index>last)parts.push(text.slice(last,match.index));parts.push({icon:interfaceGlyphs[match[1]]});last=match.index+match[0].length;}if(last<text.length)parts.push(text.slice(last));return parts;}
// Only interface text is decorated. Player-authored content and every avatar are
// deliberately excluded; inputs, accessible names and SVG geometry stay untouched.
const protectedContent='script,style,svg,textarea,input,select,option,[contenteditable],.interface-icon,[data-player-emoji],[data-user-content],.avatar-grid,[data-avatar],#chosen-avatar,.profile-emoji,.chat-message>p,.chat-quote,[data-chat-reply-draft],[data-chat-title],.chat-sender>span,[data-chat-threads] small,[data-chat-threads] b,[data-chat-directory] b,.player-identity h2,.leaderboard-name>b,.battle-fighter h3,.battle-roster b';
export function decorateInterfaceIcons(root){
 const decorate=node=>{if(node.parentElement?.closest(protectedContent))return;const parts=iconTextParts(node.nodeValue||'');if(!parts.some(p=>typeof p==='object'))return;
  const fragment=document.createDocumentFragment();for(const part of parts){if(typeof part==='string')fragment.append(document.createTextNode(part));else{const template=document.createElement('template');template.innerHTML=interfaceIcon(part.icon);const icon=template.content.firstElementChild;if(node.parentElement?.classList.contains('diamond-glint'))icon.classList.remove('diamond-glint');fragment.append(icon);}}node.replaceWith(fragment);
 };
 if(root.nodeType===3){decorate(root);return;}
 if(![1,9,11].includes(root.nodeType)||root.matches?.(protectedContent)||root.parentElement?.closest(protectedContent))return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:node=>node.parentElement?.closest(protectedContent)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}),nodes=[];
 while(walker.nextNode())nodes.push(walker.currentNode);for(const node of nodes)decorate(node);
}
export function installInterfaceIcons(){
 decorateInterfaceIcons(document.body);let queued=new Set(),scheduled=false;
 const observer=new MutationObserver(records=>{for(const record of records)if(record.type==='characterData')queued.add(record.target);else for(const node of record.addedNodes)if([1,3].includes(node.nodeType))queued.add(node);
  if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;const roots=queued;queued=new Set();for(const node of roots){if(!node.isConnected)continue;let parent=node.parentNode,nested=false;while(parent){if(roots.has(parent)){nested=true;break;}parent=parent.parentNode;}if(!nested)decorateInterfaceIcons(node);}});}
 });observer.observe(document.body,{childList:true,subtree:true,characterData:true});return ()=>observer.disconnect();
}
