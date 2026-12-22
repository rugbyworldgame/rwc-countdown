function seasonLabel(year,count) {
  let label=year;
  if (/^\d{4}$/.test(year)) label+=' год';
  else if (/^\d{4}\/\d{2,4}$/.test(year)) label='Сезон '+year;
  else if (/^\d{4}[-–]\d{2,4}$/.test(year)) {
    const [start,end]=year.split(/[-–]/);
    label=start+'–'+(end.length===2?start.slice(0,2)+end:end)+' годы';
  }
  const last=count%10, teens=count%100;
  const noun=teens>=11 && teens<=14?'матчей':last===1?'матч':last>=2 && last<=4?'матча':'матчей';
  return label+' / '+count+' '+noun;
}

function filterCatalog(catalog,form,addNode=add,makeLink=(parent,title,id)=>link(parent,title,{t:id,tour:id}),norm=normalize) {
  const panel=document.createElement('details');
  form.before(panel);
  addNode(panel,'summary','Выбрать турнир');
  const label=addNode(panel,'label','Название турнира');
  const input=addNode(label,'input');
  input.type='search';
  const filters=Object.entries({kind:'Тип турнира',discipline:'Дисциплина',age:'Возраст',region:'Полушарие'}).map(([key,title])=>{
    const select=addNode(addNode(panel,'label',title),'select');
    select.add(new Option('Все',''));
    function group(value) {
      if (key!=='age') return value;
      if (['Юниоры','U17','U18'].includes(value)) return 'Юниорские';
      return ['U19','U20','U21'].includes(value)?'Молодёжные':value;
    }
    const values=Object.values(catalog).map(t=>group(t.facets[key]));
    for (const value of new Set(values)) select.add(new Option(value,value));
    return t=>!select.value || group(t.facets[key])===select.value;
  });
  const result=addNode(panel,'div');
  function show() {
    result.replaceChildren();
    for (const [id,t] of Object.entries(catalog)) {
      if (filters.every(f=>f(t)) && norm(t.title+' '+t.en).includes(norm(input.value))) {
        makeLink(result,t.title,id);
      }
    }
    if (!result.children.length) addNode(result,'p','Турниры не найдены');
  }
  panel.oninput=show;
  panel.ontoggle=()=>{if(panel.open)show();};
}

function teamOptions(list,team,profiles,scope,reset,field,addNode,navigate) {
  const levels=['Дисциплина','Пол','Возраст'];
  function step(path) {
    reset();
    const rows=profiles[team].filter(row=>(!scope || row[3]===scope) && path.every((value,i)=>value===row[i]));
    const i=path.length;
    for (const value of new Set(rows.map(row=>row[i]))) {
      const item=addNode(list,'span',team+' · '+[...path,value].join(' · '));
      item.id='hint-'+list.children.length;
      item.setAttribute('role','option');
      addNode(item,'small',levels[i]);
      item.onmousedown=e=>e.preventDefault();
      item.onclick=()=>{
        if (i<2) return step([...path,value]);
        navigate({q:team,team,disc:path[0],sex:path[1],age:value,...(scope?{tour:scope}:{})});
      };
    }
    list.hidden=false;
    field.setAttribute('aria-expanded','true');
  }
  step([]);
}
