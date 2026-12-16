// The key exists only after opt-in. No list of pages, identities or payment data.
const KEY = 'rugby:match-reminder:v1';
const DAY = 86400000;
const PAUSE = 30 * DAY;
const calendar = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: 'numeric', day: 'numeric'
});

// A rugby weekend runs from Thursday (PRO D2) through Sunday in Moscow.
// Use the date of Thursday as one key, including across month and year boundaries.
export function weekend(now) {
  const parts = Object.fromEntries(calendar.formatToParts(now).map(p => [p.type, p.value]));
  const day = Date.UTC(+parts.year, +parts.month - 1, +parts.day);
  const offset = (new Date(day).getUTCDay() + 3) % 7;
  return offset < 4 ? day - offset * DAY : null;
}

function read() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  let state;
  try { state = JSON.parse(raw); } catch { return null; }
  if (state?.enabled !== true || !Number.isInteger(state.count) ||
      state.count < 0 || state.count > 3 || !Number.isSafeInteger(state.last) ||
      !Number.isSafeInteger(state.until) || state.last < 0 || state.until < 0) return null;
  return state;
}

function write(state) {
  if (state) localStorage.setItem(KEY, JSON.stringify(state));
  else localStorage.removeItem(KEY);
}

export function mountWelcome(slot) {
  if (slot.querySelector('.mc-welcome') || !slot.querySelector('#project-support.match-gift')) return;
  const root = document.createElement('div');
  root.className = 'mc-welcome';
  root.innerHTML = `
    <div class="mc-welcome-bar">
      <button type="button" class="mc-welcome-toggle" aria-expanded="false" aria-controls="mc-letter">
        Обращение к зрителям
      </button>
      <div class="mc-preference ym-hide-content">
        <label><input type="checkbox" autocomplete="off" aria-describedby="mc-privacy">Напоминать о поддержке</label>
        <small id="mc-privacy">С третьего уикенда, не чаще раза в 30 дней. Счётчик хранится в этом браузере.</small>
      </div>
    </div>
    <aside id="mc-letter" class="mc-letter" aria-labelledby="mc-greeting" hidden>
      <h2 id="mc-greeting">Рады, что вы с нами!</h2>
      <p>Хочется, чтобы самой сложной задачей в регбийные выходные оставался выбор матча. Особенно когда их одновременно три.</p>
      <p>Каждую неделю мы собираем трансляции, готовим составы и превью, пополняем библиотеку мирового регби.</p>
      <p>Если Матч-центр стал частью ваших регбийных выходных, будем благодарны за поддержку его дальнейшего развития.</p>
      <div class="mc-letter-actions">
        <a href="#project-support">Поддержать Матч-центр</a>
        <button type="button" class="mc-already">Я уже поддерживаю</button>
        <button type="button" class="mc-close">Закрыть</button>
      </div>
    </aside>
    <span class="mc-feedback" role="status"></span>`;

  const toggle = root.querySelector('.mc-welcome-toggle');
  const box = root.querySelector('input');
  const letter = root.querySelector('.mc-letter');
  const feedback = root.querySelector('.mc-feedback');
  let observer;
  let automatic = false;

  function display(open, auto = false) {
    observer?.disconnect();
    automatic = open && auto;
    letter.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    feedback.textContent = '';
  }

  function unavailable() {
    box.checked = false;
    root.querySelector('.mc-preference').hidden = true;
    if (automatic) display(false);
  }

  // Start the cooldown only if the visitor actually reaches the greeting.
  function pause() {
    try {
      const state = read();
      if (state) write({...state, until: Date.now() + PAUSE});
    } catch { unavailable(); }
  }

  function dismiss() {
    display(false);
    pause();
    toggle.focus({preventScroll:true});
  }

  function sync() {
    try {
      const state = read();
      box.checked = Boolean(state);
      if (automatic && (!state || state.until > Date.now())) display(false);
    } catch { unavailable(); }
  }

  function visit() {
    if (document.visibilityState !== 'visible') return;
    try {
      const state = read();
      box.checked = Boolean(state);
      if (!state) return;
      const now = Date.now();
      const key = weekend(now);
      if (key === null) return;
      if (state.last < key) {
        state.last = key;
        state.count = Math.min(3, state.count + 1);
        write(state);
      }
      if (state.count < 3 || state.last !== key || state.until > now ||
          !letter.hidden || location.hash === '#project-support') return;
      display(true, true);
      if (!window.IntersectionObserver) { pause(); return; }
      observer = new IntersectionObserver(entries => {
        if (!automatic || !entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        pause();
      });
      observer.observe(root.querySelector('#mc-greeting'));
    } catch { unavailable(); }
  }

  toggle.addEventListener('click', () => {
    if (letter.hidden) display(true);
    else dismiss();
  });
  root.querySelector('.mc-close').addEventListener('click', dismiss);
  letter.addEventListener('keydown', e => {
    if (e.key === 'Escape') dismiss();
  });
  // The existing menu.js handler scrolls to the permanent payment choices.
  letter.querySelector('a').addEventListener('click', () => {
    display(false);
    pause();
  });
  root.querySelector('.mc-already').addEventListener('click', () => {
    display(false);
    toggle.focus({preventScroll:true});
    try {
      if (box.checked) write(null);
      box.checked = false;
      feedback.textContent = 'Спасибо за поддержку! Напоминания отключены.';
    } catch {
      unavailable();
      feedback.textContent = 'Спасибо за поддержку! Браузер не смог сохранить настройку.';
    }
  });
  box.addEventListener('change', () => {
    const enabled = box.checked;
    try {
      if (enabled) {
        const first = weekend(Date.now());
        write({enabled:true, count:first === null ? 0 : 1, last:first ?? 0, until:0});
      } else {
        write(null);
        if (automatic) display(false);
      }
      feedback.textContent = '';
    } catch {
      unavailable();
      feedback.textContent = 'Браузер не смог сохранить настройку.';
    }
  });
  slot.append(root);
  window.addEventListener('storage', e => {
    if (e.key === KEY || e.key === null) sync();
  });
  window.addEventListener('pageshow', e => {
    if (e.persisted) { sync(); visit(); }
  });
  if (document.visibilityState === 'visible') visit();
  else document.addEventListener('visibilitychange', visit, {once:true});
}
