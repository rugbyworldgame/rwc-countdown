// Use the same generated calendar and editorial cards as the public pages.
// Only copy text, dates and local flag paths. Navigation stays in the PWA.
const text=(root,selector)=>root.querySelector(selector)?.textContent.trim() || '';
function items(root,selector) {
  const nodes=[...root.querySelectorAll(selector)];
  if (!nodes.length) throw Error('Нет данных Кубка мира: '+selector);
  return nodes;
}

export async function cupSection(view,p,signal,{el,link,route,read}) {
  const section=p.get('view');
  const cup=params=>route('cup',params);
  const back=(label,params)=>link(view,'‹ '+label,cup(params),'back');
  async function source(path) {
    const html=await read(path,signal,true);
    return new DOMParser().parseFromString(html,'text/html');
  }

  function fixture(parent,match,context) {
    const row=el(parent,'article',null,'row cup-fixture');
    el(row,'time',text(match,'time')).dateTime=match.querySelector('time').dateTime;
    el(row,'strong',text(match,'b'));
    const meta=el(row,'small');
    for (const part of match.querySelector('small').childNodes) {
      if (part.nodeName==='A' && part.hash) {
        link(meta,part.textContent,cup({...context,arena:part.hash.slice(1)}),'cup-arena');
      } else meta.append(part.textContent);
    }
  }

  function calendar(doc) {
    const groups=items(doc,'.fixture-list');
    el(view,'h1','Расписание турнира');
    const filters=el(view,'div',null,'cup-filters');
    function filter(name,label,all) {
      const field=el(filters,'select');
      field.name=name;
      field.setAttribute('aria-label',label);
      field.add(new Option(all,''));
      const options=items(doc,'#calendar-filters select[name="'+name+'"] option');
      for (const option of options) if (option.value) field.add(new Option(option.text,option.value));
      field.value=p.get(name)||'';
      if (field.selectedIndex<0) field.value='';
      return field;
    }
    const fields=[
      filter('stage','Группа или стадия','Все этапы'),
      filter('teams','Сборная','Все сборные'),
      filter('venue','Стадион','Все стадионы')
    ];
    const actions=el(view,'div',null,'cup-actions');
    const count=el(actions,'p',null,'meta');
    count.setAttribute('role','status');
    const reset=el(actions,'button','Сбросить');
    const results=el(view,'div');
    function show() {
      const params={view:'schedule'};
      for (const field of fields) if (field.value) params[field.name]=field.value;
      results.replaceChildren();
      let total=0;
      for (const group of groups) {
        const matches=items(group,'article').filter(match=>fields.every(field=>
          !field.value || match.dataset[field.name].split('|').includes(field.value)));
        if (!matches.length) continue;
        el(results,'h2',group.previousElementSibling.textContent);
        for (const match of matches) fixture(results,match,params);
        total+=matches.length;
      }
      count.textContent=total?'Матчей: '+total:'По выбранным условиям матчей нет.';
      reset.disabled=!fields.some(field=>field.value);
      if (view.isConnected) history.replaceState(history.state,'',cup(params));
    }
    filters.onchange=show;
    reset.onclick=()=>{ for (const field of fields) field.value=''; show(); };
    show();
  }

  function teams(doc) {
    el(view,'h1','Участники');
    for (const group of items(doc,'.participant-group')) {
      el(view,'h2',text(group,'h2'));
      for (const card of items(group,'.team-card')) {
        const team=card.getAttribute('href').slice(1);
        const row=link(view,'',cup({view:'participants',team}),'row cup-team');
        const src=card.querySelector('img')?.getAttribute('src');
        if (/^\/assets\/flags\/[a-z-]+\.svg$/.test(src)) {
          const flag=el(row,'img');
          flag.alt=''; flag.loading='lazy'; flag.src=src;
        }
        const label=el(row,'span');
        el(label,'strong',text(card,'b'));
        el(label,'small',text(card,'small'));
      }
    }
  }

  function profile(doc,team) {
    back('Участники',{view:'participants'});
    el(view,'h1',text(doc,'.team-hero h1'));
    el(view,'p',[text(doc,'.team-nickname'),text(doc,'.team-hero .kicker')].filter(Boolean).join(' · '));
    el(view,'h2',text(doc,'.team-fixtures h2'));
    for (const match of items(doc,'.team-fixtures article')) fixture(view,match,{view:'participants',team});
    el(view,'h2',text(doc,'.team-story h2'));
    for (const para of doc.querySelectorAll('.team-story p')) el(view,'p',para.textContent);
    const qualification=text(doc,'.qualification-band p');
    if (qualification && !text(doc,'.team-story').includes(qualification)) el(view,'p',qualification);
    const stats=el(view,'details');
    el(stats,'summary','Статистика на Кубках мира');
    el(stats,'p',text(doc,'.team-summary p'));
    for (const item of doc.querySelectorAll('.record-card dl div')) {
      el(stats,'strong',text(item,'dt'));
      el(stats,'p',[text(item,'dd b'),text(item,'dd small')].filter(Boolean).join(' · '));
    }
  }

  function stadiums(doc,arena) {
    const cards=items(doc,'.venue-card');
    const selected=cards.find(card=>card.querySelector('h3').id===arena);
    el(view,'h1',selected?text(selected,'h3'):'Стадионы');
    for (const card of selected?[selected]:cards) {
      const row=el(view,'article',null,'row cup-venue');
      el(row,'small',text(card,'.venue-city small'));
      if (!selected) el(row,'h2',text(card,'h3'));
      if (text(card,'.venue-badge')) el(row,'strong',text(card,'.venue-badge'));
      el(row,'p',text(card,'.venue-main p'));
      for (const item of card.querySelectorAll('dl div')) {
        el(row,'small',text(item,'dt')+' · '+text(item,'dd'));
      }
    }
    if (selected) link(view,'Все стадионы',cup({view:'stadiums'}),'pill');
  }

  if (p.has('arena') && (section==='schedule' || section==='participants' && p.has('team'))) {
    const previous=new URLSearchParams(p);
    previous.delete('arena');
    back(section==='schedule'?'К расписанию':'К сборной',previous);
    return stadiums(await source('/stadiums'),p.get('arena'));
  }
  if (section==='participants' && p.has('team')) {
    // Resolve only published team slugs, never request an arbitrary hash path.
    const {teams}=await read('/data/world-cup-2027.json',signal);
    const team=p.get('team');
    if (Object.hasOwn(teams,team)) return profile(await source('/'+team),team);
  }
  back('Кубок мира 2027');
  if (section==='schedule') return calendar(await source('/schedule'));
  if (section==='participants') return teams(await source('/participants'));
  return stadiums(await source('/stadiums'));
}
