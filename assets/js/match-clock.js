(() => {
  const config = document.getElementById('match-config');
  if (!config) return;
  const match = JSON.parse(config.textContent);
  const {start} = match;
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
  const cards = Array.from(document.querySelectorAll('.card-status'), badge => ({
    badge, fixture: fixtures.get(badge.closest('a').pathname)
  }));
  function stateOf(fixture, now) {
    if (finished(fixture, now)) return 'finished';
    if (fixture.status === 'scheduled' && now >= Date.parse(fixture.start)) return 'started';
    return fixture.status;
  }
  function statusLabel(state, session) {
    switch (state) {
      case 'live': return 'В эфире';
      case 'started': return session ? 'Сессия началась' : 'Матч начался';
      case 'finished': return session ? 'Сессия завершена' : 'Матч завершён';
      case 'postponed': return 'Матч перенесён';
      case 'cancelled': return 'Матч отменён';
      default: return '';
    }
  }
  function tick() {
    const now=Date.now(), left=target-now;
    refreshDays(now);
    for (const {badge, fixture} of cards) {
      if (!fixture) continue;
      const state = stateOf(fixture, now);
      if (badge.dataset.state === state) continue;
      badge.dataset.state = state;
      badge.textContent = statusLabel(state, fixture.session);
      badge.hidden = !badge.textContent;
    }
    const state = stateOf(match, now);
    const message = statusLabel(state, match.session);
    if (streamTime && message) {
      streamTime.dataset.state = state;
      streamTime.textContent = message;
    }
    if (!label || !wrap || !values) return;
    wrap.dataset.state = state;
    if (message) {
      label.textContent = message;
      values.hidden = true;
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

// Optional, isolated from the player, fixture selection and payment controls.
if (window.self === window.top) {
  const supportSlot = document.querySelector('.match-stream #project-support-slot');
  if (supportSlot) {
    import('/assets/js/match-welcome.js?v=1')
      .then(({ mountWelcome }) => mountWelcome(supportSlot))
      .catch(() => { /* Keep the original support block available. */ });
  }
}
