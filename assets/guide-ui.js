import {guideCategories,guideArticles,searchGuide} from './guide-content.js';
import {lessonEligible,lessonStatus,featureAccessible} from './tutorial-rules.js';
import {interfaceIcon} from './interface-icons.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const view={category:'basics',query:'',article:null,scroll:0};
export function selectGuideArticle(id){view.article=id;view.query='';}
export function contextualArticle(panel,gearTab,cartelTab){
 if(panel==='Gear')return ({craft:'workshop',market:'market',trade:'trading',combat:'combat',bag:'equipment',equipment:'equipment'})[gearTab]||'equipment';
 if(panel==='Clans')return ({headquarters:'headquarters',treasury:'treasury',plantations:'plantations'})[cartelTab]||'cartels';
 return ({Campaign:'campaign',Crew:'crew',Income:'income',Empire:'protection',Point:'map',Goals:'goals',Home:'home',Bank:'bank',Mining:'mining',Business:'business',Garage:'garage',Tuning:'tuning',Specializations:'specializations',Shop:'premium',Referrals:'referrals',Connect:'chats',Players:'chats',Ranking:'ranking',Energy:'energy',Settings:'account',Profile:'levels',Plantations:'plantations'})[panel];
}
export function guidePage(state){
 const p=state.me,articles=guideArticles(p),article=articles.find(a=>a.id===view.article),results=searchGuide(articles,view.query).filter(a=>view.query||a.category===view.category);
 if(article){const available=featureAccessible(p,article),status=p.tutorials?.lessons?.[article.id]?.status;return `<section class="handbook guide-article"><button class="guide-back" data-guide-back>‹ Все темы</button><div class="guide-eyebrow">КАК ИГРАТЬ · ${guideCategories.find(c=>c[0]===article.category)?.[1]||''}</div><h2 tabindex="-1">${esc(article.title)}</h2><p class="guide-lead">${esc(article.body)}</p>${article.sections.map(([title,text])=>`<section><h3>${esc(title)}</h3><p>${esc(text)}</p></section>`).join('')}<footer><button data-guide-go="${article.id}">${available?'Открыть раздел':'Откроется на уровне '+article.level}</button>${lessonEligible(p,article)&&article.target?`<button class="secondary" data-guide-replay="${article.id}">${status==='completed'?'Повторить обучение':'Показать по шагам'}</button>`:''}</footer><p class="guide-fine">Объяснения не расходуют ресурсы. Покупки и получение наград требуют твоего действия.</p><div data-guide-feedback role="status"></div></section>`;}
 return `<section class="handbook"><header class="guide-heading">${interfaceIcon('help')}<div><small>ИГРАЙ В СВОЁМ ТЕМПЕ</small><h2>Как играть</h2><p>Найди ответ или продолжи обучение.</p></div></header><label class="guide-search"><span class="sr-only">Поиск по руководству</span><input type="search" data-guide-search maxlength="100" placeholder="Захват, защита, деньги…" value="${esc(view.query)}" autocomplete="off"></label><nav class="guide-categories" aria-label="Темы руководства">${guideCategories.map(([id,title])=>`<button data-guide-category="${id}" aria-pressed="${view.category===id&&!view.query}">${title}</button>`).join('')}</nav><div data-guide-results>${resultCards(results,p)}</div></section>`;
}
function resultCards(rows,p){return `<small class="guide-result-count">${rows.length?rows.length+' тем':'Ничего не найдено — попробуй другое слово'}</small><div class="guide-topic-grid">${rows.map(a=>`<button class="guide-topic" data-guide-article="${a.id}"><span><b>${esc(a.title)}</b><small>${esc(a.body)}</small></span><em>${!featureAccessible(p,a)?'Ур. '+a.level:p.tutorials?.lessons?.[a.id]?.status==='completed'?'Изучено':'Читать'} ›</em></button>`).join('')}</div>`;}
export function bindGuide(root,{state,draw,navigate,replay}){
 if(!root.querySelector('.handbook'))return;
 const bindResults=()=>root.querySelectorAll('[data-guide-article]').forEach(b=>b.onclick=()=>{view.scroll=root.scrollTop;view.article=b.dataset.guideArticle;draw();root.scrollTop=0;root.querySelector('h2')?.focus();});bindResults();
 root.querySelector('[data-guide-search]')?.addEventListener('input',e=>{view.query=e.target.value;view.article=null;root.querySelector('[data-guide-results]').innerHTML=resultCards(searchGuide(guideArticles(state.me),view.query).filter(a=>view.query||a.category===view.category),state.me);root.querySelectorAll('[data-guide-category]').forEach(b=>b.setAttribute('aria-pressed',String(!view.query&&b.dataset.guideCategory===view.category)));bindResults();});
 root.querySelectorAll('[data-guide-category]').forEach(b=>b.onclick=()=>{view.category=b.dataset.guideCategory;view.query='';view.scroll=0;draw();root.scrollTop=0;});
 root.querySelector('[data-guide-back]')?.addEventListener('click',()=>{view.article=null;draw();root.scrollTop=view.scroll;});
 root.querySelector('[data-guide-go]')?.addEventListener('click',e=>{const a=guideArticles(state.me).find(a=>a.id===e.currentTarget.dataset.guideGo);if(featureAccessible(state.me,a))navigate(a);else root.querySelector('[data-guide-feedback]').textContent='Этот раздел доступен с уровня '+a.level+'. Статью можно читать уже сейчас.';});
 root.querySelector('[data-guide-replay]')?.addEventListener('click',e=>replay(e.currentTarget.dataset.guideReplay));
}
