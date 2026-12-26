// The preview and the installed app both read the published editorial sources.
import {mountLibrarySearch,restoreLibrarySearch,searchContext} from './library-search.js';
const site = 'https://rugby2027.ru';
const main = document.querySelector('main');
const day = new Intl.DateTimeFormat('ru', {weekday:'long', day:'numeric', month:'long', timeZone:'Europe/Moscow'});
const clock = new Intl.DateTimeFormat('ru', {hour:'2-digit', minute:'2-digit', timeZone:'Europe/Moscow'});
let request;
function el(parent, tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  parent.append(node);
  return node;
}
function link(parent, text, href, cls='row') {
  const a = el(parent,'a',text,cls);
  a.href = href;
  if (href.startsWith('https://')) { a.target='_blank'; a.rel='noopener noreferrer'; }
  return a;
}
function route(section, params={}) {
  const query = new URLSearchParams(params).toString();
  return '#' + section + (query ? '?' + query : '');
}
async function read(path, signal, html=false) {
  const url = new URL(path,site);
  if (url.origin !== site) throw Error('source');
  // Pages sets a shared max-age. A unique URL also bypasses an old CDN copy.
  url.searchParams.set('_fresh',Date.now());
  const response = await fetch(url,{cache:'no-store',signal});
  if (!response.ok) throw Error('source');
  return html ? response.text() : response.json();
}
const matchName = m => m.sessionTitle || [m.home.name,m.away.name].join(' — ');
function status(m, now=Date.now()) {
  if (m.status==='cancelled') return 'Отменён';
  if (m.status==='postponed') return 'Перенесён';
  if (RugbyMatchSelection.finished(m,now)) return 'Завершён';
  return m.status==='live' || Date.parse(m.start)<=now ? 'В эфире' : 'Предстоит';
}
async function support(parent,signal) {
  const box=el(parent,'section',null,'panel');
  el(box,'h2','Поддержать Матч-центр и Библиотеку регби');
  el(box,'p','Помогите нам пополнять архив матчей, оплачивать сервисы для разработки и делать новые программы для эфиров. Просмотр остаётся бесплатным.');
  const fallback=link(box,'Поддержка матч-центра',site+'/match-center/#project-support','pill');
  try {
    const doc=new DOMParser().parseFromString(await read('/match-center/',signal,true),'text/html');
    const block=doc.querySelector('#project-support');
    const sber=block.querySelector('.gift-sber').getAttribute('href');
    const donate=block.querySelector('.gift-donate').getAttribute('href');
    if (![sber,donate].every(url=>url.startsWith('https://'))) return;
    fallback.remove();
    link(box,'Перейти к переводу Сбер',sber,'pill sber');
    const card = block.querySelector('#supportCard')?.textContent.trim();
    if (card) {
      const number = el(box,'input');
      number.readOnly = true;
      number.value = card;
      number.setAttribute('aria-label','Номер карты Сбера');
      const copy = el(box,'button','Скопировать номер карты','pill');
      const status = el(box,'div');
      status.setAttribute('role','status');
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(card.replace(/\s/g,''));
          status.textContent = 'Номер скопирован';
        } catch {
          number.focus();
          number.select();
          status.textContent = 'Номер выделен. Удерживайте его и выберите «Копировать».';
        }
      };
    }
    const qr=el(box,'details');
    el(qr,'summary','QR-код Сбера');
    const img=el(qr,'img'); img.alt='QR-код Сбера'; img.src=new URL(block.querySelector('img').getAttribute('src'),site);
    link(box,'DonationAlerts',donate,'pill');
  } catch { /* The direct support link remains available. */ }
}
function player(parent,src,title) {
  const url=new URL(src);
  if (url.protocol!=='https:' || !['vk.com','vkvideo.ru','vk.ru'].includes(url.hostname) || url.pathname!=='/video_ext.php') throw Error('player');
  const frame=el(parent,'iframe',null,'player');
  frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen=true; frame.title=title; frame.src=url.href;
  return frame;
}
async function loadSchedule(signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, {once:true});
    const timeout = setTimeout(cancel, 15000);
    try {
      if (!globalThis.RugbyMatchSelection) {
        await import('../assets/js/match-selection.js?retry=' + Date.now());
      }
      const data = await read('/data/matches.json', controller.signal);
      if (!Array.isArray(data.matches) || !Array.isArray(data.featured)) throw Error('schedule');
      return data;
    } catch (error) {
      if (signal.aborted || attempt === 1) throw error;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  }
}
const archiveDate = new Intl.DateTimeFormat('ru', {day:'numeric', month:'long', year:'numeric', timeZone:'Europe/Moscow'});
const archiveNorm = value => String(value ?? '').toLocaleLowerCase('ru').replaceAll('ё','е').trim();
function matchArchive(view,data,p) {
  // Match the site's archive: records removed from the current featured schedule.
  const featured=new Set(data.featured);
  const archived=data.matches.filter(m=>!featured.has(m.id)).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
  link(view,'‹ Матч-центр','#matches','back');
  el(view,'h1','Архив матчей');
  const filters=el(view,'div',null,'archive-filters');
  const search=el(filters,'input');
  search.type='search'; search.placeholder='Найти команду или матч';
  search.setAttribute('aria-label','Поиск по архиву матчей');
  search.value=p.get('q')||'';
  function selectFilter(key, label, all, values) {
    const select=el(filters,'select');
    select.setAttribute('aria-label',label);
    select.add(new Option(all,''));
    for (const value of [...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'))) {
      select.add(new Option(value,value));
    }
    select.value=p.get(key)||'';
    if (select.selectedIndex<0) select.value='';
    return select;
  }
  const competition=selectFilter('c','Турнир','Все турниры',archived.map(m=>m.competition));
  const season=selectFilter('s','Сезон','Все сезоны',archived.map(m=>m.season));
  const count=el(view,'p',null,'meta');
  count.setAttribute('role','status');
  const results=el(view,'div');
  const pager=el(view,'div',null,'archive-pager');
  const prev=el(pager,'button','‹ Назад');
  const number=el(pager,'span',null,'meta');
  const next=el(pager,'button','Далее ›');
  const perPage=25;
  let page=Math.max(1,parseInt(p.get('page'),10)||1);
  function context() {
    const params={archive:'1'};
    if(search.value.trim()) params.q=search.value.trim();
    if(competition.value) params.c=competition.value;
    if(season.value) params.s=season.value;
    if(page>1) params.page=String(page);
    return params;
  }
  function show() {
    const q=archiveNorm(search.value);
    const found=archived.filter(m=>archiveNorm(matchName(m)).includes(q)&&
      (!competition.value||m.competition===competition.value)&&(!season.value||m.season===season.value));
    const total=Math.ceil(found.length/perPage);
    page=Math.max(1,Math.min(page,total));
    history.replaceState(history.state,'',route('matches',context()));
    count.textContent='Найдено: '+found.length;
    results.replaceChildren();
    for (const m of found.slice((page-1)*perPage,page*perPage)) {
      const start=new Date(m.start);
      const row=link(results,'',route('matches',{...context(),id:m.id}));
      el(row,'small',archiveDate.format(start)+' · '+clock.format(start)+' МСК');
      el(row,'strong',matchName(m));
      el(row,'small',[m.competition,m.season].filter(Boolean).join(' · '));
    }
    if (!found.length) el(results,'p','Матчей не найдено.');
    pager.hidden=total<=1; prev.disabled=page<=1; next.disabled=page>=total;
    number.textContent=page+' / '+total;
  }
  function restart(){page=1;show();}
  function move(delta){page+=delta;show();results.querySelector('a')?.focus();}
  search.oninput=restart; competition.onchange=season.onchange=restart;
  prev.onclick=()=>move(-1); next.onclick=()=>move(1);
  show();
}
async function matches(view,p,signal) {
  const data=await loadSchedule(signal);
  if (signal.aborted) return;
  if (p.has('id')) {
    const m=data.matches.find(x=>x.id===p.get('id'));
    if (!m) throw Error('match');
    const backParams=new URLSearchParams(p); backParams.delete('id');
    const fromArchive=p.get('archive')==='1';
    link(view,fromArchive?'‹ Архив матчей':'‹ Матч-центр',fromArchive?route('matches',backParams):'#matches','back');
    el(view,'h1',matchName(m));
    const start=new Date(m.start);
    el(view,'p',[m.competition,(fromArchive?archiveDate:day).format(start),clock.format(start)+' МСК',status(m)].join(' · '));
    if (m.video) player(view,m.video,matchName(m));
    if (m.officials?.referee) el(view,'p','Судья · '+m.officials.referee);
    link(view,'Страница матча',site+'/match-center/'+encodeURIComponent(m.id)+'/','pill');
    void support(view,signal);
    return;
  }
  if (p.get('archive')==='1') { matchArchive(view,data,p); return; }
  el(view,'h1','Матч-центр');
  link(view,'Архив матчей',route('matches',{archive:'1'}),'pill archive-shortcut');
  const ids=new Set(data.featured);
  const list=data.matches.filter(m=>ids.has(m.id)).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const now=Date.now();
  const highlights=list.filter(m=>status(m,now)==='В эфире');
  if (!highlights.length) {
    const focus=list.find(m=>m.id===data.defaultMatch) || RugbyMatchSelection.choose(list,now);
    if (!focus) { el(view,'p','В расписании пока нет матчей.'); return; }
    highlights.push(focus);
  }
  for (const match of highlights) {
    const hero=link(view,'',route('matches',{id:match.id}),'hero');
    el(hero,'small',status(match,now)+' · '+match.competition);
    el(hero,'strong',matchName(match));
    el(hero,'span','Открыть трансляцию');
  }
  let last;
  for (const m of list) {
    const start=new Date(m.start);
    const label=day.format(start);
    if (last!==label) el(view,'h2',label);
    last=label;
    const row=link(view,'',route('matches',{id:m.id}));
    el(row,'small',clock.format(start)+' МСК · '+m.competition);
    el(row,'strong',matchName(m)); el(row,'small',status(m,now));
  }
}
async function library(view,p,signal) {
  const catalog=await read('/library/archive/catalog.json',signal);
  const t=p.get('t'), y=p.get('y');
  const tour=catalog[t], season=tour?.seasons[y];
  if (!season) {
    el(view,'h1','Библиотека регби');
    if (mountLibrarySearch(view,catalog,p,signal,{el,link,route,read,rerender:render})) return;
    for (const [id,entry] of Object.entries(catalog)) {
      if (p.get('tour') && id!==p.get('tour')) continue;
      const box=el(view,'details'); el(box,'summary',entry.title);
      for (const [year,meta] of Object.entries(entry.seasons).reverse()) {
        link(box,seasonLabel(year,meta.count),route('library',{t:id,y:year}));
      }
    }
    return;
  }
  const weeks=await read('/library/archive/'+season.file+'.json',signal);
  const back=route('library',{t,y});
  if (p.has('n')) {
    const hit=(w,m)=>(w.id===p.get('w') && String(m.num)===p.get('n')) || (m.origin?.[0]===p.get('w') && m.origin[1]===p.get('n'));
    const week=weeks.find(w=>w.matches.some(m=>hit(w,m)));
    const match=week?.matches.find(m=>hit(week,m));
    if (!match) throw Error('recording');
    const context=searchContext(p);
    link(view,context.q?'‹ К результатам поиска':'‹ '+y,context.q?route('library',context):back,'back');
    el(view,'p',[tour.title,y,week.name].filter(Boolean).join(' · '));
    const title=el(view,'h1');
    const select=el(view,'select'); select.setAttribute('aria-label','Версия записи');
    match.versions.forEach((_,i)=>select.add(new Option('Версия '+(i+1),i)));
    select.hidden=match.versions.length<2;
    const slot=el(view,'div');
    const open=link(view,'Открыть в VK',site,'pill');
    function play() {
      const v=match.versions[select.selectedIndex];
      title.textContent=v.name; slot.replaceChildren(); player(slot,v.src,v.name); open.href=v.vk;
    }
    select.onchange=play; play(); void support(view,signal);
    return;
  }
  link(view,'‹ Все турниры','#library','back');
  el(view,'h1',tour.title+' · '+y);
  const input=el(view,'input'); input.type='search'; input.placeholder='Команда или этап'; input.setAttribute('aria-label','Поиск по сезону');
  const results=el(view,'div');
  function filter() {
    results.replaceChildren();
    const q=input.value.trim().toLocaleLowerCase('ru');
    for (const week of weeks) {
      const rows=week.matches.filter(m=>[week.name,...m.versions.map(v=>v.name)].join(' ').toLocaleLowerCase('ru').includes(q));
      if (!rows.length) continue;
      const box=el(results,'details'); box.open=Boolean(q);
      el(box,'summary',(week.name||'Записи')+' · '+rows.length);
      for (const m of rows) link(box,m.versions[0].name,route('library',{t,y,w:week.id,n:m.num}));
    }
    if (!results.childElementCount) el(results,'p','Записей по этому запросу нет.');
  }
  input.oninput=filter; filter();
}
// Keep the app's back links and the phone's Back button on the same history.
function cupLink(parent,text,href,cls) {
  const a=link(parent,text,href,cls);
  a.onclick=event=>{
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (cls==='back') {
      if (history.state?.cupParent===a.hash) return history.back();
      // The user opened a deep link directly. Stay in the app.
      history.replaceState(null,'',a.hash);
    } else {
      history.replaceState({...history.state,cupScroll:window.scrollY},'');
      history.pushState({cupParent:location.hash},'',a.hash);
    }
    render();
  };
  return a;
}
async function cup(view,p,signal) {
  if (['schedule','participants','stadiums'].includes(p.get('view'))) {
    const {cupSection}=await import('./cup.js');
    return cupSection(view,p,signal,{el,link:cupLink,route,read});
  }
  const data=await read('/data/world-cup-2027.json',signal);
  el(view,'h1','Кубок мира 2027');
  const hero=cupLink(view,'',route('cup',{view:'schedule'}),'hero');
  el(hero,'small','Австралия · 2027'); el(hero,'strong','Расписание турнира'); el(hero,'span','Открыть расписание по Москве');
  cupLink(view,'Участники',route('cup',{view:'participants'}),'pill');
  cupLink(view,'Стадионы',route('cup',{view:'stadiums'}),'pill');
  el(view,'h2','Матчи турнира'); el(view,'p','Время местное для каждого стадиона.');
  for (const m of data.matches) {
    const row=el(view,'article',null,'row');
    el(row,'small',m.stage+' · '+(data.venues[m.venue]?.city || m.venue));
    el(row,'strong',m.teams.join(' — '));
    const [date,time]=m.local.split('T');
    el(row,'small',date.split('-').reverse().join('.')+' · '+time);
  }
}
async function render(reset=true) {
  request?.abort(); request=new AbortController();
  const {signal}=request;
  const [section,query]=location.hash.slice(1).split('?');
  const pages={matches,library,cup};
  const key=Object.hasOwn(pages,section)?section:'matches';
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash==='#'+key) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  }
  const refreshing = !reset && listing() && main.querySelector('[data-schedule]');
  if (!refreshing) {
    main.replaceChildren();
    el(main,'p','Загрузка…').setAttribute('role','status');
  }
  if (reset) window.scrollTo(0,0);
  const view=document.createElement('section');
  try {
    await pages[key](view,new URLSearchParams(query),signal);
    if (!signal.aborted) {
      if (listing()) view.dataset.schedule = 'true';
      main.replaceChildren(view);
      restoreLibrarySearch(view);
      if (key==='cup' && reset && history.state?.cupScroll) {
        const top=history.state.cupScroll;
        requestAnimationFrame(()=>{ if (view.isConnected) window.scrollTo(0,top); });
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    console.error('Ошибка загрузки раздела',key,error);
    main.replaceChildren();
    if (key === 'matches') {
      el(main,'h1','Матч-центр');
      el(main,'p','Не удалось загрузить матчи. Повторите попытку или откройте матч-центр на сайте.');
      link(main,'Матч-центр на сайте',site+'/match-center/','pill');
    } else {
      if (key==='cup' && query) cupLink(main,'‹ Кубок мира 2027','#cup','back');
      el(main,'h1','Данные недоступны');
      el(main,'p','Проверьте подключение и обновите раздел.');
    }
    el(main,'button','Повторить').onclick=()=>render(false);
  }
}
const listing=()=>['','#matches'].includes(location.hash);
window.addEventListener('hashchange',()=>render());
document.querySelector('nav a[href="#matches"]').addEventListener('click', event => {
  if (location.hash === '#matches') {
    event.preventDefault();
    render();
  }
});
window.addEventListener('offline',()=>{ if (listing()) render(false); });
window.addEventListener('online',()=>{ if (!main.querySelector('iframe')) render(false); });
document.addEventListener('visibilitychange',()=>{if (!document.hidden && listing()) render(false);});
window.addEventListener('pageshow',event=>{if (event.persisted && listing()) render(false);});
setInterval(()=>{if (!document.hidden && listing()) render(false);},60000);
const install=document.querySelector('#install');
const standalone=matchMedia('(display-mode: standalone)');
const help = document.querySelector('#install-help');
const steps = document.querySelector('#install-steps');
const android = /Android/i.test(navigator.userAgent);
const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
let promptEvent;
let installed = false;
function updateInstallHelp() {
  help.hidden = installed || standalone.matches || navigator.standalone === true || !(android || ios || promptEvent);
  install.hidden = !promptEvent;
  if (promptEvent) {
    steps.textContent = 'Нажмите кнопку ниже и подтвердите установку. Если Chrome предложит два варианта, выберите верхний пункт «Установить».';
  } else if (ios) {
    steps.textContent = 'В Safari нажмите «Поделиться» и выберите «На экран Домой».';
  } else {
    steps.textContent = 'В Chrome нажмите три точки ⋮ справа вверху. Выберите «Установить и создать ярлык» или «Добавить на главный экран», затем нажмите верхнюю строку «Установить» со стрелкой вниз. Нижняя строка «Создать ярлык» добавляет ссылку на сайт в Chrome. Если вы открыли ссылку в VK или Telegram, сначала откройте её в Chrome.';
  }
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  updateInstallHelp();
});
install.onclick = async () => {
  const event = promptEvent;
  if (!event) return;
  promptEvent = null;
  try {
    await event.prompt();
    installed = (await event.userChoice).outcome === 'accepted' || installed;
  } finally {
    updateInstallHelp();
  }
};
standalone.addEventListener('change',updateInstallHelp);
window.addEventListener('appinstalled',()=>{installed=true; updateInstallHelp();});
updateInstallHelp();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
render();


