// The preview and the installed app both read the published editorial sources.
import {mountLibrarySearch,restoreLibrarySearch,searchContext} from './library-search.js?v=20261227-audit';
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
const scheduleKey = 'rugby-schedule-20261227';
const validSchedule = data => RugbyMatchSelection.validSchedule(data);
let latestSchedule;
function directVK(m) {
  try {
    const target=new URL(m.watchUrl);
    if (target.protocol==='https:' && ['vkvideo.ru','vk.com','vk.ru'].includes(target.hostname)) return target.href;
  } catch {}
  if (!m.video) return null;
  try {
    const q=new URL(m.video).searchParams;
    const oid=q.get('oid'), id=q.get('id');
    if (/^-?\d+$/.test(oid) && /^\d+$/.test(id)) return 'https://vkvideo.ru/video'+oid+'_'+id;
  } catch {}
  return null;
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
      if (!globalThis.RugbyMatchSelection?.inWindow || !globalThis.RugbyMatchSelection?.label) {
        await import('../assets/js/match-selection.js?retry=' + Date.now());
      }
      if (!globalThis.RugbyMatchSelection?.inWindow || !globalThis.RugbyMatchSelection?.label) throw Error('schedule helpers');
      const data = await read('/data/matches.json', controller.signal);
      if (!validSchedule(data)) throw Error('schedule');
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
// Keep only the last validated public schedule in this tab, never the player state.
async function scheduleSnapshot(signal) {
  try {
    const data=await loadSchedule(signal);
    if (signal.aborted) throw signal.reason;
    latestSchedule={data,updated:Date.now()};
    try { sessionStorage.setItem(scheduleKey,JSON.stringify(latestSchedule)); } catch {}
    return latestSchedule;
  } catch (error) {
    if (signal.aborted || !globalThis.RugbyMatchSelection?.inWindow || !globalThis.RugbyMatchSelection?.label) throw error;
    if (!latestSchedule) {
      try {
        const saved=JSON.parse(sessionStorage.getItem(scheduleKey));
        if (validSchedule(saved?.data) && Number.isFinite(saved.updated)) latestSchedule=saved;
      } catch {}
    }
    if (!latestSchedule) throw error;
    return {...latestSchedule,stale:true};
  }
}
function currentMatches(data,now) {
  const ids=new Set(data.featured);
  const list=data.matches.filter(m=>ids.has(m.id)).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  return {list,active:list.filter(m=>RugbyMatchSelection.inWindow(m,now))};
}
function multiLink(parent,active,current) {
  if (active.length<2 || !current) return;
  return link(parent,'Мультипросмотр · '+active.length,site+'/multicast/?match='+encodeURIComponent(current.id),'pill multi-shortcut');
}
function addMatchStatus(parent,m,now) {
  const active=RugbyMatchSelection.inWindow(m,now);
  return el(parent,'span',RugbyMatchSelection.label(m,now),active?'on-air':'');
}
function listMatches(parent,data,now) {
  const {list,active}=currentMatches(data,now);
  const highlights=active.slice();
  if (!highlights.length) {
    const focus=list.find(m=>m.id===data.defaultMatch) || RugbyMatchSelection.choose(list,now);
    if (!focus) { el(parent,'p','В расписании пока нет матчей.'); return; }
    highlights.push(focus);
  }
  multiLink(parent,active,active[0]);
  for (const match of highlights) {
    const hero=link(parent,'',route('matches',{id:match.id}),'hero');
    const info=el(hero,'small');
    addMatchStatus(info,match,now);
    info.append(' · '+match.competition+' · '+clock.format(new Date(match.start))+' МСК');
    el(hero,'strong',matchName(match));
    el(hero,'span','Открыть трансляцию');
  }
  let last;
  for (const m of list) {
    const start=new Date(m.start);
    const label=day.format(start);
    if (last!==label) el(parent,'h2',label);
    last=label;
    const row=link(parent,'',route('matches',{id:m.id}));
    el(row,'small',clock.format(start)+' МСК · '+m.competition);
    el(row,'strong',matchName(m)); addMatchStatus(el(row,'small'),m,now);
  }
}
// Leave unchanged links and the embedded player mounted, including on network retries.
function updateLinks(container,draw,fallback) {
  const fresh=document.createElement('div');
  draw(fresh);
  if (fresh.isEqualNode(container)) return;
  const focus=container.contains(document.activeElement) ? document.activeElement : null;
  const links=Array.from(container.querySelectorAll('a'));
  let prev=null;
  for (const next of [...fresh.children]) {
    const existing=next.tagName==='A' && links.find(a=>a.className===next.className && a.href===next.href);
    const node=existing || next;
    if (existing && !existing.isEqualNode(next)) existing.replaceChildren(...next.childNodes);
    const ref=prev ? prev.nextSibling : container.firstChild;
    if (node!==ref) container.insertBefore(node,ref);
    prev=node;
  }
  while (container.lastChild!==prev) container.lastChild.remove();
  if (focus && document.activeElement!==focus) {
    const candidates=[...container.querySelectorAll('a')];
    const target=candidates.find(a=>a===focus) || candidates.find(a=>a.href===focus.href) ||
      candidates.find(a=>a.className===focus.className) || fallback;
    target?.focus({preventScroll:target===focus});
  }
}
async function matches(view,p,signal) {
  let snapshot=await scheduleSnapshot(signal);
  if (signal.aborted) return;
  const warning=el(view,'div',null,'schedule-warning');
  const message=el(warning,'span');
  message.setAttribute('role','status');
  const retry=el(warning,'button','Повторить');
  const fromArchive=p.get('archive')==='1';
  let update,focusTarget;
  if (p.has('id')) {
    const id=p.get('id');
    const m=snapshot.data.matches.find(x=>x.id===id);
    if (!m) throw Error('match');
    const backParams=new URLSearchParams(p); backParams.delete('id');
    focusTarget=link(view,fromArchive?'‹ Архив матчей':'‹ Матч-центр',fromArchive?route('matches',backParams):'#matches','back');
    el(view,'h1',matchName(m));
    const meta=el(view,'p');
    const options=el(view,'div');
    if (m.video) player(view,m.video,matchName(m));
    const game=m.video && !fromArchive ? link(view,'🎮 Сыграть в ожидании трансляции',
      site+'/VideoRugbyGame/?match='+encodeURIComponent(id),'match-game-link') : null;
    let gameTimer;
    if (game) {
      game.hidden=true;
      game.setAttribute('aria-label','Сыграть в ожидании трансляции в новой вкладке');
      signal.addEventListener('abort',()=>clearTimeout(gameTimer),{once:true});
    }
    const direct=directVK(m);
    if (direct) link(view,'Открыть в VK',direct,'pill');
    link(view,'Страница матча',site+'/match-center/'+encodeURIComponent(m.id)+'/#watch','pill');
    if (m.officials?.referee) el(view,'p','Судья · '+m.officials.referee);
    void support(view,signal);
    update=(data,now)=>{
      const match=data.matches.find(x=>x.id===id) || m;
      const start=new Date(match.start);
      if (game) {
        clearTimeout(gameTimer);
        const left=start.getTime()-now;
        game.hidden=!(left>0 && RugbyMatchSelection.state(match,now)==='scheduled' && RugbyMatchSelection.hasVideo(match));
        if (!game.hidden) gameTimer=setTimeout(paint,Math.min(left+5,2147483000));
      }
      const info=[match.competition,(fromArchive?archiveDate:day).format(start),clock.format(start)+' МСК'].join(' · ')+' · ';
      if (meta.textContent!==info+RugbyMatchSelection.label(match,now)) {
        meta.textContent=info;
        addMatchStatus(meta,match,now);
      }
      const {active}=currentMatches(data,now);
      updateLinks(options,box=>multiLink(box,active,active.find(x=>x.id===id)),focusTarget);
    };
  } else if (fromArchive) {
    matchArchive(view,snapshot.data,p);
    focusTarget=view.querySelector('a.back');
    update=()=>{};
  } else {
    el(view,'h1','Матч-центр');
    focusTarget=link(view,'Архив матчей',route('matches',{archive:'1'}),'pill archive-shortcut');
    const rows=el(view,'div');
    update=(data,now)=>updateLinks(rows,box=>listMatches(box,data,now),focusTarget);
  }
  function paint() {
    update(snapshot.data,Date.now());
    if (!snapshot.stale && retry===document.activeElement) focusTarget?.focus({preventScroll:true});
    warning.hidden=!snapshot.stale;
    if (snapshot.stale) {
      const shown=new Date(snapshot.updated);
      const text='Не удалось обновить расписание. Последние данные от '+archiveDate.format(shown)+', '+clock.format(shown)+' МСК. Данные могут устареть.';
      if (message.textContent!==text) message.textContent=text;
    }
  }
  paint();
  // Archive filters keep their own state in the URL. No need to poll past games.
  if (fromArchive && !p.has('id')) { retry.onclick=()=>render(false); return; }
  let busy=false;
  async function refresh() {
    if (busy || signal.aborted) return;
    busy=true;
    try {
      snapshot=await scheduleSnapshot(signal);
      if (!signal.aborted) paint();
    } catch (error) {
      // Navigation aborts the request and hands ownership of the view to the next route.
      if (!signal.aborted) {
        snapshot={...snapshot,stale:true};
        paint();
      }
    } finally { busy=false; }
  }
  retry.onclick=refresh;
  const onReturn=()=>{ if (!document.hidden) { paint(); refresh(); } };
  window.addEventListener('online',onReturn,{signal});
  window.addEventListener('offline',()=>{ snapshot={...snapshot,stale:true}; paint(); },{signal});
  document.addEventListener('visibilitychange',onReturn,{signal});
  window.addEventListener('pageshow',e=>{ if (e.persisted) onReturn(); },{signal});
  const timer=setInterval(()=>{
    if (document.hidden) return;
    paint();
    if (!fromArchive || snapshot.stale) refresh();
  },60000);
  signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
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
  main.replaceChildren();
  el(main,'p','Загрузка…').setAttribute('role','status');
  if (reset) window.scrollTo(0,0);
  const view=document.createElement('section');
  try {
    await pages[key](view,new URLSearchParams(query),signal);
    if (!signal.aborted) {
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
    el(main,'button','Повторить','retry-section').onclick=()=>render(false);
  }
}
window.addEventListener('hashchange',()=>render());
document.querySelector('nav a[href="#matches"]').addEventListener('click', event => {
  if (location.hash === '#matches') {
    event.preventDefault();
    render();
  }
});
function retryUnavailable() {
  if (!document.hidden && main.querySelector('.retry-section')) render(false);
}
window.addEventListener('online',retryUnavailable);
document.addEventListener('visibilitychange',retryUnavailable);
setInterval(()=>{ if (['', '#matches'].includes(location.hash)) retryUnavailable(); },60000);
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


