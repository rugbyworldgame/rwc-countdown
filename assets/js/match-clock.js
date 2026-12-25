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

// Multiview entry uses the same schedule and video rules as /multicast/.
(() => {
  const heading = document.querySelector('.match-stream .stream-heading');
  if (!heading) return;
  const link = document.createElement('a');
  link.href = '/multicast/';
  link.textContent = 'Мультипросмотр';
  link.style.cssText = 'display:none;align-items:center;justify-content:center;gap:10px;padding:10px 18px;margin:0 0 12px;border:1px solid #518e7b;border-radius:12px;background:#193830;color:#bbf6df;font:700 15px/1.5 system-ui;text-decoration:none';
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden','true');
  icon.style.cssText = 'width:16px;height:16px;background:linear-gradient(currentColor 0 0) 0 0/7px 7px space';
  link.prepend(icon);
  heading.after(link);
  function endOf(m) {
    const start = Date.parse(m.start),
      explicit = Date.parse(m.end);
    if (Number.isFinite(explicit)) return explicit;
    if (m.sessionTitle && Array.isArray(m.scheduleBlocks)) {
      const games = m.scheduleBlocks.at(-1)?.games,
        last = games?.at(-1)?.time;
      if (
        /^\d{1,2}:\d{2}$/.test(last || "") &&
        /^\d{4}-\d{2}-\d{2}/.test(m.start)
      ) {
        let end = Date.parse(
          m.start.slice(0, 10) + "T" + last.padStart(5, "0") + ":00+03:00",
        );
        if (end < start) end += 86400000;
        if (Number.isFinite(end)) return end + 40 * 60000;
      }
    }
    return start + 140 * 60000;
  }
  function validVideo(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" &&
        ["vkvideo.ru", "vk.ru", "vk.com"].includes(u.hostname) &&
        u.pathname === "/video_ext.php" &&
        /^[-\d]+$/.test(u.searchParams.get("oid") || "") &&
        /^\d+$/.test(u.searchParams.get("id") || "")
        ? u.href
        : null;
    } catch {
      return null;
    }
  }
  function normal(m) {
    return {
      id: String(m.id),
      title:
        m.sessionTitle ||
        m.selectorTitle ||
        [m.home?.name, m.away?.name].filter(Boolean).join(" — ") ||
        "Трансляция",
      competition: m.competition || "",
      start: Date.parse(m.start),
      end: endOf(m),
      status: m.status,
      video: validVideo(m.video),
    };
  }
  function inWindow(m, now) {
    return (
      !!m.video &&
      !["cancelled", "postponed", "finished"].includes(m.status) &&
      Number.isFinite(m.start) &&
      Number.isFinite(m.end) &&
      (m.start <= now || m.status === "live") &&
      now < m.end
    );
  }

  let matches = [], busy = false;
  function show() {
    const now = Date.now();
    const count = matches.filter(m => inWindow(m,now)).length;
    link.style.display = count >= 2 ? 'flex' : 'none';
    link.setAttribute('aria-label','Мультипросмотр. Доступно трансляций: '+count);
  }
  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch('/data/matches.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if (!response.ok) return;
      const data = await response.json();
      const featured = new Set(data.featured);
      matches = data.matches.filter(m => featured.has(m.id)).map(normal);
    } catch { /* Keep ordinary playback independent of the schedule request. */ }
    finally { busy = false; show(); }
  }
  refresh();
  setInterval(refresh,30000);
  setInterval(show,5000);
  document.addEventListener('visibilitychange',refresh);
})();
