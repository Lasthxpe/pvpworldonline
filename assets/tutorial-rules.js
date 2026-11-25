import {requirement} from '../progression.js';
import {characterLevel} from '../xp-rules.js';
import {crewRecruitCaptureMilestone} from '../crew-recruitment.js';
// Shared IDs and access rules; presentation never grants gameplay rewards.
const lesson=(id,title,panel,action,target,body,extra={})=>({id,title,panel,action,target,body,level:action?requirement({type:action}):1,...extra});
export const tutorialLessons=[
 lesson('map','Твой первый район','Map',null,'#map','Нажми на дорогу, чтобы идти. Подойди к доступному дому и оставайся в его радиусе до конца таймера — двигаться можно. Цвет дома покажет владельца.'),
 lesson('crew','Больше одновременных захватов','Crew','hire','[data-action="hire"]','Нажми «Нанять бесплатно». Первый наёмник поможет захватывать два здания одновременно, если оба в радиусе.',{captures:crewRecruitCaptureMilestone}),
 lesson('income','Доход твоих домов','Income','collect','[data-collect-income]','Доход накапливается и без тебя. Нажми на кассу внизу, чтобы получить деньги; фермы собираются вместе с домами.'),
 lesson('protection','Сохрани свои владения','Empire','protection','[data-protect]','Открой защиту города, выбери срок и проверь цену. Автозащита платная: она расширяет покрытие на новые дома и при нехватке денег приостанавливается.'),
 lesson('goals','Награды за повседневную игру','Goals','claimRecurringGoal','[data-action="claimRecurringGoal"]','Смотри прогресс ежедневных и недельных целей. Когда цель выполнена, забери деньги, опыт и снаряжение вручную.'),
 lesson('home','Твой личный дом','Home','homeUpgrade','[data-action="homeUpgrade"]','Сначала выбери свой обычный дом. Его нельзя перехватить; ремонт увеличивает доход. Выбор дома и его улучшение — разные действия.'),
 lesson('equipment','Надень находку','Gear','gearEquip','[data-gear="select"]','Открой предмет, сравни характеристики и нажми «Надеть». Бонус действует только у надетого снаряжения.',{automatic:true,gear:true}),
 lesson('enhancement','Улучшение снаряжения','Gear','gearUpgrade','[data-gear="upgrade"]','Открой свою вещь и проверь стоимость улучшения. Улучшения от +1 до +5 усиливают характеристики, но каждое следующее дороже.'),
 lesson('workshop','Создание следующей редкости','Workshop','gearCraft','[data-gear="tab"][data-uid="craft"]','Десять предметов одной категории и редкости превращаются в один следующей редкости. Вкладывать можно постепенно; создавать предмет для знакомства не нужно.',{knowledge:true}),
 lesson('combat','Безопасная тренировка боя','Combat','combatTutorial','[data-gear="combatTutorial"]','Нажми «Потренировать защиту». Учебный бой сам остановится в нужные моменты: атаки автоматические, «Защита» ослабляет тяжёлый удар. Потерь и повторных наград нет.'),
 lesson('market','Торговля с игроками','MarketGear','gearBuy','[data-gear="tab"][data-uid="market"]','Сравни характеристики и цену. Сделка не нужна для знакомства с рынком: выставляй только ненужные вещи и учитывай комиссию.',{knowledge:true}),
 lesson('trading','Прямой обмен','Trade','gearOffer','[data-gear="tab"][data-uid="trade"]','Предметы в предложении резервируются до завершения или отмены. Всегда проверь состав и сумму; второй игрок не нужен для чтения этого урока.',{knowledge:true}),
 lesson('cartels','Союзники и общая казна','Clans','clanJoin','[data-cartel-tab]','Вступление добровольное. Для захвата плантаций нужен штаб картеля уровня 2; взносы и проекты развивают общий штаб.',{knowledge:true}),
 lesson('bank','Сбережения и проценты','Bank','bank','[data-bank-open="deposit"]','Банк доступен с уровня 6 из любой точки карты. Вклад до $100 млн приносит 1% в день. Проценты работают вне игры, копятся до 48 часов и собираются общей кассой, не увеличивая вклад.',{knowledge:true}),
 lesson('bank-interest','Вклад уже работает','Bank','bank','[data-collect-income]','Вклад остаётся в банке, а проценты поступают в отдельную кассу. Собирай их общей кнопкой. Не оставляй без денег защиту и ближайшие покупки.',{knowledge:true,requires:'deposit'}),
 lesson('equipment-bonuses','Проверь результат замены','Gear',null,'.gear-workspace','Вещь надета. В Комплекте посмотри итоговые бонусы: КС — лишь ориентир, а скорость захвата, доход и наёмники могут быть полезнее чистой атаки.',{knowledge:true,requires:'equipped'}),
 lesson('specializations','Выбирай свою сильную сторону','Specializations','specializationUpgrade','[data-spec-branch]','Первые два очка доступны с уровня 10. Можно копить очки и выбирать направление: тратить их сразу не обязательно.',{knowledge:true}),
 lesson('business','Развивай захваченные дома','Business','foodBusiness','[data-action="panel"][data-id="Mining"]','Фастфуд и майнинг дают дополнительные источники дохода. Сначала сравни стоимость, доход и доступность дома.',{knowledge:true}),
 lesson('mining','Первая майнинг-ферма','Mining','mineBuild','[data-mining="choose"], [data-mining-select], [data-mining="install"]','Выбери принадлежащий тебе дом и установи ферму. Существующее обучение даёт одну бесплатную установку. Повтор урока не восстанавливает подарок.'),
 lesson('tuning','Быстрее по дорогам','Tuning','tune','[data-action="tune"]','Тюнинг усиливает конкретный автомобиль. Сравни цену ступени с выгодой от покупки другого транспорта.',{knowledge:true}),
 lesson('transfers','Перевод другому игроку','Players','giveMoney','[data-action="publicPlayer"]','Переводы доступны отправителю с уровня 20. У получателя нет ограничения уровня; отправитель также оплачивает комиссию.',{knowledge:true}),
 lesson('garage','Транспорт для расширения','Garage',null,'[data-action="buyVehicle"]','Сравни скорость, радиус и время захвата. Купленный транспорт надевается сразу. Для дальнего переезда используй «Переместиться».',{knowledge:true}),
 lesson('energy','Бодрость команды','Energy',null,'[data-action="burger"]','Наёмники расходуют бодрость при захватах. Она восстанавливается сама; бургер помогает продолжить расширение.',{knowledge:true}),
 lesson('account','Сохрани доступ к персонажу','Settings',null,'[data-account]','Открой настройки аккаунта и привяжи доступный способ входа. На другом устройстве входи в тот же аккаунт, чтобы продолжить своим персонажем.',{knowledge:true}),
 lesson('headquarters','Штаб и проекты','Clans','clanJoin','[data-cartel-tab="headquarters"]','Штаб размещается в обычном доме лидера. Проекты оплачиваются из свободной казны; улучшение штаба до уровня 2 открывает плантации.',{knowledge:true,context:'headquarters'}),
 lesson('plantations','Захват плантаций','Plantations','clanJoin','[data-plantation-card]','Нужен картель со штабом уровня 2. Оставайтесь в зоне до конца захвата; большой плантации нужны трое. В зоне возможен бой без подтверждения.',{knowledge:true}),
 lesson('contested','Спорные территории','Empire','gearFight','[data-contested]','В спорном районе обычная защита не действует. Сражения и право перехвата регулируются правилами этого района.',{knowledge:true,context:'contested'}),
 lesson('premium','Возможности Премиума','Shop',null,'[data-shop="group"][data-product="premium"],.premium-header','Перед покупкой проверь срок и бонусы. Автозахват требует включения и расходует накопленное время; он не захватывает вражеские дома.',{knowledge:true}),
 lesson('referrals','Приглашай друзей','Referrals',null,'[data-referral]','Приглашай настоящих новых игроков. Награды открываются по их прогрессу и выдаются один раз; алмазы нельзя вывести в деньги.',{knowledge:true})
];
export const lessonById=id=>tutorialLessons.find(x=>x.id===id);
export const featureAccessible=(p,l)=>!!l&&(characterLevel(p)>=l.level||!!p.legacyAccess?.[l.action]);
export function lessonEligible(p,l){return featureAccessible(p,l)&&(!l.captures||(p.lifetimeCaptures??p.captured??0)>=l.captures)&&(!l.gear||!!p.gear?.length)&&(l.requires!=='deposit'||p.bank>0)&&(l.requires!=='equipped'||Object.values(p.gearEquipped||{}).some(Boolean));}
export function lessonStatus(p,l){if(!lessonEligible(p,l))return 'locked';return p.tutorials?.lessons?.[l.id]?.status||'available';}
