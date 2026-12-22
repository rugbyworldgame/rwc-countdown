const root = document.querySelector('#content');
const form = document.querySelector('form');
const params = new URLSearchParams(location.search);
const filter = params.get('tour') || '';
const stage = params.get('stage') || '';
const season = params.get('season') || '';
const context = Object.fromEntries(['tour','stage','season','team','disc','sex','age'].filter(k=>params.has(k)).map(k=>[k,params.get(k)]));
const query = params.get('q') || '';
form.elements.q.value = query;
function add(parent,tag,text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
async function read(file) {
  const response = await fetch('archive/' + file + '.json');
  if (!response.ok) throw Error(file);
  return response.json();
}
function link(parent,label,values) {
  const a = add(parent,'a',label);
  a.href = '?' + new URLSearchParams(values);
  return a;
}
function section(parent,title) {
  const item = add(parent,'details');
  add(item,'summary',title);
  return item;
}
function normalize(text) {
  return text.toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim();
}
function listing(parent,key,year,week,num,title,detail) {
  const a = link(parent,title,{t:key,y:year,w:week,n:num,...context,...(query ? {q:query} : {})});
  if (detail) add(a,'small',detail);
}
async function browse(parent,key,year,meta) {
  const years = section(parent,seasonLabel(year,meta.count));
  years.ontoggle = async () => {
    if (!years.open) return;
    years.ontoggle = null;
    try {
      const weeks = await read(meta.file);
      for (const week of weeks) {
        const target = week.name ? section(years,week.name) : years;
        for (const m of week.matches) {
          const info = m.versions.length>1 ? 'Версий: '+m.versions.length : '';
          listing(target,key,year,week.id,m.num,m.versions[0].name,info);
        }
      }
      if (params.get('w')) {
        for (const box of years.querySelectorAll('details')) {
          if ([...box.querySelectorAll('a')].some(a=>new URL(a.href).searchParams.get('w')===params.get('w'))) box.open=true;
        }
      }
    } catch { add(years,'p','Не удалось загрузить сезон. Обновите страницу.'); }
  };
  if (params.get('t')===key && params.get('y')===year) years.open=true;
}
async function watch(key,t,year) {
  const w=params.get('w');
  const weeks=await read(t.seasons[year].file);
  const num=params.get('n');
  const isMatch=(week,m)=>(week.id===w && String(m.num)===num) || (m.origin?.[0]===w && m.origin[1]===num);
  const week=weeks.find(week=>week.matches.some(m=>isMatch(week,m)));
  const match=week.matches.find(m=>isMatch(week,m));
  link(root,query?'← К результатам поиска':'← К списку записей',query?{q:query,...context}:{t:key,y:year,w:week.id});
  add(root,'p',[t.title,year,week.name].filter(Boolean).join(' · '));
  const title=add(root,'h2');
  const select=add(root,'select');
  select.setAttribute('aria-label','Версия записи');
  select.hidden=match.versions.length===1;
  match.versions.forEach((v,i)=>select.add(new Option('Версия '+(i+1),i)));
  const slot=add(root,'div');
  const vk=add(root,'a','Открыть запись в VK ↗');
  vk.target='_blank';
  vk.rel='noopener';
  function play() {
    const v=match.versions[select.selectedIndex];
    title.textContent=v.name;
    vk.href=v.vk;
    slot.replaceChildren();
    const frame=add(slot,'iframe');
    frame.title=v.name;
    frame.allow='fullscreen; encrypted-media; picture-in-picture';
    frame.src=v.src;
  }
  select.onchange=play;
  play();
}
async function main() {
  const catalog=await read('catalog');
  const total = Object.values(catalog).reduce((sum, tournament) =>
    sum + Object.values(tournament.seasons).reduce((count, season) => count + season.count, 0), 0);
  const summary = document.createElement('p');
  const number = add(summary, 'strong', total.toLocaleString('ru-RU'));
  const plural = new Intl.PluralRules('ru').select(total);
  number.append(' ' + ({one:'матч', few:'матча', many:'матчей'}[plural] || 'матчей'));
  summary.append(' в библиотеке');
  document.querySelector('.library-intro h1').after(summary);
  setupSuggestions(catalog);
  const key=params.get('t');
  if (params.has('n')) return watch(key,catalog[key],params.get('y'));
  filterCatalog(catalog,form);
  const ageQuery=/^(.+?)\s+U(17|18|19|20|21)$/i.exec(query.trim());
  let exactTeam=context.team, exactAge=context.age, eligible=null;
  if (exactTeam || ageQuery) {
    const profiles=await getProfiles();
    if (!exactTeam && ageQuery) {
      exactTeam=Object.keys(profiles).find(name=>normalize(name)===normalize(ageQuery[1]));
      exactAge='U'+ageQuery[2];
    }
    if (exactTeam) eligible=new Set((profiles[exactTeam] || []).filter(([d,s,a])=>
      (!context.disc || d===context.disc) && (!context.sex || s===context.sex) && a===exactAge).map(row=>row[3]));
  }
  const terms=normalize(query).split(' ');
  const results=[];
  const pending=[];
  const status=add(root,'p',query?'Идёт поиск…':'Нажмите на название или «+», чтобы раскрыть раздел.');
  if (query) link(root,'← Все турниры',{});
  for (const [id,t] of Object.entries(catalog)) {
    if ((eligible && !eligible.has(id)) || filter && id!==filter) continue;
    const box=query?null:section(root,t.title+' · '+t.en);
    if (box && key===id) box.open=true;
    for (const [year,meta] of Object.entries(t.seasons).sort(([a],[b])=>b.localeCompare(a))) {
      if (season && year!==season) continue;
      if (stage && !season) {
        const hints=await getHints();
        const hit=hints.find(([kind,title,t])=>kind==='этап' && title===stage && t===id);
        if (hit?.[3].includes(year)) link(root,year,{q:stage,stage,tour:id,season:year});
        continue;
      }
      if (!query) {
        browse(box,id,year,meta);
        continue;
      }
      if (/^\d{4}$/.test(query) && meta.years && !meta.years.includes(query)) continue;
      pending.push({id,t,year,meta});
    }
  }
  for (let i=0; i<pending.length; i+=6) {
    const batch=pending.slice(i,i+6);
    const indexes=await Promise.all(batch.map(({meta})=>read(meta.file+'.search')));
    for (const [position,{id,t,year}] of batch.entries()) {
      const index=indexes[position];
      for (const [w,num,name,label,aliases,teams=[],sex] of index) {
        if (exactTeam && ((context.sex && sex!==context.sex) || !teams.some(([name,age])=>name===exactTeam && age===exactAge))) continue;
        if (stage && label.split(',')[0]!==stage) continue;
        if (!season && /^\d{4}$/.test(query) && !name.includes(query)) continue;
        const text=normalize([t.title,t.en,year,label,name,aliases,...teams.flat()].join(' '));
        if (terms.every(term=>text.includes(term))) results.push([id,year,w,num,name,[t.title,year,label].filter(Boolean).join(' · ')]);
      }
    }
  }
  if (stage && !season) { status.textContent=stage+' · Выберите сезон'; return; }
  if (!query) return;
  status.textContent='Найдено записей: '+results.length;
  const list=add(root,'div');
  const more=add(root,'button','Показать ещё');
  function next() {
    for (const row of results.splice(0,50)) listing(list,...row);
    more.hidden=!results.length;
  }
  more.onclick=next;
  next();
}
let profiles;
function getProfiles() { return profiles ||= read('profiles').catch(error=>{profiles=null; throw error;}); }
let dictionary;
function getHints() {
  return dictionary ||= read('hints').catch(error=>{ dictionary=null; throw error; });
}
function setupSuggestions(catalog) {
  const field=form.elements.q;
  const list=document.querySelector('#suggestions');
  let selected=-1, revision=0;
  let scope=filter;
  if (Object.keys(catalog).length>1) {
    const pick=document.createElement('select');
    pick.name='tour';
    pick.setAttribute('aria-label','Искать записи в турнире');
    pick.add(new Option('Все турниры',''));
    for (const [id,t] of Object.entries(catalog)) pick.add(new Option(t.title,id));
    pick.value=scope;
    form.querySelector('.search-box').before(pick);
    pick.onchange=()=>{ scope=pick.value; close(); field.focus(); };
  }
  function close() {
    revision++;
    selected=-1;
    list.replaceChildren();
    list.hidden=true;
    field.setAttribute('aria-expanded','false');
    field.removeAttribute('aria-activedescendant');
  }
  async function suggest() {
    close();
    const request=revision;
    const term=normalize(field.value);
    if (!term) return;
    const items=[];
    for (const [id,t] of Object.entries(catalog)) {
      items.push(['турнир',t.title,id]);
      for (const year of Object.keys(t.seasons)) items.push(['сезон',year,id]);
    }
    let teams={};
    try {
      const [hints,loaded]=await Promise.all([getHints(),getProfiles()]);
      teams=loaded;
      items.push(...hints.filter(row=>row[0]!=='команда'));
    } catch { /* Enter still submits a search. */ }
    if (request!==revision) return;
    const matches=items.filter(([kind,title,id])=>(!scope || scope===id) &&
      (normalize(title).split(' ').some(word=>word.startsWith(term)) || normalize(title).startsWith(term)
       || kind==='турнир' && normalize(catalog[id].en).includes(term)));
    const names=Object.keys(teams).filter(name=>normalize(name).startsWith(term) && teams[name].some(row=>!scope || row[3]===scope))
      .sort((a,b)=>a.length-b.length || a.localeCompare(b,'ru'));
    for (const title of names.slice(0,4)) {
      const option=add(list,'span',title);
      option.id='hint-'+list.children.length;
      option.setAttribute('role','option');
      add(option,'small','Команда · выбрать дисциплину');
      option.onmousedown=e=>e.preventDefault();
      option.onclick=()=>teamOptions(list,title,teams,scope,close,field,add,values=>{location.search=new URLSearchParams(values);});
    }
    for (const [kind,title,id] of matches.slice(0,5)) {
      const option=add(list,'span',title);
      option.id='hint-'+list.children.length;
      option.setAttribute('role','option');
      add(option,'small',kind+(kind==='турнир'?'':' · '+catalog[id].title));
      option.onmousedown=e=>e.preventDefault();
      option.onclick=()=>{
        const values={q:title,tour:id};
        if (kind==='этап') values.stage=title;
        if (kind==='сезон') values.season=title;
        location.search=new URLSearchParams(values);
      };
    }
    list.hidden=!list.children.length;
    field.setAttribute('aria-expanded',String(!list.hidden));
  }
  field.addEventListener('input',suggest);
  field.addEventListener('blur',close);
  field.addEventListener('keydown',event=>{
    if (list.hidden) return;
    if (event.key==='Escape') {close();return;}
    if (event.key==='Enter' && selected>=0) {
      event.preventDefault();list.children[selected].click();return;
    }
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const count=list.children.length;
    selected=event.key==='ArrowDown'?(selected+1)%count:(selected<=0?count-1:selected-1);
    Array.from(list.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===selected)));
    field.setAttribute('aria-activedescendant',list.children[selected].id);
  });
}

main().catch(()=>link(root,'Запись недоступна. Вернуться к каталогу',{}));

