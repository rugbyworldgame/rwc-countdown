"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    tiles = $("tiles"),
    app = $("app");
  const params = new URLSearchParams(location.search),
    phone = matchMedia("(max-width: 700px) and (orientation: portrait)");
  const soundIcon = (on) =>
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/>${on ? '<path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>' : '<path d="m16 9 5 6m0-6-5 6"/>'}</svg>`;
  const playIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 11 7-11 7z"/></svg>';
  const timeFmt = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
  });
  let data = null,
    fetching = false,
    failed = false,
    entries = [],
    shown = [],
    selected = null,
    started = false,
    sound = false,
    mutedByUser = false,
    requested = params.get("match"),
    demo = params.has("demo"),
    count = Math.max(1, Math.min(6, Number(params.get("demo")) || 6)),
    layout = phone.matches ? "focus" : "grid",
    eco = phone.matches,
    sdkState = "loading",
    sdkFailed = false,
    lastFetch = 0;
  const cards = new Map();
  let schedule = window.RugbyMatchSelection;
  function setText(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  function watchUrl(m) {
    // All published embeds include a numeric owner and video ID.
    const q = new URL(m.video).searchParams;
    const id = q.get("oid") + "_" + q.get("id");
    try {
      const url = new URL(m.raw.watchUrl);
      if (url.protocol === "https:" && ["vkvideo.ru","vk.ru","vk.com"].includes(url.hostname)
          && ["/video" + id, "/live" + id].includes(url.pathname)) return url.href;
    } catch {}
    return "https://vkvideo.ru/video" + id;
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
      end: schedule.endOf(m),
      raw: m,
      status: m.status,
      video: validVideo(m.video),
    };
  }
  function makeEntries(now = Date.now()) {
    if (!data) return [];
    const all = data.matches
      .map(normal)
      .filter((m) => m.id && m.video && Number.isFinite(m.start));
    if (demo)
      return all
        .filter(
          (m) =>
            m.status === "finished" ||
            (!["cancelled", "postponed"].includes(m.status) && m.end <= now),
        )
        .sort((a, b) => b.start - a.start)
        .slice(0, count);
    const feature = new Set(data.featured);
    return all
      .filter((m) => {
        if (feature.has(m.id) && schedule.inWindow(m.raw, now)) return true;
        // An estimate affects new viewers, not already open video frames.
        // Leave an overrun when the viewer switches away or closes the tile.
        const card = cards.get(m.id);
        if (started && (m.id === selected || (card?.frame && !card.released)) && now >= m.end &&
            !Number.isFinite(Date.parse(m.raw.end)) &&
            !["cancelled", "postponed", "finished"].includes(m.status)) {
          m.extended = true;
          return true;
        }
        return false;
      })
      .sort(
        (a, b) =>
          (b.status === "live") - (a.status === "live") ||
          a.start - b.start ||
          a.id.localeCompare(b.id),
      );
  }
  function playerUrl(m, muted) {
    const u = new URL(m.video);
    u.searchParams.set("js_api", "1");
    u.searchParams.set("autoplay", "1");
    u.searchParams.set("muted", muted ? "1" : "0");
    return u.href;
  }
  function say(message) {
    $("notice").hidden = false;
    setText($("notice"), message);
  }
  function removeFrame(c) {
    clearTimeout(c.timer);
    clearTimeout(c.startTimer);
    c.playing = c.paused = false;
    c.pending = false;
    c.timer = 0;
    c.ready = false;
    c.player = null;
    c.frame?.remove();
    c.frame = null;
    c.veil.hidden = true;
  }
  function call(c, method, ...args) {
    try {
      return c.player?.[method]?.(...args);
    } catch {
      return undefined;
    }
  }
  function mute(c) {
    const volume = call(c, "getVolume");
    if (typeof volume === "number" && volume > 0 && volume <= 1)
      c.lastVolume = volume;
    call(c, "mute");
    call(c, "setVolume", 0);
  }
  function safeMuted(c) {
    return (
      c.ready && (call(c, "isMuted") === true || call(c, "getVolume") === 0)
    );
  }
  function isActive(c) {
    return c.m.id === selected;
  }
  function muteOthers() {
    for (const c of cards.values()) {
      if (!isActive(c) && c.frame) {
        mute(c);
        if (!safeMuted(c) && c.frame.dataset.muted !== "1") removeFrame(c);
      }
    }
  }
  function switchSound(c) {
    if (!c || !c.frame) return;
    if (!sound) {
      mute(c);
      if (!safeMuted(c) && c.frame.dataset.muted !== "1") {
        removeFrame(c);
        mount(c, true);
      }
      return;
    }
    muteOthers();
    if (c.ready) {
      c.frame.dataset.muted = "0";
      call(c, "setVolume", c.lastVolume ?? 0.7);
      call(c, "unmute");
      call(c, "play");
    } else if (c.frame.dataset.muted === "1") {
      removeFrame(c);
      mount(c, false);
    }
  }
  function sdkFallback() {
    if (sdkFailed) return;
    sdkFailed = true;
    eco = true;
    $("eco").disabled = true;
    for (const c of cards.values()) if (!isActive(c)) removeFrame(c);
    say(
      "Управление несколькими плеерами VK недоступно. Можно открыть один матч.",
    );
    syncPlayers();
    updateControls();
  }
  function initPlayer(c, frame) {
    if (c.frame !== frame || c.player || !window.VK?.VideoPlayer) return;
    try {
      c.player = VK.VideoPlayer(frame);
      const ready = () => {
        if (c.frame !== frame) return;
        clearTimeout(c.timer);
        c.ready = true;
        if (!isActive(c) || !sound) {
          mute(c);
          if (!isActive(c)) {
            setTimeout(() => {
              if (c.frame !== frame || isActive(c)) return;
              if (!safeMuted(c)) sdkFallback();
            }, 600);
          }
        } else {
          muteOthers();
          call(c, "setVolume", c.lastVolume ?? 0.7);
          call(c, "unmute");
        }
        call(c, "play");
      };
      c.player.on("inited", ready);
      const enforce = () => {
        if (c.frame !== frame) return;
        if (!isActive(c) || !sound) {
          if (!safeMuted(c)) mute(c);
        }
      };
      for (const event of ["started", "resumed"]) {
        c.player.on(event, () => {
          if (c.frame !== frame) return;
          c.pending = false;
          c.paused = false;
          c.playing = true;
          enforce();
          updateTools();
        });
      }
      c.player.on("volumechange", enforce);
      c.player.on("paused", () => {
        if (c.frame !== frame) return;
        c.paused = true;
        c.playing = c.pending = false;
        updateTools();
      });
      c.player.on("error", () => {
        if (c.frame !== frame) return;
        removeFrame(c);
        c.error = true;
        paintCard(c);
        updateTools();
      });
      c.timer = setTimeout(() => {
        if (c.frame !== frame || c.ready) return;
        if (!isActive(c)) sdkFallback();
        else if (!eco) sdkFallback();
      }, 9000);
    } catch {
      if (!isActive(c) || !eco) sdkFallback();
    }
  }
  function mount(c, muted) {
    if (c.frame || !started || c.error) return;
    if (!isActive(c) && (eco || sdkState !== "ready" || sdkFailed)) return;
    const f = document.createElement("iframe");
    f.title = c.m.title;
    f.src = playerUrl(c.m, muted);
    f.dataset.muted = muted ? "1" : "0";
    f.allow =
      "autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    c.frame = f;
    c.pending = true;
    c.startTimer = setTimeout(() => {
      if (c.frame !== f) return;
      c.pending = false;
      updateTools();
    }, 10000);
    c.video.insertBefore(f, c.veil);
    if (sdkState === "ready") initPlayer(c, f);
  }
  function paintCard(c) {
    const active = isActive(c);
    c.el.classList.toggle("active", active);
    c.el.setAttribute("aria-label", c.m.title + (active ? " — выбран" : " "));
    c.choose.setAttribute("aria-pressed", String(active));
    const soundState = String(active && sound);
    if (c.soundBtn.getAttribute("aria-pressed") !== soundState)
      c.soundBtn.innerHTML = soundIcon(active && sound);
    c.soundBtn.classList.toggle("on", active && sound);
    c.soundBtn.setAttribute(
      "aria-label",
      active && sound
        ? "Выключить звук: " + c.m.title
        : "Выбрать звук: " + c.m.title,
    );
    c.soundBtn.title = active && sound ? "Выключить звук" : "Выбрать звук";
    c.soundBtn.setAttribute("aria-pressed", String(active && sound));
    c.frame?.setAttribute("tabindex", active ? "0" : "-1");
    if (c.frame) c.frame.style.pointerEvents = active ? "auto" : "none";
    c.veil.hidden = !c.frame || active;
    c.placeholder.hidden = !!c.frame;
    if (!c.frame) {
      const {line, b} = c;
      setText(line, c.error
        ? "Не удалось открыть плеер"
        : active && !started
          ? "Начать просмотр"
          : !active && eco
            ? "Выбрать матч"
            : "Открыть трансляцию");
      setText(b, c.error
        ? "Повторить"
        : active && !started
          ? "Смотреть"
          : !active && eco
            ? "Выбрать"
            : "Открыть");
    }
  }
  function syncPlayers() {
    for (const c of cards.values()) {
      const active = isActive(c);
      if (!started || (!active && (eco || sdkFailed))) {
        removeFrame(c);
      } else if (!c.frame) {
        mount(c, !active || !sound);
      } else if (!active) {
        mute(c);
      }
      paintCard(c);
    }
  }
  function choose(id, wantSound = !mutedByUser) {
    if (!cards.has(id)) return;
    const old = cards.get(selected);
    if (old && id !== selected) {
      if (old.m.extended) old.released = true;
      mute(old);
      // A verified muted frame can stay loaded. Unknown audio state is unsafe.
      if (!safeMuted(old)) removeFrame(old);
    }
    selected = id;
    started = true;
    sound = wantSound;
    mutedByUser = !sound;
    const next = cards.get(id);
    next.released = false;
    next.error = false;
    muteOthers();
    syncPlayers();
    switchSound(next);
    for (const c of cards.values()) paintCard(c);
    updateControls();
  }
  function fit() {
    if (innerWidth < 901) return;
    const n = shown.length;
    if (!n) return;
    const top = $("tiles").getBoundingClientRect().top + window.scrollY,
      free = Math.max(270, innerHeight - top - 44),
      cols = n === 1 ? 1 : n === 2 || n === 4 ? 2 : 3,
      rows = n >= 4 ? 2 : 1;
    const tile = Math.max(
      220,
      (((free - (rows - 1) * 12) / rows - 67) * 16) / 9,
    );
    tiles.style.setProperty(
      "--fit-width",
      Math.floor(cols * tile + (cols - 1) * 12) + "px",
    );
    const rail =
      n > 1
        ? (Math.min(
            320,
            Math.max(
              140,
              ($("tiles").parentElement.clientWidth - (n - 2) * 12) / (n - 1),
            ),
          ) *
            9) /
            16 +
          72
        : 0;
    tiles.style.setProperty(
      "--focus-width",
      Math.floor(
        Math.max(340, ((free - rail - 67 - (n > 1 ? 12 : 0)) * 16) / 9),
      ) + "px",
    );
  }
  function matchPath(id) {
    return "/match-center/" + encodeURIComponent(id) + "/#watch";
  }
  function updateTools() {
    const c = cards.get(selected);
    $("ordinary").href = c ? matchPath(c.m.id) : "/match-center/";
    document.querySelector(".sitebar .back").href = $("ordinary").getAttribute("href");
    $("playerTools").hidden = !c;
    $("notice").hidden = !sdkFailed && (started || !c);
    if (!c) return;
    $("openMatch").href = matchPath(c.m.id);
    $("openVk").href = watchUrl(c.m);
    $("retryPlayer").hidden = !started;
    for (const name of ["openMatch", "openVk", "retryPlayer"]) {
      const el = $(name);
      el.setAttribute("aria-label", el.textContent + " · " + c.m.title);
    }
    const message = !started ? "" : c.error ? "Ошибка плеера" :
      c.playing ? "Воспроизведение началось" : c.paused ? "Пауза" :
      sdkFailed || !c.pending ? "Статус видео неизвестен" : "Запуск…";
    const timing = c.m.extended ? "Расчётное время истекло. Окно оставлено открытым." : "";
    setText($("playback"), [c.m.title, message, timing].filter(Boolean).join(" · "));
    requestAnimationFrame(fit);
  }
  $("retryPlayer").onclick = () => {
    const c = cards.get(selected);
    if (!c) return;
    removeFrame(c);
    choose(c.m.id);
  };
  function updateControls() {
    updateTools();
    // A deep link follows explicit choices. Reload must not undo Hide.
    if (!demo && data && params.has("match") && params.get("match") !== selected) {
      if (selected) params.set("match", selected);
      else params.delete("match");
      const url = new URL(location.href);
      url.search = params.toString();
      history.replaceState(history.state, "", url);
    }
    tiles.dataset.layout = layout;
    $("gridMode").setAttribute("aria-pressed", String(layout === "grid"));
    $("focusMode").setAttribute("aria-pressed", String(layout === "focus"));
    $("eco").textContent = "Эко: " + (eco ? "вкл." : "выкл.");
    $("eco").setAttribute("aria-pressed", String(eco));
    if ($("audio").dataset.sound !== String(sound)) {
      $("audio").dataset.sound = String(sound);
      $("audio").innerHTML =
        soundIcon(sound) +
        '<span class="audio-long">Звук: ' +
        (sound ? "разрешён" : "выкл.") +
        '</span><span class="audio-short">Звук</span>';
    }
    $("audio").setAttribute(
      "aria-label",
      "Звук: " + (sound ? "разрешён" : "выключен"),
    );
    $("audio").setAttribute("aria-pressed", String(sound));
    $("audio").disabled = !shown.length;
    requestAnimationFrame(fit);
  }
  function card(m) {
    const el = document.createElement("article");
    el.className = "tile";
    const head = document.createElement("div");
    head.className = "tile-head";
    const chooseBtn = document.createElement("button");
    chooseBtn.type = "button";
    chooseBtn.className = "tile-info";
    chooseBtn.onclick = () => choose(m.id);
    const title = document.createElement("span");
    title.className = "title";
    const meta = document.createElement("span");
    meta.className = "meta";
    const state = document.createElement("span");
    state.className = "state";
    const comp = document.createElement("span");
    comp.className = "comp";
    meta.append(state, comp);
    chooseBtn.append(title, meta);
    const soundBtn = document.createElement("button");
    soundBtn.type = "button";
    soundBtn.className = "tile-action";
    soundBtn.onclick = () => {
      if (isActive(c) && sound) {
        mutedByUser = true;
        sound = false;
        switchSound(c);
        paintCard(c);
        updateControls();
      } else choose(m.id, true);
    };
    const hide = document.createElement("button");
    hide.className = "tile-action hide-match";
    hide.type = "button";
    hide.title = "Скрыть матч";
    hide.setAttribute("aria-label", "Скрыть матч " + m.title);
    hide.textContent = "×";
    hide.onclick = () => {
      hiddenIds.add(m.id);
      saveHidden();
      reconcile();
    };
    head.append(chooseBtn, soundBtn, hide);
    const video = document.createElement("div");
    video.className = "video";
    const placeholder = document.createElement("div");
    placeholder.className = "placeholder";
    const icon = document.createElement("span");
    icon.innerHTML = playIcon;
    const line = document.createElement("strong");
    const b = document.createElement("button");
    b.type = "button";
    b.onclick = () => {
      const focused = document.activeElement === b;
      choose(m.id);
      if (focused && b.closest("[hidden]")) chooseBtn.focus({preventScroll:true});
    };
    placeholder.append(icon, line, b);
    const veil = document.createElement("button");
    veil.className = "veil";
    veil.type = "button";
    veil.innerHTML = "<span>Выбрать матч</span>";
    veil.setAttribute("aria-label", "Выбрать " + m.title);
    veil.onclick = () => {
      const focused = document.activeElement === veil;
      choose(m.id);
      if (focused && veil.hidden) chooseBtn.focus({preventScroll:true});
    };
    veil.hidden = true;
    video.append(placeholder, veil);
    el.append(head, video);
    const c = {
      m,
      el,
      choose: chooseBtn,
      title,
      state,
      comp,
      soundBtn,
      video,
      placeholder,
      line, b,
      veil,
      frame: null,
      ready: false,
      error: false,
    };
    tiles.append(el);
    return c;
  }
  function updateCard(c, m) {
    if (c.m.video !== m.video) {
      removeFrame(c);
      c.error = false;
    }
    c.m = m;
    setText(c.title, m.title);
    c.title.title = m.title;
    c.state.className =
      "state" + (!demo ? (m.status === "live" ? " live" : " estimated") : "");
    setText(c.state, demo ? "ЗАПИСЬ" : m.extended ? "Окно продлено" : schedule.label(m.raw, Date.now()));
    setText(c.comp, m.competition || timeFmt.format(m.start) + " МСК");
  }
  const hiddenIds = new Set();
  const storageKey = () => "rugby-hidden-v1-" + (demo ? "demo" : "live");
  function readHidden() {
    hiddenIds.clear();
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey()));
      if (Array.isArray(ids)) ids.forEach(id => hiddenIds.add(id));
    } catch {}
  }
  function saveHidden() {
    try { localStorage.setItem(storageKey(), JSON.stringify([...hiddenIds].slice(-200))); }
    catch { say("Скрытые матчи сохранятся только до обновления страницы."); }
  }
  readHidden();
  const toggle = $("hiddenToggle"), panel = $("hiddenPanel");
  function openPanel(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded",String(open));
    requestAnimationFrame(fit);
  }
  toggle.onclick = () => openPanel(panel.hidden);
  $("restoreAll").onclick = () => {
    hiddenIds.clear();
    windowLimit = 0;
    saveHidden();
    reconcile();
  };
  function renderHidden(list) {
    toggle.hidden = !list.length;
    toggle.textContent = "Скрытые матчи (" + list.length + ")";
    if (!list.length) openPanel(false);
    const host = $("hiddenList");
    const key = JSON.stringify(list.map(m=>[m.id,m.title]));
    if (host.dataset.key === key) return;
    host.dataset.key = key;
    host.replaceChildren();
    for (const m of list) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Вернуть · " + m.title;
      button.onclick = () => {
        hiddenIds.delete(m.id);
        saveHidden();
        if (windowLimit && shown.length >= windowLimit && windowLimit < 6) windowLimit++;
        if (shown.length >= 6) shown = shown.filter(id=>id!==shown.filter(x=>x!==selected).at(-1));
        shown.push(m.id);
        reconcile();
      };
      host.append(button);
    }
  }
  let windowLimit = 0;
  const picker = $("windowCount");
  picker.onchange = () => {
    windowLimit = Number(picker.value);
    reconcile();
  };
  function reconcile() {
    if (!data) return;
    const allMatches = makeEntries();
    if (requested && !demo) {
      const target = allMatches.find(m => m.id === requested);
      if (target) {
        if (hiddenIds.delete(target.id)) saveHidden();
        selected = target.id;
      } else {
        const original = data.matches.find(m => String(m.id) === requested);
        const info = document.createElement("p");
        info.className = "notice";
        info.textContent = "Выбранного матча сейчас нет в мультипросмотре. ";
        if (original) {
          const link = document.createElement("a");
          link.href = matchPath(requested);
          link.textContent = "Открыть страницу матча";
          info.append(link);
        }
        $("notice").before(info);
      }
      requested = null;
    }
    const hidden = allMatches.filter(m => hiddenIds.has(m.id));
    entries = allMatches.filter(m => !hiddenIds.has(m.id));
    renderHidden(hidden);
    const ids = new Set(entries.map((m) => m.id));
    const available = Math.min(6, entries.length);
    $("windowLabel").hidden = demo || available < 2;
    if (windowLimit > available || demo) windowLimit = 0;
    while (picker.options.length > available + 1) picker.remove(picker.options.length - 1);
    while (picker.options.length <= available) picker.add(new Option(String(picker.options.length)));
    picker.value = String(windowLimit);
    const limit = windowLimit || available;
    shown = shown.filter((id) => ids.has(id)).slice(0, limit);
    if (limit && ids.has(selected) && !shown.includes(selected)) {
      if (shown.length === limit) shown.pop();
      shown.push(selected);
    }
    for (const m of entries) {
      if (shown.length >= limit) break;
      if (!shown.includes(m.id)) shown.push(m.id);
    }
    const selectionChanged = !shown.includes(selected);
    if (selectionChanged) {
      const old = cards.get(selected);
      if (old) removeFrame(old);
      selected = shown[0] || null;
      if (!selected) {
        started = false;
        sound = false;
      }
    }
    for (const [id, c] of cards) {
      if (!shown.includes(id)) {
        removeFrame(c);
        c.el.remove();
        cards.delete(id);
      }
    }
    for (const id of shown) {
      const m = entries.find((x) => x.id === id);
      let c = cards.get(id);
      if (!c) {
        c = card(m);
        cards.set(id, c);
      }
      updateCard(c, m);
    }
    tiles.dataset.count = String(shown.length);
    tiles.style.setProperty("--minicols", Math.max(1, shown.length - 1));
    $("empty").hidden = !!shown.length;
    $("emptyTitle").textContent = demo
      ? "Нет подходящих записей"
      : "Сейчас нет трансляций";
    $("emptyText").textContent = demo
      ? "Попробуйте позже."
      : "Новые матчи появятся здесь автоматически.";
    if (!shown.length && hidden.length) {
      $("emptyTitle").textContent = "Все матчи скрыты";
      $("emptyText").textContent = "Откройте «Скрытые матчи», чтобы вернуть трансляции.";
    }
    let summary = demo
      ? `${shown.length} записей для теста`
      : `${entries.length} ${entries.length === 1 ? "трансляция" : entries.length >= 2 && entries.length <= 4 ? "трансляции" : "трансляций"} по расписанию`;
    if (!demo && entries.some((m) => m.status === "live"))
      summary = `${entries.length} доступно · ${entries.filter((m) => m.status === "live").length} в эфире`;
    if (hidden.length || entries.some(m => m.extended)) summary = "На экране " + shown.length + " из " + allMatches.length;
    else if (entries.length > shown.length) summary += " · на экране " + shown.length;
    if (failed) summary += " · данные могут быть устаревшими";
    if ($("status").textContent !== summary) {
      const strong = document.createElement("strong");
      strong.textContent = summary;
      $("status").replaceChildren(strong);
    }
    $("demoBar").hidden = !demo;
    $("demoOpen").hidden = true;
    $("demoCount").value = String(count);
    const others = entries.filter((x) => !shown.includes(x.id));
    $("over").hidden = !others.length;
    const key = JSON.stringify(others.map(m => [m.id, m.title]));
    const other = $("other");
    if (other.dataset.key !== key) {
      other.dataset.key = key;
      other.replaceChildren(new Option("Заменить выбранный матч", ""),
        ...others.map(m => new Option(m.title, m.id)));
    }
    syncPlayers();
    if (selectionChanged && started && sound) {
      switchSound(cards.get(selected));
      paintCard(cards.get(selected));
    }
    updateControls();
  }
  async function refresh() {
    if (fetching || document.hidden) return;
    fetching = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      if (!schedule?.inWindow) {
        await import("/assets/js/match-selection.js?v=20261227-audit&retry=" + Date.now());
        schedule = window.RugbyMatchSelection;
        if (!schedule?.inWindow) throw Error("schedule module");
      }
      const res = await fetch("/data/matches.json", {
        cache: "no-cache",
        signal: controller.signal,
      });
      if (!res.ok) throw Error(res.status);
      const next = await res.json();
      if (!schedule.validSchedule(next))
        throw Error("format");
      data = next;
      failed = false;
      lastFetch = Date.now();
      $("updated").textContent =
        "Расписание обновлено · " + timeFmt.format(lastFetch) + " МСК";
      reconcile();
    } catch (e) {
      failed = true;
      if (data) {
        $("updated").textContent =
          "Не удалось обновить расписание · " +
          timeFmt.format(lastFetch) +
          " МСК";
        reconcile();
      } else {
        $("status").textContent = "Расписание временно недоступно";
        $("empty").hidden = false;
        $("emptyTitle").textContent = "Не удалось загрузить расписание";
        $("emptyText").textContent = "Повторим автоматически через 30 секунд.";
      }
    } finally {
      clearTimeout(timeout);
      fetching = false;
    }
  }
  function setDemo(on) {
    if (demo === on) {
      if (!data) refresh();
      return;
    }
    for (const c of cards.values()) removeFrame(c);
    demo = on;
    readHidden();
    shown = [];
    selected = null;
    started = false;
    sound = false;
    reconcile();
    if (!data) refresh();
  }
  $("gridMode").onclick = () => {
    layout = "grid";
    updateControls();
  };
  $("focusMode").onclick = () => {
    layout = "focus";
    updateControls();
  };
  $("eco").onclick = () => {
    eco = !eco;
    if (eco) for (const c of cards.values()) if (!isActive(c)) removeFrame(c);
    syncPlayers();
    updateControls();
  };
  $("audio").onclick = () => {
    if (!selected) return;
    if (sound) {
      mutedByUser = true;
      sound = false;
      switchSound(cards.get(selected));
      for (const c of cards.values()) paintCard(c);
      updateControls();
    } else choose(selected, true);
  };
  $("demoOpen").onclick = $("emptyDemo").onclick = () => setDemo(true);
  $("demoClose").onclick = () => setDemo(false);
  $("demoCount").onchange = (e) => {
    count = Number(e.target.value);
    reconcile();
  };
  $("other").onchange = (e) => {
    const id = e.target.value;
    if (!id) return;
    const index = shown.indexOf(selected);
    if (cards.has(selected)) removeFrame(cards.get(selected));
    shown[index < 0 ? shown.length - 1 : index] = id;
    selected = id;
    reconcile();
    choose(id);
  };
  $("maximize").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (app.requestFullscreen) await app.requestFullscreen();
      else
        say(
          "Полноэкранный режим страницы не поддерживается браузером. Используйте полноэкранный режим плеера.",
        );
    } catch {
      say("Не удалось открыть полноэкранный режим.");
    }
  };
  document.addEventListener("fullscreenchange", () => {
    $("maximize").innerHTML = document.fullscreenElement
      ? "⛶ <span>Выйти из полноэкранного</span>"
      : "⛶ <span>На весь экран</span>";
    $("maximize").setAttribute(
      "aria-label",
      document.fullscreenElement
        ? "Выйти из полноэкранного режима"
        : "На весь экран",
    );
    requestAnimationFrame(fit);
  });
  window.addEventListener("resize", () => requestAnimationFrame(fit));
  // Portrait defaults apply on first load only. CSS handles further rotation.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      refresh();
      reconcile();
    }
  });
  window.addEventListener("online", refresh);
  window.addEventListener("pagehide", () => {
    for (const c of cards.values()) removeFrame(c);
    started = false;
    sound = false;
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      reconcile();
      refresh();
    }
  });
  const sdk = document.createElement("script");
  sdk.async = true;
  sdk.src = "https://vk.ru/js/api/videoplayer.js";
  sdk.onload = () => {
    if (!window.VK?.VideoPlayer) {
      sdkState = "failed";
      sdkFallback();
      return;
    }
    sdkState = "ready";
    for (const c of cards.values()) if (c.frame) initPlayer(c, c.frame);
    syncPlayers();
  };
  sdk.onerror = () => {
    sdkState = "failed";
    sdkFallback();
  };
  document.head.append(sdk);
  setTimeout(() => {
    if (sdkState === "loading") {
      sdkState = "failed";
      sdkFallback();
    }
  }, 12000);
  updateControls();
  refresh();
  setInterval(refresh, 30000);
  setInterval(() => {
    if (data && !document.hidden) reconcile();
  }, 15000);
})();

// Keep navigation and the primary player pinned while the previews scroll.
(() => {
  const rail = document.getElementById('tiles');
  const nav = document.createElement('nav');
  nav.className = 'rail-nav';
  nav.hidden = true;
  nav.setAttribute('aria-label','Листать другие матчи');
  nav.innerHTML = '<button aria-label="Предыдущий матч">❮</button><div><span aria-live="polite"></span><small>Проведите пальцем или нажмите стрелку</small></div><button aria-label="Следующий матч">❯</button>';
  rail.append(nav);
  const [prev,next] = nav.querySelectorAll('button');
  const label = nav.querySelector('span'), hint = nav.querySelector('small');
  const mobile = matchMedia('(max-width:700px) and (orientation:portrait)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let seen = false, demo = false, animation;
  try { seen = !!localStorage.getItem('rugby-rail-seen'); } catch {}
  function used(){
    cancelAnimationFrame(animation);
    if(seen) return;
    seen = true;
    hint.hidden = true;
    try { localStorage.setItem('rugby-rail-seen','1'); } catch {}
  }
  function update(){
    const items = [...rail.querySelectorAll('.tile:not(.active)')];
    const max = rail.scrollWidth - rail.clientWidth;
    nav.hidden = !mobile.matches || rail.dataset.layout !== 'focus' || max < 2 || items.length < 2;
    if(nav.hidden) return;
    const rect = rail.getBoundingClientRect();
    const visible = items.map((item,i)=>{
      const r = item.getBoundingClientRect();
      return Math.min(rect.right,r.right)-Math.max(rect.left,r.left) >= r.width/2 ? i+1 : 0;
    }).filter(Boolean);
    const range = visible.length > 1 ? visible[0]+'–'+visible.at(-1) : visible[0];
    const text = 'Другие матчи · '+range+' из '+items.length;
    if(label.textContent !== text) label.textContent = text;
    hint.hidden = seen;
    prev.disabled = rail.scrollLeft <= 1;
    next.disabled = rail.scrollLeft >= max-1;
    if(!demo && !seen && !reduced.matches && rail.scrollLeft===0){
      demo = true;
      const start = performance.now();
      function tick(now){
        if(seen || nav.hidden || reduced.matches) return;
        const t = Math.min(1,(now-start)/1050);
        rail.scrollLeft = Math.min(34,max)*Math.sin(Math.PI*t)**2;
        if(t<1) animation=requestAnimationFrame(tick);
      }
      animation=requestAnimationFrame(tick);
    }
  }
  function move(direction){
    used();
    const step = rail.querySelector('.tile:not(.active)').offsetWidth + parseFloat(getComputedStyle(rail).columnGap);
    rail.scrollBy({left:direction*step,behavior:reduced.matches?'instant':'smooth'});
  }
  prev.onclick=()=>move(-1);
  next.onclick=()=>move(1);
  rail.addEventListener('pointerdown',()=>cancelAnimationFrame(animation),{passive:true});
  rail.addEventListener('scroll',update,{passive:true});
  rail.addEventListener('touchmove',e=>{if(!nav.hidden && e.target.closest('.tile:not(.active)')) used()},{passive:true});
  new ResizeObserver(update).observe(rail);
  new MutationObserver(update).observe(rail,{attributes:true,childList:true});
  mobile.addEventListener('change',update);
  update();
})();
