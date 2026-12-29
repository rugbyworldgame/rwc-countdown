// The snow cap is part of the mark. Only the gap beside the mobile brand can move.
const styles = `
  #menu-container .brand-mark { position:relative }
  #menu-container .winter-cap {
    position:absolute; width:32px; left:-.3px; top:-5px;
    pointer-events:none; filter:drop-shadow(0 1px 1.5px #07100d80);
  }
  #menu-container .winter-snow { display:none }
  @media screen and (min-width:331px) and (max-width:900px) and (prefers-reduced-motion:no-preference) {
    #menu-container .winter-snow {
      display:block; position:relative; flex:1; min-width:0; align-self:stretch;
      overflow:hidden; pointer-events:none; user-select:none; margin-inline:4px;
      -webkit-mask-image:linear-gradient(transparent,#000 17%,#000 73%,transparent);
      mask-image:linear-gradient(transparent,#000 17%,#000 73%,transparent);
    }
    .winter-snow i {
      position:absolute; display:block; border-radius:50%; background:#eefaff;
      opacity:var(--alpha); animation:rugby-winter-fall 5s linear both;
    }
    .winter-snow .crystal { background:none; color:#d9eef5 }
    .winter-snow svg { width:100%; height:100%; display:block }
    @keyframes rugby-winter-fall {
      0% { transform:translate(0,0) rotate(0deg) }
      35% { transform:translate(var(--drift),calc(var(--fall) * .35)) rotate(12deg) }
      70% { opacity:var(--alpha); transform:translate(calc(var(--drift) * .45),calc(var(--fall) * .7)) rotate(24deg) }
      100% { opacity:0; transform:translate(calc(var(--drift) * -.7),var(--fall)) rotate(34deg) }
    }
  }`;

const cap = `<svg class="winter-cap" aria-hidden="true" focusable="false" viewBox="0 0 34 16">
  <path fill="#adcbd5" d="M1 13C2 8 7 3 12 3C14 2 17 2 19 2C26 1 32 7 32 11C32 13 30 14 29 11C28 8 25 10 22 8C19 7 18 9 16 8C12 7 11 11 9 10C5 10 6 15 3 15C2 15 1 14 1 13Z"/>
  <path fill="#effaff" d="M1 12C2 7 6 3 11 3C14 1 16 2 19 1C24 0 30 5 31.7 9C33 12 30 13 29 10C27 7 25 9 22 7C19 5 18 8 16 7C12 6 11 10 9 9C5 9 6 14 3 14C2 14 1 13 1 12Z"/>
</svg>`;

function startSnow(brand) {
  // If storage is unavailable, keep the static cap instead of replaying on every page.
  const key = 'rugby2027:winter-2026:seen';
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch { return; }

  const snow = document.createElement('span');
  snow.className = 'winter-snow';
  snow.setAttribute('aria-hidden', 'true');
  const crystal = `<svg viewBox="-12 -12 24 24" fill="none" stroke="currentColor"
      stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
    ${Array.from({length:6}, (_, i) =>
      `<path transform="rotate(${i * 60})" d="M0 0V-11M-3 -8L0 -5L3 -8"/>`).join('')}
  </svg>`;
  // Left (%), top (px), diameter, opacity, vertical travel, side drift.
  const flakes = [
    [5,15,2,.52,28,5], [14,30,1.7,.45,32,8], [21,-7,3,.52,39,7], [27,8,12,.73,32,5],
    [36,33,2.4,.4,40,8], [44,23,1.8,.52,30,-5], [50,-2,2,.52,33,7], [57,38,2.8,.64,28,6],
    [66,20,8,.64,26,-6], [72,4,2.6,.68,39,-5], [80,31,1.8,.7,38,5], [84,-10,11,.62,34,6],
    [93,13,2.2,.53,30,-6], [10,-12,7,.6,36,6], [43,-13,2.8,.64,30,6], [60,-11,2,.68,38,-3]
  ];
  for (const [left, top, size, alpha, fall, drift] of flakes) {
    const flake = document.createElement('i');
    flake.style.cssText = `left:${left}%;top:${top}px;width:${size}px;height:${size}px;
      --alpha:${alpha};--fall:${fall}px;--drift:${drift}px`;
    if (size >= 7) {
      flake.className = 'crystal';
      flake.innerHTML = crystal;
    }
    snow.append(flake);
  }
  brand.after(snow);
  setTimeout(() => snow.remove(), 5100);
  return snow;
}

export function decorateHeader(header, end) {
  const brand = header.querySelector('.nav > .brand');
  const mark = brand?.querySelector('.brand-mark');
  if (!mark || mark.querySelector('.winter-cap') || Date.now() >= end) return;

  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  mark.insertAdjacentHTML('beforeend', cap);

  let timer, snow;
  function sync() {
    clearTimeout(timer);
    const remaining = end - Date.now();
    if (remaining <= 0) {
      snow?.remove();
      mark.querySelector('.winter-cap')?.remove();
      style.remove();
      window.removeEventListener('pageshow', sync);
      document.removeEventListener('visibilitychange', sync);
      return;
    }
    // This season lasts less than the maximum browser timer interval (24.8 days).
    timer = setTimeout(sync, remaining);
    if (document.hidden) {
      snow?.remove();
    } else if (!snow && matchMedia('(min-width:331px) and (max-width:900px) and (prefers-reduced-motion:no-preference)').matches) {
      snow = startSnow(brand);
    }
  }
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
}
