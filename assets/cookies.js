const catalogServices = (() => {
  const banner = document.querySelector('#cookie-banner');
  const formHost = document.querySelector('#crm-preview');
  const dialog = document.querySelector('#cookie-prefs');
  const analytics = dialog.querySelector('#cookie-analytics');
  const key = 'grant2k.stats.until';
  function read() {
    try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
  }
  let until = read();
  let current = until > Date.now() ? {analytics:true} : null;
  let expiry;
  function schedule() {
    clearTimeout(expiry);
    if (!current?.analytics) return;
    if (until <= Date.now()) return stop();
    expiry = setTimeout(schedule, Math.min(2147483647, until - Date.now()));
  }
  function stop() {
    landingTracking = false;
    try { window.ym?.(115080122,'destruct'); } catch { /* Перезагрузка остановит счётчик. */ }
    if (trackingEligible) clearAnalytics();
    location.reload();
  }
  function save(enabled) {
    const previous = current?.analytics;
    current = {analytics:enabled};
    const end = new Date();
    end.setMonth(end.getMonth() + 6);
    until = enabled ? +end : 0;
    try {
      if (enabled) localStorage.setItem(key, String(until));
      else localStorage.removeItem(key);
    } catch { /* Выбор действует до перезагрузки. */ }
    dialog.close();
    banner.hidden = true;
    if (!enabled && previous) return stop();
    if (enabled) enableAnalytics();
    schedule();
  }
  document.querySelectorAll('[data-settings]').forEach(button => button.onclick = () => {
    analytics.checked = current?.analytics ?? true;
    dialog.showModal();
  });
  dialog.querySelector('.modal-close').onclick = () => dialog.close();
  dialog.querySelector('[data-save]').onclick = () => save(analytics.checked);
  banner.querySelector('[data-all]').onclick = () => save(true);
  window.addEventListener('storage', e => {
    if ((e.key === key || e.key === null) && current?.analytics && read() <= Date.now()) stop();
  });
  function showNotice() {
    if (current) return;
    const actions = document.querySelector('.hero .actions');
    function place() {
      const buttons = actions.getBoundingClientRect();
      const panel = banner.getBoundingClientRect();
      banner.classList.toggle('wait-for-space', buttons.bottom + 16 > panel.top);
    }
    banner.hidden = false;
    place();
    const resize = new ResizeObserver(() => {
      if (banner.hidden) {
        resize.disconnect();
        window.removeEventListener('scroll', place);
        window.removeEventListener('resize', place);
        return;
      }
      place();
      const space = banner.offsetHeight + parseFloat(getComputedStyle(banner).bottom) + 16;
      document.documentElement.style.setProperty('--cookie-space', space + 'px');
    });
    resize.observe(banner);
    resize.observe(actions);
    resize.observe(document.querySelector('.hero'));
    window.addEventListener('scroll', place, {passive:true});
    window.addEventListener('resize', place);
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
  function init() {
    if (current?.analytics) enableAnalytics();
    schedule();
    showNotice();
    const openMap = document.createElement('button');
    openMap.className = 'btn';
    openMap.type = 'button';
    openMap.textContent = 'Показать Яндекс Карты';
    openMap.onclick = () => {
      openMap.remove();
      enableDealerMap();
    };
    mapHost.append(openMap);
  }
  return {init, wholesale};
})();
