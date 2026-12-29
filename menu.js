// Calendar-bounded campaign; no campaign assets are requested after expiry.
if (Date.now() < Date.parse('2026-10-01T21:00:00Z')) {
  import('/assets/js/one-year.js?v=20261001').catch(() => {});
}

// Shared page controls: loaded once on every page that uses the site menu.
(function initPageControls() {
  if (document.getElementById('back-to-top')) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '/assets/css/page-controls.css?v=20260927';
  document.head.append(css);
  const button = document.createElement('button');
  button.id = 'back-to-top'; button.type = 'button'; button.hidden = true;
  button.setAttribute('aria-label', 'Вернуться к началу страницы');
  button.title = 'Наверх';
  button.innerHTML = '<span aria-hidden="true">↑</span><span class="back-to-top-label">Наверх</span>';
  document.body.append(button);
  let scheduled = false;
  function update() {
    scheduled = false;
    button.hidden = window.scrollY < 500 || !!document.fullscreenElement;
  }
  window.addEventListener('scroll', () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(update); }
  }, {passive:true});
  document.addEventListener('fullscreenchange', update);
  button.addEventListener('click', () => {
    // Return keyboard focus as well as the viewport; do not change the page URL.
    const target = document.querySelector('.skip-link, .brand, header a');
    target?.focus({preventScroll:true});
    window.scrollTo({top:0, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  });
  update();
})();

// Fallback for future pages using the shared menu. The counter guards duplicate execution.
if (!document.querySelector('script[src^="/assets/js/analytics.js"]')) {
  const analytics = document.createElement('script'); analytics.src = '/assets/js/analytics.js?v=20260926'; analytics.async = true; document.head.append(analytics);
}
// Shared enhancement for current and future match pages; no image downloads here.
if (document.querySelector('.lineups')) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/player-cards.css'; document.head.append(css);
  import('/assets/js/player-cards.js?v=20261010-no-hint').catch(() => {});
}

(async function () {
  const host = document.getElementById("menu-container");
  if (!host) return;
  try {
    if (!host.querySelector('header')) {
      const response = await fetch("/menu.html");
      if (!response.ok) return;
      host.innerHTML = await response.text();
    }
    // Older cached pages may still contain the previous header.
    host.querySelectorAll('.desktop-nav, .mobile-nav').forEach(nav => {
      const previous = nav.querySelector('a[href="/streams"]');
      if (!previous) return;
      nav.querySelector('a[href="/match-center/"]')?.remove();
      previous.href = '/match-center/';
      previous.textContent = 'Матч-центр';
    });
    // Static headers on existing pages can predate the library.
    host.querySelectorAll('.desktop-nav, .mobile-nav').forEach(nav => {
      if (nav.querySelector('a[href="/library/"]')) return;
      const link = document.createElement('a');
      link.href = '/library/';
      link.textContent = 'Библиотека регби';
      nav.append(link);
    });
    const toggle = document.getElementById("menuToggle");
    const nav = document.getElementById("mobileNav");
    // Keep the original compact-desktop burger and its tab order above 900px.
    const mobile = matchMedia('(max-width: 900px)');
    const header = host.querySelector('.site-header');
    // A compact link in both menus keeps the mobile player at its original height.
    if (header && nav) {
      const help = header.querySelector('.support-site-link') || document.createElement('a');
      help.href = '#project-support';
      help.className = 'nav-support';
      help.textContent = '♡ Поддержать проект';
      nav.append(help);
      const desktop = header.querySelector('.desktop-nav');
      if (desktop) {
        const short = help.cloneNode(true);
        short.textContent = '♡ Поддержать';
        short.setAttribute('aria-label', 'Поддержать проект');
        desktop.append(short);
      }
    }
    const match = nav?.querySelector('a[href="/match-center/"]');
    const library = nav?.querySelector('a[href="/library/"]');
    if (match && library && header) {
      const app = document.createElement('a');
      app.href = '/video/';
      app.className = 'mobile-app-link';
      app.textContent = 'Приложение';
      app.setAttribute('aria-label', 'Приложение «Видео регби»');
      const original = [...nav.children];
      const shortcut = match.cloneNode(true);
      shortcut.className = 'mobile-match-link';
      const style = document.createElement('style');
      style.textContent = `
        @media (max-width:900px) {
          #menu-container .site-header {
            display:grid; grid-template-columns: repeat(2,minmax(0,1fr));
            padding:0 10px 5px; column-gap:10px; align-items:center;
          }
          #menu-container .nav {grid-column:1/-1; height:54px; width:100%; gap:4px}
          #menu-container .menu-toggle {width:44px;height:44px;padding:0}
          #menu-container .mobile-app-link,
          #menu-container .mobile-match-link {
            display:flex; align-items:center; justify-content:center; box-sizing:border-box;
            min-height:44px; padding:0 6px; border-radius:999px; font-size:15px; font-weight:700;
          }
          #menu-container .mobile-app-link {
            background:#172821; color:#f4f8f4; border:1px solid #a8c69b;
          }
          #menu-container .mobile-match-link,
          #mobileNav a[href="/match-center/"] {
            background:var(--lime);color:var(--bg);border-radius:999px;font-weight:800;
          }
          #mobileNav.open {
            top:100%; gap:0; padding:8px 14px; overflow-y:auto;
            max-height:calc(100vh - 105px);max-height:calc(100dvh - 105px);
          }
          #mobileNav a {display:flex;align-items:center;min-height:44px;padding:6px 14px}
          #mobileNav a[href="/library/"] {
            color:var(--lime);font-weight:700;border-bottom:1px solid var(--line);margin-bottom:5px;
          }
        }`;
      document.head.append(style);
      function arrange() {
        if (mobile.matches) {
          header.append(shortcut,app);
          nav.prepend(match, library, nav.querySelector('.nav-support'));
        } else {
          app.remove();
          shortcut.remove();
          nav.append(...original);
        }
      }
      arrange();
      mobile.addEventListener('change',arrange);
    }
    toggle?.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "×" : "☰";
      toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && nav?.classList.contains('open')) {
        nav.classList.remove('open'); toggle.setAttribute('aria-expanded','false');
        toggle.setAttribute('aria-label','Открыть меню'); toggle.textContent='☰'; toggle.focus();
      }
    });
    const current = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "") || "/";
    host.querySelectorAll("a").forEach(link => {
      if (link.classList.contains('nav-support')) return;
      const target = new URL(link.href).pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "") || "/";
      if (target === current || (target !== "/" && current.startsWith(target))) link.setAttribute("aria-current", "page");
    });

    // Load the decoration only on pages with the shared header, during the holidays in Moscow.
    const now = Date.now();
    const winterEnd = Date.parse('2027-01-15T00:00:00+03:00');
    if (header && now >= Date.parse('2026-12-29T00:00:00+03:00') && now < winterEnd) {
      import('/assets/js/winter-header.js?v=20261229')
        .then(({ decorateHeader }) => decorateHeader(header, winterEnd))
        .catch(() => {});
    }
  } catch {}
})();

(async function loadProjectSupport() {
  if (!document.querySelector('link[href^="/assets/css/support.css"]')) {
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet'; stylesheet.href = '/assets/css/support.css?v=20261225';
  document.head.appendChild(stylesheet);
  }
  try {
    let slot = document.getElementById('project-support-slot');
    if (!slot) {
      slot = document.createElement('div'); slot.id = 'project-support-slot'; slot.className = 'shell support-shell';
      const footer = document.querySelector('footer');
      if (footer) footer.before(slot); else document.body.appendChild(slot);
    }
    if (!document.querySelector('link[href^="/assets/css/match-support.css"]')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = '/assets/css/match-support.css?v=20261225';
      document.head.append(css);
    }
    const legacy = slot.querySelector('.support-details');
    if (legacy) legacy.open = true;
    if (!slot.querySelector('#project-support') || legacy) {
      const response = await fetch('/support.html?v=20261225').catch(() => null);
      if (response?.ok) {
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const panel = doc.querySelector('#project-support.match-gift');
        if (panel?.querySelector('#copySupportCard')) slot.replaceChildren(panel);
      }
    }
    // Existing fixture pages contain their own permanent player and payment markup.
    const intro = slot.querySelector('.gift-intro');
    if (intro && !intro.querySelector('.gift-thanks')) {
      intro.innerHTML = `<h2 id="support-title">Поддержать Матч-центр и Библиотеку регби</h2>
            <p>Наша команда создала Матч-центр, собрала в Библиотеке архив матчей и написала программы для подготовки эфиров. Ваша поддержка помогает нам оплачивать сервисы для разработки, пополнять архив и делать сайт удобнее.</p>
            <p class="gift-thanks">Спасибо всем, кто помогает разово или каждый месяц. Просмотр остаётся бесплатным.</p>`;
    }
    if (!slot.querySelector('#copySupportCard')) {
      const fallback = document.createElement('a');
      fallback.href = '/#project-support'; fallback.textContent = 'Поддержать проект';
      slot.append(fallback);
      return;
    }
    const button = slot.querySelector('#copySupportCard');
    const status = slot.querySelector('#supportStatus');
    button.hidden = false;
    button.addEventListener('click', async () => {
      const card = slot.querySelector('#supportCard');
      try {
        await navigator.clipboard.writeText(card.textContent.replace(/\s/g, ''));
        status.textContent = 'Номер скопирован. Спасибо за поддержку!';
      } catch {
        const range = document.createRange(); range.selectNodeContents(card);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        status.textContent = 'Выделили номер — скопируйте его вручную.';
      }
    });
    function revealSupport(event) {
      if (!event.target.closest('a[href="#project-support"]')) return;
      event.preventDefault();
      const mobileNav = document.getElementById('mobileNav');
      if (mobileNav?.classList.contains('open')) document.getElementById('menuToggle')?.click();
      const details = slot.querySelector('.support-details');
      if (details) details.open = true;
      const panel = slot.querySelector('#project-support');
      panel.tabIndex = -1;
      panel.focus({preventScroll:true});
      panel.scrollIntoView({block:'start'});
    }
    document.addEventListener('click', revealSupport);
    if (location.hash === '#project-support') {
      const details = slot.querySelector('.support-details');
      if (details) details.open = true;
      slot.querySelector('#project-support').scrollIntoView({block:'start'});
    }
  } catch { /* Navigation and page content remain available. */ }
})();

// Only an explicit fixture choice should move the viewport.
(function matchCardScroll() {
  if (!document.querySelector('.match-stream, #fixtures')) return;
  const key = 'rugby:pending-fixture';
  const target = document.querySelector('.match-stream');
  function reveal() {
    const title = target.querySelector('h1');
    if (title) { title.tabIndex = -1; title.focus({preventScroll:true}); }
    const header = document.querySelector('.site-header');
    const fixed = header && ['sticky', 'fixed'].includes(getComputedStyle(header).position);
    const offset = fixed ? header.getBoundingClientRect().height : 0;
    window.scrollTo({
      top: window.scrollY + target.getBoundingClientRect().top - offset,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey) return;
    const card = event.target.closest('.match-day-grid a, #fixtures a, .watch-shortcut');
    if (!card || card.origin !== location.origin || card.target || card.hasAttribute('download')) return;
    if (target && (card.pathname === location.pathname || card.matches('[aria-current="page"]'))) {
      event.preventDefault();
      reveal();
      return;
    }
    try {
      sessionStorage.setItem(key, JSON.stringify({url:card.href, time:Date.now()}));
    } catch { /* Keep normal link navigation when storage is blocked. */ }
  });

  let request;
  try {
    request = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
  } catch { /* #watch remains usable when storage is disabled. */ }
  const jump = location.hash === '#watch' ||
    (request?.url === location.href && Date.now()-request.time < 60000);
  if (!target || !jump || ['reload','back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type)) return;

  // Let the clock collapse completed days and fonts settle without waiting for the video.
  const ready = () => document.fonts.ready.then(() => requestAnimationFrame(reveal));
  if (document.readyState === 'loading' || document.readyState === 'interactive') {
    document.addEventListener('DOMContentLoaded', ready, {once:true});
  } else ready();
})();
