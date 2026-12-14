// Выбор относится только к каталогу, в том числе на общем домене GitHub Pages.
const catalogConsent = (() => {
  const key = 'grant2k.consent.v1';
  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      if (typeof v?.functional === 'boolean' && typeof v.analytics === 'boolean'
          && Number.isFinite(v.until) && v.until > Date.now()) return v;
    } catch { /* Хранилище недоступно. Запрашиваем выбор в этой вкладке. */ }
    return null;
  }
  let current = read();
  const banner = document.querySelector('#cookie-banner');
  const dialog = document.querySelector('#cookie-prefs');
  const functions = dialog.querySelector('#cookie-functions');
  const analytics = dialog.querySelector('#cookie-analytics');
  const formHost = document.querySelector('#crm-preview');
  let expiry, resume;
  function settings(needFunctions = false, callback) {
    functions.checked = needFunctions || (current?.functional ?? true);
    analytics.checked = current?.analytics ?? true;
    resume = callback;
    dialog.showModal();
  }
  function mapNotice(host) {
    const node = document.querySelector('#cookie-map').content.firstElementChild.cloneNode(true);
    node.querySelector('[data-map-settings]').onclick = () => settings(true);
    host.append(node);
  }
  function clearAnalytics() {
    // Только доступные сайту идентификаторы. Сторонние домены управляют своими cookies.
    try {
      for (const k of Object.keys(localStorage)) {
        if (/^(_ym_|_ym115080122|b24_crm_guest_|grant2k\.test\.buyView$)/.test(k)) localStorage.removeItem(k);
      }
      for (const k of Object.keys(sessionStorage)) {
        if (/^b24-analytics-counter-(7|9)-/.test(k)) sessionStorage.removeItem(k);
      }
      for (const pair of document.cookie.split(';')) {
        const name = pair.split('=')[0].trim();
        if (!/^(_ym_[a-z0-9_]+|mdd)$/i.test(name)) continue;
        for (const domain of ['', '; Domain=' + location.hostname]) {
          document.cookie = name + '=; Max-Age=0; Path=/' + domain;
        }
      }
    } catch { /* Настройки браузера могут запрещать доступ к хранилищам. */ }
  }
  function scheduleExpiry() {
    clearTimeout(expiry);
    if (!current) return;
    if (Date.now() >= current.until) return stop(null);
    expiry = setTimeout(scheduleExpiry, Math.min(2147483647, current.until - Date.now()));
  }
  function stop(next) {
    // Скрипты внешних поставщиков нельзя полностью остановить удалением тега.
    if (!next?.analytics) {
      landingTracking = false;
      try { window.ym?.(115080122, 'destruct'); } catch { /* Перезагрузка остановит счётчик. */ }
      if (trackingEligible) clearAnalytics();
    }
    location.reload();
  }
  function save(functional, analyticsAllowed) {
    const end = new Date();
    end.setMonth(end.getMonth() + 6);
    const previous = current;
    current = {functional, analytics: analyticsAllowed, until: +end};
    try { localStorage.setItem(key, JSON.stringify(current)); } catch { /* Только в памяти. */ }
    const callback = resume;
    resume = null;
    dialog.close();
    banner.hidden = true;
    if ((previous?.functional && !functional) || (previous?.analytics && !analyticsAllowed)) return stop(current);
    if (!analyticsAllowed && trackingEligible) clearAnalytics();
    if (functional && !previous?.functional) {
      enableFavorites();
      enableDealerMap();
      if (document.querySelector('#dealer-ask[open] .da-map')) daRender();
    }
    if (analyticsAllowed && !previous?.analytics) enableAnalytics();
    if (functional) callback?.();
    scheduleExpiry();
  }
  function enableAnalytics() {
    if (!trackingEligible || landingTracking) return;
    startLandingTracking();
    observeLandingViews();
    loadForm('9', document.querySelector('#dealer-tracking'));
  }
  function loadForm(id, parent) {
    const source = document.querySelector('#form-loader-' + id).content.querySelector('script');
    const script = document.createElement('script');
    for (const attr of source.attributes) script.setAttribute(attr.name, attr.value);
    if (id === '7') {
      const loading = document.createElement('p');
      loading.setAttribute('role','status');
      loading.textContent = 'Загружаем форму…';
      parent.replaceChildren(loading);
      const fail = () => {
        if (!loading.isConnected) return;
        loading.innerHTML = 'Не удалось загрузить форму. Напишите нам на <a href="mailto:info@kvil.ru">info@kvil.ru</a>.';
      };
      script.onerror = fail;
      const timer = setTimeout(fail, 15000);
      function ready(event) {
        if (String(event.detail?.object?.identification?.id) !== '7') return;
        clearTimeout(timer);
        loading.remove();
        window.removeEventListener('b24:form:init', ready);
      }
      window.addEventListener('b24:form:init', ready);
    }
    parent.append(script);
  }
  function wholesale() {
    if (formHost.querySelector('script')) return;
    if (current?.analytics) return loadForm('7', formHost);
    // Встроенная форма сама сохраняет источники переходов и просмотры.
    formHost.innerHTML = '<div class="cookie-form"><p>Битрикс24 запоминает источник перехода и просмотр формы в браузере. Если вы не хотите загружать сервис, отправьте запрос на <a href="mailto:info@kvil.ru">info@kvil.ru</a>.</p><button class="btn" type="button">Загрузить форму Битрикс24</button></div>';
    formHost.querySelector('button').onclick = () => loadForm('7', formHost);
  }
  function refresh() {
    const saved = read();
    if (saved?.functional !== current?.functional || saved?.analytics !== current?.analytics) return stop(saved);
    current = saved;
    scheduleExpiry();
  }
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) refresh(); });
  window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.onclose = () => { banner.hidden = !!current; resume = null; };
  document.querySelectorAll('[data-settings]').forEach(button => button.onclick = () => settings());
  document.querySelectorAll('[data-minimal]').forEach(button => button.onclick = () => save(false, false));
  dialog.querySelector('[data-save]').onclick = () => save(functions.checked, analytics.checked);
  banner.querySelector('[data-all]').onclick = () => save(true, true);
  function init() {
    banner.hidden = !!current;
    // Сохраняем раскладку первого экрана до следующей загрузки страницы.
    document.body.classList.toggle('cookie-visit', !current);
    if (!current && window.ResizeObserver) {
      const actions = document.querySelector('.hero .actions');
      const place = () => {
        if (banner.hidden) return;
        const buttons = actions.getBoundingClientRect();
        const panel = banner.getBoundingClientRect();
        banner.classList.toggle('wait-for-space', buttons.bottom + 16 > panel.top
          && buttons.right > panel.left && buttons.left < panel.right);
      };
      place();
      window.addEventListener('scroll', place, {passive:true});
      window.addEventListener('resize', place);
      const resize = new ResizeObserver(() => {
        if (banner.hidden) {
          window.removeEventListener('scroll', place);
          window.removeEventListener('resize', place);
          return resize.disconnect();
        }
        place();
        const space = banner.offsetHeight + parseFloat(getComputedStyle(banner).bottom) + 16;
        document.documentElement.style.setProperty('--cookie-space', space + 'px');
      });
      resize.observe(banner);
      resize.observe(actions);
      resize.observe(document.querySelector(".hero"));
    }
    if (current?.functional) enableDealerMap();
    else mapNotice(mapHost);
    if (current?.analytics) enableAnalytics();
    scheduleExpiry();
  }
  return {init, settings, mapNotice, wholesale, get functional() { return !!current?.functional; }};
})();
