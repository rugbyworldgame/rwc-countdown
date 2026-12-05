(() => {
  const config = document.getElementById('match-config');
  if (!config) return;
  const {start,status} = JSON.parse(config.textContent);
  const target = Date.parse(start), label = document.getElementById('countdownLabel');
  const values = document.getElementById('countdownValues');
  const wrap = document.getElementById('matchCountdown');
  const calendar = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Moscow'});
  let displayedDay;
  function refreshDays(today) {
    if (displayedDay === today) return;
    displayedDay = today;
    document.querySelectorAll('details[data-match-day]').forEach(group => {
      if (group.dataset.matchDay <= today) group.open = group.dataset.matchDay === today;
    });
  }
  const streamTime = document.querySelector('.stream-time');
  const statusText = label?.textContent;
  const matchDay = calendar.format(new Date(target));
  function tick() {
    const now = Date.now();
    const today = calendar.format(new Date(now));
    refreshDays(today);
    const left = target - now;
    // Allow late kick-offs to run past midnight before retiring yesterday's fixture.
    if (status === 'scheduled' && matchDay < today && left <= -3 * 3600000) {
      if (streamTime) streamTime.textContent = 'Матч завершён';
      if (label) label.textContent = 'Матч завершён';
      if (values) values.hidden = true;
      if (wrap) wrap.dataset.state = 'finished';
      return;
    }
    if (!label || !wrap || !values) return;
    if (status !== 'scheduled' || left<=0) {
      values.hidden=true;
      wrap.dataset.state=status === 'scheduled' ? 'started' : status;
      label.textContent=statusText;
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
