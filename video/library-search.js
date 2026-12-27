// Search the same editorial indexes and hints as /library/app.js.
const batchSize = 6;
const pageSize = 50;
const keys = ['q','tour','stage','season','team','disc','sex','age'];
let snapshot;

export function searchContext(p) {
  return Object.fromEntries(keys.filter(k=>p.get(k)).map(k=>[k,p.get(k)]));
}
function normalize(text) {
  return String(text??'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim();
}
function orderedSeasons(t) {
  return Object.entries(t.seasons).sort(([a],[b])=>b.localeCompare(a));
}
function readArchive(read,file,signal) {
  return read('/library/archive/'+file+'.json',signal);
}
function checkSignal(signal) {
  if (signal.aborted) throw new DOMException('Aborted','AbortError');
}

// Both library views use this runner. A failed season never invalidates its
// neighbours. Completed batches are available while later requests are pending.
export function createIndexSearch(catalog,context,eligible=null) {
  const {q='',tour='',season=''}=context;
  const terms=normalize(q).split(' ').filter(Boolean);
  const yearOnly=/^\d{4}$/.test(q);
  const pending=[];
  if (terms.length) for (const [id,t] of Object.entries(catalog)) {
    if (eligible && !eligible.has(id)) continue;
    if (!eligible && context.disc && t.facets?.discipline!==context.disc) continue;
    if (tour && id!==tour) continue;
    for (const [year,meta] of orderedSeasons(t)) {
      if (season && year!==season) continue;
      if (yearOnly && meta.years && !meta.years.includes(q)) continue;
      pending.push({id,t,year,meta});
    }
  }
  return {pending,total:pending.length,rows:[],visible:pageSize,seen:new Set(),terms,context,yearOnly};
}

async function searchSeason(job,entry,read,signal) {
  const {id,t,year,meta}=entry;
  const {context,terms,yearOnly}=job;
  const {stage,season,q}=context;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  signal.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,15000);
  try {
    const index=await readArchive(read,meta.file+'.search',controller.signal);
    if (!Array.isArray(index)) throw Error('Invalid season index');
    const matches=[];
    for (const row of index) {
      if (!Array.isArray(row) || typeof row[2]!=='string') throw Error('Invalid recording');
      const [w,num,name,label='',aliases='',teams=[],sex]=row;
      if (context.team && ((context.sex && context.sex!==sex) || !teams.some(([n,a])=>n===context.team && a===context.age))) continue;
      if (stage && label.split(',')[0]!==stage) continue;
      if (!season && yearOnly && !name.includes(q)) continue;
      const text=normalize([t.title,t.en,year,label,name,aliases,...teams.flat()].join(' '));
      if (terms.every(term=>text.includes(term))) {
        matches.push({t:id,y:year,w,n:String(num),name,detail:[t.title,year,label].filter(Boolean).join(' · ')});
      }
    }
    return matches;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
  }
}

async function scan(job,read,signal,progress) {
  checkSignal(signal);
  const pending=job.pending;
  const failed=[];
  progress(job.total-pending.length,job.total);
  for (let i=0;i<pending.length;i+=batchSize) {
    checkSignal(signal);
    const batch=pending.slice(i,i+batchSize);
    const responses=await Promise.allSettled(batch.map(entry=>searchSeason(job,entry,read,signal)));
    checkSignal(signal);
    for (const [position,response] of responses.entries()) {
      if (response.status==='rejected') { failed.push(batch[position]); continue; }
      for (const row of response.value) {
        const id=JSON.stringify([row.t,row.y,row.w,row.n]);
        if (job.seen.has(id)) continue;
        job.seen.add(id);
        job.rows.push(row);
      }
    }
    // A user can open an early result and return to it in the app.
    job.pending=failed.concat(pending.slice(i+batch.length));
    progress(job.total-pending.length+i+batch.length,job.total);
  }
  return job.rows;
}

export async function searchIndexes(catalog,context,read,signal,progress=()=>{}) {
  return scan(createIndexSearch(catalog,context),read,signal,progress);
}

export async function mountIndexResults(job,read,signal,{status,list,more,retry,append}) {
  let rendered=0;
  let running=false;
  status.setAttribute('role','status');
  status.tabIndex=-1;
  retry.hidden=more.hidden=true;
  const found=()=>'Найдено записей: '+job.rows.length.toLocaleString('ru-RU');
  function show() {
    while (rendered<job.rows.length && rendered<job.visible) append(job.rows[rendered++]);
    more.hidden=rendered>=job.rows.length;
  }
  more.onclick=()=>{ job.visible+=pageSize; show(); };
  async function run() {
    if (running || signal.aborted) return;
    running=true;
    retry.disabled=true;
    try {
      if (job.pending.length) await scan(job,read,signal,(done,total)=>{
        status.textContent='Идёт поиск… '+done+' из '+total+' · '+found();
        show();
      });
      if (signal.aborted) return;
      show();
      const missing=job.pending.length;
      retry.hidden=!missing;
      if (missing) {
        status.textContent=found()+' · Загружено сезонов: '+(job.total-missing)+' из '+job.total+
          '. Не удалось загрузить: '+missing+'.';
      } else {
        status.textContent=found();
        if (!job.rows.length) {
          const empty=document.createElement('p');
          empty.textContent='Записей по этому запросу нет. Попробуйте другое название или год.';
          list.append(empty);
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      status.textContent=found()+'. Не удалось завершить поиск.';
      retry.hidden=false;
    } finally {
      running=false;
      retry.disabled=false;
    }
  }
  retry.onclick=()=>{ status.focus({preventScroll:true}); void run(); };
  await run();
}

export function findHints(catalog,dictionary,value,scope='') {
  const term=normalize(value);
  if (!term) return [];
  const items=[];
  for (const [id,t] of Object.entries(catalog)) {
    items.push(['турнир',t.title,id]);
    for (const year of Object.keys(t.seasons)) items.push(['сезон',year,id]);
  }
  items.push(...dictionary);
  return items.filter(([kind,title,id])=>Object.hasOwn(catalog,id) && (!scope || scope===id) &&
    (normalize(title).split(' ').some(word=>word.startsWith(term)) || normalize(title).startsWith(term) ||
     kind==='турнир' && normalize(catalog[id].en).includes(term))).slice(0,5);
}

export function hintContext(kind,title,id) {
  return {q:title,tour:id,...(kind==='этап'?{stage:title}:{}),...(kind==='сезон'?{season:title}:{})};
}

export function stageSeasons(catalog,dictionary,context) {
  const hit=dictionary.find(([kind,title,id])=>kind==='этап' && title===context.stage && id===context.tour);
  const t=Object.hasOwn(catalog,context.tour)?catalog[context.tour]:null;
  return hit && t?orderedSeasons(t).map(([year])=>year).filter(year=>hit[3]?.includes(year)):[];
}

// The current successful result set and display position are retained in memory
// while a recording is playing. The hash also carries the full search context,
// so browser history, reloads and direct links work without that memory.
export function restoreLibrarySearch(view) {
  const saved=snapshot;
  if (saved && view.dataset.librarySearch===saved.key && saved.scroll) {
    requestAnimationFrame(()=>{
      if (view.isConnected && snapshot===saved) window.scrollTo(0,saved.scroll);
    });
  }
}

export function mountLibrarySearch(view,catalog,p,signal,{el,link,route,read,rerender}) {
  const context=searchContext(p);
  const key=route('library',context);
  const hasQuery=Boolean(context.q);
  const form=el(view,'form',null,'library-search');
  form.setAttribute('role','search');
  const fieldLabel=el(form,'label','Поиск по всему архиву'); fieldLabel.htmlFor='library-query';
  const scope=el(form,'select'); scope.setAttribute('aria-label','Турнир');
  scope.add(new Option('Все турниры',''));
  let count=0, seasons=0;
  for (const [id,t] of Object.entries(catalog)) {
    scope.add(new Option(t.title,id));
    for (const meta of Object.values(t.seasons)) { count+=Number(meta.count); seasons++; }
  }
  scope.value=context.tour||'';
  const controls=el(form,'div',null,'library-search-controls');
  const input=el(controls,'input'); input.id='library-query'; input.type='search';
  input.placeholder='Команда, город, турнир'; input.value=context.q||'';
  input.autocomplete='off'; input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-controls','library-hints');
  input.setAttribute('aria-expanded','false');
  const submit=el(controls,'button','Найти'); submit.type='submit';
  const hints=el(form,'div',null,'library-hints'); hints.id='library-hints';
  hints.setAttribute('role','listbox'); hints.hidden=true;
  const tip=el(form,'small','Общий поиск учитывает и город проведения. Для поиска по команде выберите её в подсказках.','meta');
  tip.id='library-search-tip'; input.setAttribute('aria-describedby',tip.id);
  el(form,'small',`${count.toLocaleString('ru-RU')} записей · ${seasons} сезонов / серий`,'meta');
  if (hasQuery || context.tour) link(form,'‹ Все турниры','#library','back');
  filterCatalog(catalog,form,el,(parent,title,id)=>link(parent,title,route('library',{tour:id})),normalize);
  let profiles;
  let dictionary,revision=0,selected=-1,timer;
  function getHints() {
    return dictionary ||= readArchive(read,'hints',signal).catch(error=>{ dictionary=null; throw error; });
  }
  function close() {
    clearTimeout(timer); revision++; selected=-1; hints.replaceChildren(); hints.hidden=true;
    input.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant');
  }
  signal.addEventListener('abort',close,{once:true});
  function navigate(values) {
    close(); snapshot=undefined;
    const target=route('library',values);
    if (location.hash===target) rerender(false); else location.hash=target;
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const q=input.value.trim();
    navigate({...q&&{q},...scope.value&&{tour:scope.value}});
  };
  async function suggest(current) {
    let data=[],teams={};
    try { [data,teams]=await Promise.all([getHints(),profiles ||= readArchive(read,'profiles',signal)]); } catch { /* Search still works without hints. */ }
    if (signal.aborted || current!==revision) return;
    const names=Object.keys(teams).filter(name=>normalize(name).startsWith(normalize(input.value)) && teams[name].some(row=>!scope.value || scope.value===row[3]));
    for (const name of names.sort((a,b)=>a.length-b.length || a.localeCompare(b,'ru')).slice(0,4)) {
      const item=el(hints,'div',name,'row library-hint');
      item.setAttribute('role','option'); item.id='library-hint-'+hints.children.length;
      el(item,'small','Команда · выбрать дисциплину');
      item.onpointerdown=e=>e.preventDefault();
      item.onclick=()=>teamOptions(hints,name,teams,scope.value,close,input,el,navigate);
    }
    for (const [kind,title,id] of findHints(catalog,data.filter(row=>row[0]!=='команда'),input.value,scope.value)) {
      const option=el(hints,'div',null,'row library-hint');
      option.id='library-hint-'+hints.children.length;
      option.setAttribute('role','option'); option.setAttribute('aria-selected','false');
      el(option,'strong',title); el(option,'small',kind+(kind==='турнир'?'':' · '+catalog[id].title));
      option.onpointerdown=event=>event.preventDefault();
      option.onclick=()=>navigate(hintContext(kind,title,id));
    }
    hints.hidden=!hints.children.length;
    input.setAttribute('aria-expanded',String(!hints.hidden));
  }
  input.oninput=()=>{
    close();
    if (!normalize(input.value)) return;
    const current=revision;
    timer=setTimeout(()=>void suggest(current),150);
  };
  input.onblur=close;
  scope.onchange=()=>{ close(); input.focus(); };
  input.onkeydown=event=>{
    if (event.isComposing || hints.hidden) return;
    if (event.key==='Escape') { close(); return; }
    if (event.key==='Enter' && selected>=0) {
      event.preventDefault(); hints.children[selected].click(); return;
    }
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const n=hints.children.length;
    selected=event.key==='ArrowDown'?(selected+1)%n:(selected<=0?n-1:selected-1);
    Array.from(hints.children).forEach((option,i)=>option.setAttribute('aria-selected',String(i===selected)));
    input.setAttribute('aria-activedescendant',hints.children[selected].id);
  };
  if (!hasQuery) return false;

  const status=el(view,'p','Идёт поиск…'); status.setAttribute('role','status');
  const retry=el(view,'button','Догрузить недостающие сезоны','pill');
  retry.type='button'; retry.hidden=true;
  const list=el(view,'div',null,'library-results');
  const more=el(view,'button','Показать ещё','pill'); more.type='button'; more.hidden=true;
  async function run() {
    if (context.stage && !context.season) {
      const years=stageSeasons(catalog,await getHints(),context);
      checkSignal(signal);
      status.textContent=context.stage+' · Выберите сезон';
      for (const year of years) link(list,year,route('library',{...context,season:year}));
      if (!years.length) el(list,'p','Сезоны для этого этапа не найдены. Измените запрос.');
      return;
    }
    if (snapshot?.key!==key) snapshot={...createIndexSearch(catalog,context),key,scroll:0};
    const saved=snapshot;
    view.dataset.librarySearch=key;
    await mountIndexResults(saved,read,signal,{status,list,more,retry,append(row) {
      const a=link(list,'',route('library',{t:row.t,y:row.y,w:row.w,n:row.n,...context}));
      el(a,'strong',row.name); el(a,'small',row.detail);
      a.onclick=()=>{ saved.scroll=window.scrollY; };
    }});
  }
  void run().catch(()=>{
    if (signal.aborted) return;
    status.textContent='Не удалось завершить поиск. Проверьте подключение и повторите запрос.';
    list.replaceChildren(); more.hidden=true;
    const retry=el(list,'button','Повторить поиск'); retry.type='button';
    retry.onclick=()=>navigate(context);
  });
  return true;
}

