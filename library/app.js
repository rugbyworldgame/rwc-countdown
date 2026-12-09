const root = document.querySelector('#content');
const form = document.querySelector('form');
const params = new URLSearchParams(location.search);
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
  const a = link(parent,title,{t:key,y:year,w:week,n:num,...(query ? {q:query} : {})});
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
  link(root,query?'← К результатам поиска':'← К списку записей',query?{q:query}:{t:key,y:year,w});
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
  const key=params.get('t');
  if (params.has('n')) return watch(key,catalog[key],params.get('y'));
  const terms=normalize(query).split(' ');
  const results=[];
  const status=add(root,'p',query?'Идёт поиск…':'Нажмите на название или «+», чтобы раскрыть раздел.');
  if (query) link(root,'← Все турниры',{});
  for (const [id,t] of Object.entries(catalog)) {
    const box=query?null:section(root,t.title+' · '+t.en);
    if (box && key===id) box.open=true;
    for (const [year,meta] of Object.entries(t.seasons).sort(([a],[b])=>b.localeCompare(a))) {
      if (!query) {
        browse(box,id,year,meta);
        continue;
      }
      const index=await read(meta.file+'.search');
      for (const [w,num,name,label,aliases] of index) {
        const text=normalize([t.title,t.en,year,label,name,aliases].join(' '));
        if (terms.every(term=>text.includes(term))) results.push([id,year,w,num,name,[t.title,year,label].filter(Boolean).join(' · ')]);
      }
    }
  }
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
main().catch(()=>link(root,'Запись недоступна. Вернуться к каталогу',{}));
