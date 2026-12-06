(() => {
  const config = document.getElementById('match-config');
  if (!config) return;
  const match = JSON.parse(config.textContent);
  const {start,status} = match;
  const target = Date.parse(start), label = document.getElementById('countdownLabel');
  const values = document.getElementById('countdownValues');
  const wrap = document.getElementById('matchCountdown');
  const {finished} = globalThis.RugbyMatchSelection;
  const fixtures = new Map(match.fixtures.map(m=>[m.url,m]));
  function refreshDays(now) {
    document.querySelectorAll('details[data-match-day]').forEach(group=>{
      const games=Array.from(group.querySelectorAll('a'),a=>fixtures.get(a.pathname));
      if (!group.dataset.retired && games.length && games.every(m=>m && (finished(m,now)||m.status==='cancelled'))) {
        group.open=false;
        group.dataset.retired='1';
      }
    });
  }
  const streamTime = document.querySelector('.stream-time');
  const statusText = label?.textContent;
  function tick() {
    const now=Date.now(), left=target-now;
    refreshDays(now);
    if (finished(match,now)) {
      const message=match.session?'Сессия завершена':'Матч завершён';
      if (streamTime) streamTime.textContent=message;
      if (label) label.textContent=message;
      if (values) values.hidden = true;
      if (wrap) wrap.dataset.state = 'finished';
      return;
    }
    if (!label || !wrap || !values) return;
    if (status !== 'scheduled' || left<=0) {
      values.hidden=true;
      wrap.dataset.state=status === 'scheduled' ? 'started' : status;
      label.textContent=status==='scheduled' ? (match.session?'Сессия началась':'Матч начался') : statusText;
      if (streamTime) streamTime.textContent=label.textContent;
      return;
    }
    label.textContent='До стартового свистка'; values.hidden=false;
    const parts=[Math.floor(left/86400000),Math.floor(left/3600000)%24,Math.floor(left/60000)%60,Math.floor(left/1000)%60];
    ['Days','Hours','Minutes','Seconds'].forEach((key,i)=>document.getElementById('match'+key).textContent=String(parts[i]).padStart(2,'0'));
  }
  function update() {
    tick();
    setTimeout(update, values && !values.hidden ? 1000 : 60000);
  }
  window.addEventListener('pageshow',tick);
  document.addEventListener('visibilitychange',tick);
  update();
})();

(() => {
  const link = document.getElementById('shareMatch');
  if (!link || !navigator.clipboard?.writeText) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'share-match';
  button.textContent = 'Скопировать ссылку на матч';
  link.replaceWith(button);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      document.getElementById('shareStatus').textContent = 'Ссылка скопирована';
    } catch {
      button.replaceWith(link);
      document.getElementById('shareStatus').textContent = 'Скопируйте адрес ссылки вручную';
      link.focus();
    }
  });
})();
