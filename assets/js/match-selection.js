// One Moscow schedule for the website, multiview and the installed app.
// An estimated end is a listing boundary, never a playback stop command.
(function(root) {
  const minute = 60000;
  function endOf(m) {
    const start = Date.parse(m.start);
    const explicit = Date.parse(m.end);
    if (Number.isFinite(explicit)) return explicit;
    const time = m.lastGameTime || m.scheduleBlocks?.at(-1)?.games?.at(-1)?.time;
    if ((m.session || m.sessionTitle) && /^\d{1,2}:\d{2}$/.test(time || '')) {
      const day = new Date(start + 180 * minute);
      if (Number.isFinite(day.getTime())) {
        let last = Date.parse(day.toISOString().slice(0,10)+'T'+time.padStart(5,'0')+':00+03:00');
        if (last < start) last += 1440 * minute;
        if (Number.isFinite(last)) return last + 40 * minute;
      }
    }
    return start + 140 * minute;
  }
  function finished(m, now = Date.now()) {
    if (m.status === 'finished') return true;
    if (['postponed','cancelled'].includes(m.status)) return false;
    // A manually confirmed live feed overrides an estimate, but not its explicit end.
    if (m.status === 'live' && !Number.isFinite(Date.parse(m.end))) return false;
    return now >= endOf(m);
  }
  function state(m, now = Date.now()) {
    if (finished(m, now)) return 'finished';
    if (['postponed','cancelled'].includes(m.status)) return m.status;
    if (m.status !== 'live' && !(now >= Date.parse(m.start))) return 'scheduled';
    if (!hasVideo(m)) return 'pending';
    return m.status === 'live' ? 'live' : 'started';
  }
  function label(m, now = Date.now()) {
    const session = m.session || m.sessionTitle;
    switch(state(m, now)) {
      case 'live':
      case 'started': return 'В эфире';
      case 'pending': return 'Ожидаем трансляцию';
      case 'finished': {
        const done = session ? 'Сессия завершена' : 'Матч завершён';
        return m.status === 'finished' || m.end ? done : done + ' по расписанию';
      }
      case 'postponed': return session ? 'Сессия перенесена' : 'Матч перенесён';
      case 'cancelled': return session ? 'Сессия отменена' : 'Матч отменён';
      default: return 'Предстоит';
    }
  }
  // The embedded schedule carries a flag, the full feed carries the VK embed.
  function hasVideo(m) {
    if (typeof m.hasVideo === 'boolean') return m.hasVideo;
    if (!m.video) return false;
    try {
      const u = new URL(m.video);
      return u.protocol === 'https:' && ['vkvideo.ru','vk.ru','vk.com'].includes(u.hostname) &&
        u.pathname === '/video_ext.php' && /^-?\d+$/.test(u.searchParams.get('oid') || '') &&
        /^\d+$/.test(u.searchParams.get('id') || '');
    } catch { return false; }
  }
  function inWindow(m, now = Date.now()) {
    return Number.isFinite(Date.parse(m.start)) && ['started','live'].includes(state(m,now));
  }
  function choose(matches,now = Date.now()){
    const list=matches.filter(m=>!['cancelled','postponed'].includes(m.status))
      .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
    const available=list.filter(m=>!finished(m,now));
    return available.filter(m=>m.status==='live' || Date.parse(m.start)<=now).pop() || available[0] || list.pop();
  }
  function validSchedule(data) {
    if (!Array.isArray(data?.matches) || !Array.isArray(data.featured)) return false;
    const ids = new Set();
    for (const m of data.matches) {
      if (!m || typeof m.id !== 'string' || !m.id || ids.has(m.id) ||
          !Number.isFinite(Date.parse(m.start)) || (m.end && !Number.isFinite(Date.parse(m.end))) ||
          !(m.sessionTitle || (m.home?.name && m.away?.name))) return false;
      ids.add(m.id);
    }
    return data.featured.every(id=>ids.has(id)) && new Set(data.featured).size===data.featured.length;
  }
  root.RugbyMatchSelection={choose,finished,endOf,state,label,hasVideo,inWindow,validSchedule};
})(globalThis);
