(() => {
  const config = document.getElementById('match-config');
  const schedule = window.RugbyMatchSelection;
  if (!config || !schedule?.inWindow) return;
  const initial = JSON.parse(config.textContent);
  const matchId = initial.id || location.pathname.split('/')[2];
  const fixtures = new Map(initial.fixtures.map(m=>[m.url,m]));
  let current = initial;
  const label = document.getElementById('countdownLabel');
  const values = document.getElementById('countdownValues');
  const wrap = document.getElementById('matchCountdown');
  const streamTime = document.querySelector('.stream-time');
  const cards = Array.from(document.querySelectorAll('.card-status'), badge => ({
    badge, fixture: fixtures.get(badge.closest('a').pathname)
  }));
  const days = Array.from(document.querySelectorAll('details[data-match-day]'),group=>({
    group, games:Array.from(group.querySelectorAll('a'),a=>fixtures.get(a.pathname))
  }));
  const links=[];
  const time = new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
  function addLink(parent, top) {
    if (!parent) return;
    const link=document.createElement('a');
    link.className='multi-entry';
    link.hidden=true;
    if (top) parent.prepend(link);
    else parent.after(link);
    links.push(link);
  }
  const topBar=document.querySelector('.archive-shortcut');
  addLink(topBar,true);
  const title=document.getElementById('stream-title');
  if (topBar && title && initial.fixtures.length>1 && document.querySelector('.match-stream iframe')) {
    const skip=document.createElement('a');
    skip.className='watch-shortcut shell';
    skip.href='#watch';
    skip.textContent='К плееру · '+title.textContent+' ↓';
    topBar.after(skip);
  }
  addLink(document.querySelector('.match-stream .stream-heading'),false);
  const player=document.querySelector('.match-stream .responsive-video');
  let game;
  if (matchId && player?.querySelector('iframe')) {
    game=document.createElement('a');
    game.className='match-game-link';
    game.hidden=true;
    game.href='/VideoRugbyGame/?match='+encodeURIComponent(matchId);
    game.target='_blank';
    game.rel='noopener noreferrer';
    game.textContent='🎮 Сыграть в ожидании трансляции';
    game.setAttribute('aria-label','Сыграть в ожидании трансляции в новой вкладке');
    player.after(game);
  }
  let liveData;
  function showLinks(now) {
    const active = (liveData || initial.fixtures).filter(m=>schedule.inWindow(m,now));
    const selected = active.some(m=>m.id===matchId);
    for (const link of links) {
      link.hidden=active.length<2;
      if (link.hidden) continue;
      const href='/multicast/'+(selected?'?match='+encodeURIComponent(matchId):'');
      const text='Мультипросмотр · '+active.length;
      if (link.textContent!==text) link.textContent=text;
      if (link.getAttribute('href')!==href) link.href=href;
      link.setAttribute('aria-label','Мультипросмотр. В эфире · '+active.length);
    }
  }
  function tick() {
    const now=Date.now();
    showLinks(now);
    for (const {group,games} of days) {
      const retired=games.length && games.every(m=>m && (schedule.finished(m,now) || m.status==='cancelled'));
      if (retired && !group.dataset.retired && !group.contains(document.activeElement)) {
        group.open=false;
        group.dataset.retired='1';
      } else if (!retired && group.dataset.retired) {
        group.open=true;
        delete group.dataset.retired;
      }
    }
    for (const {badge,fixture} of cards) {
      if (!fixture) continue;
      const state=schedule.state(fixture,now);
      const text=schedule.label(fixture,now);
      if (badge.textContent!==text) badge.textContent=text;
      badge.dataset.state=state;
      badge.hidden=false;
    }
    const state=schedule.state(current,now);
    const target=Date.parse(current.start);
    if (game) game.hidden=!(state==='scheduled' && target>now && schedule.hasVideo(current));
    if (streamTime) {
      streamTime.dataset.state=state;
      const message=state==='scheduled' ? 'Предстоит · '+time.format(target)+' МСК' : schedule.label(current,now);
      if (streamTime.textContent!==message) streamTime.textContent=message;
    }
    if (!label || !wrap || !values) return;
    wrap.dataset.state=state;
    values.hidden=state!=='scheduled';
    const title=values.hidden ? schedule.label(current,now) : 'До стартового свистка';
    if (label.textContent!==title) label.textContent=title;
    if (values.hidden) return;
    const left=Math.max(0,target-now);
    const parts=[Math.floor(left/86400000),Math.floor(left/3600000)%24,Math.floor(left/60000)%60,Math.floor(left/1000)%60];
    ['Days','Hours','Minutes','Seconds'].forEach((key,i)=>{
      const node=document.getElementById('match'+key);
      const part=String(parts[i]).padStart(2,'0');
      if(node.textContent!==part)node.textContent=part;
    });
  }
  let busy=false;
  async function refresh() {
    if (busy || document.hidden) return;
    busy=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch('/data/matches.json',{cache:'no-cache',signal:controller.signal});
      if (!response.ok) return;
      const data=await response.json();
      if (!schedule.validSchedule(data)) return;
      const byId=new Map(data.matches.map(m=>[m.id,m]));
      liveData=data.featured.map(id=>byId.get(id));
      // Update only timing and labels. Do not reload video or move the viewer.
      for (const fixture of fixtures.values()) {
        const m=byId.get(fixture.id);
        if (!m) continue;
        Object.assign(fixture,{status:m.status,start:m.start,end:m.end,hasVideo:schedule.hasVideo(m),session:!!m.sessionTitle,
          lastGameTime:m.scheduleBlocks?.at(-1)?.games?.at(-1)?.time});
      }
      if (byId.has(matchId)) current=byId.get(matchId);
      tick();
    } catch { /* The embedded schedule and the last valid update remain usable. */ }
    finally {clearTimeout(timeout);busy=false;}
  }
  function update() {
    if (!document.hidden) tick();
    setTimeout(update, values && !values.hidden ? 1000 : 5000);
  }
  window.addEventListener('pageshow',tick);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();refresh();}});
  window.addEventListener('online',refresh);
  update();
  refresh();
  setInterval(refresh,30000);
})();

// Only the four archive fields are copied. The permanent share URL stays clean.
(() => {
  const params=new URLSearchParams(location.search);
  if (params.get('from')!=='archive') return;
  const back=new URL('/match-center/archive/',location.origin);
  for (const k of ['q','c','s','page']) if (params.get(k)) back.searchParams.set(k,params.get(k));
  for (const a of document.querySelectorAll('a[href="/match-center/archive/"]')) a.href=back.href;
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

