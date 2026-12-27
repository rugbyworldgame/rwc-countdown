(() => {
  const el = id => document.getElementById(id);
  const norm = s => s.toLocaleLowerCase('ru').replaceAll('ё','е').trim();
  const entries = Array.from(el('fixtures').children, row => {
    const link = row.querySelector('a');
    return {row, link, path:link.pathname, name:norm(link.textContent)};
  });
  const params = new URLSearchParams(location.search);
  const filters = {q:'query', c:'competition', s:'season'};
  for (const [k,id] of Object.entries(filters)) {
    const input=el(id);
    input.value=params.get(k) || '';
    if (input.selectedIndex < 0) input.value='';
  }
  let page=Math.max(0, (parseInt(params.get('page'),10) || 1)-1);
  function show() {
    const q=norm(el('query').value), c=el('competition').value, s=el('season').value;
    const found=entries.filter(x=>x.name.includes(q) && (!c || x.row.dataset.comp===c) && (!s || x.row.dataset.season===s));
    const total=Math.ceil(found.length/25);
    page=Math.max(0,Math.min(page,total-1));
    const visible=new Set(found.slice(page*25,page*25+25));
    const state=new URLSearchParams();
    for (const [k,id] of Object.entries(filters)) {
      const v=el(id).value.trim();
      if (v) state.set(k,v);
    }
    if (page) state.set('page',String(page+1));
    const address=new URL(location.href);
    for (const k of [...Object.keys(filters),'page']) {
      if (state.has(k)) address.searchParams.set(k,state.get(k));
      else address.searchParams.delete(k);
    }
    if (address.href!==location.href) {
      try {history.replaceState(history.state,'',address);} catch {}
    }
    for (const item of entries) {
      item.row.hidden=!visible.has(item);
      if (!item.row.hidden) item.link.href=item.path+(state.size ? '?from=archive&'+state : '')+'#watch';
    }
    el('count').textContent=found.length?'Найдено матчей: '+found.length:'Матчей не найдено.';
    el('pages').hidden=total<=1;
    el('prev').disabled=page===0;
    el('next').disabled=page>=total-1;
    el('number').textContent=total?'Страница '+(page+1)+' из '+total:'';
  }
  function restart(){page=0;show()}
  el('query').oninput=restart;
  el('competition').onchange=el('season').onchange=restart;
  el('reset').onclick=()=>{for(const id of Object.values(filters))el(id).value='';restart()};
  function move(delta){page+=delta;show();el('fixtures').querySelector('li:not([hidden]) a')?.focus()}
  el('prev').onclick=()=>move(-1);
  el('next').onclick=()=>move(1);
  el('filters').hidden=false;
  show();
})();
