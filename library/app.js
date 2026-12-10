const root = document.querySelector('#content');
const form = document.querySelector('form');
const params = new URLSearchParams(location.search);
const filter = params.get('tour') || '';
const stage = params.get('stage') || '';
const season = params.get('season') || '';
const context = Object.fromEntries(['tour','stage','season'].filter(k=>params.has(k)).map(k=>[k,params.get(k)]));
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
  const years = section(parent,year+' · '+meta.count);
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
  link(root,query?'← К результатам поиска':'← К списку записей',query?{q:query,...context}:{t:key,y:year,w});
  const weeks=await read(t.seasons[year].file);
  const week=weeks.find(item=>item.id===w);
  const match=week.matches.find(item=>item.num===params.get('n'));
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
  setupSuggestions(catalog);
  const key=params.get('t');
  if (params.has('n')) return watch(key,catalog[key],params.get('y'));
  const terms=normalize(query).split(' ');
  const results=[];
  const pending=[];
  const status=add(root,'p',query?'Идёт поиск…':'Нажмите на название или «+», чтобы раскрыть раздел.');
  if (query) link(root,'← Все турниры',{});
  for (const [id,t] of Object.entries(catalog)) {
    if (filter && id!==filter) continue;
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
      for (const [w,num,name,label,aliases] of index) {
        if (stage && label.split(',')[0]!==stage) continue;
        if (!season && /^\d{4}$/.test(query) && !name.includes(query)) continue;
        const text=normalize([t.title,t.en,year,label,name,aliases].join(' '));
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
    pick.setAttribute('aria-label','Турнир');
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
    try { items.push(...await getHints()); } catch { /* Enter still submits a search. */ }
    if (request!==revision) return;
    const matches=items.filter(([kind,title,id])=>(!scope || scope===id) &&
      (normalize(title).split(' ').some(word=>word.startsWith(term)) || normalize(title).startsWith(term)
       || kind==='турнир' && normalize(catalog[id].en).includes(term)));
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
