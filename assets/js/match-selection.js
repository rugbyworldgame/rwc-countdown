(function(root){
  function finished(m,now){
    return m.status==='finished' || ((!m.status || ['scheduled','live'].includes(m.status)) &&
      now >= (m.end ? Date.parse(m.end) : Date.parse(m.start)+140*60000));
  }
  function choose(matches,now){
    const list=matches.filter(m=>!['cancelled','postponed'].includes(m.status))
      .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
    const available=list.filter(m=>!finished(m,now));
    return available.filter(m=>Date.parse(m.start)<=now).pop() || available[0] || list.pop();
  }
  root.RugbyMatchSelection={choose,finished};
})(globalThis);
