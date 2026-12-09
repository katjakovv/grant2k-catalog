(() => {
  const root = document.getElementById('crm-preview');
  // This script runs before the deferred Bitrix loader.
  const loader = root.querySelector('script[data-b24-form="inline/7/qbhr3z"]');
  loader?.setAttribute('data-b24-form-telemetry-sign', 'v1:7:site.850699f71dccac1376aa12e81a8b7334fb829236844bc20c11139c98bf2f98d5');
  const checkboxSelector = '[data-testid="crm-agreement-checkbox-AGREEMENT_1"]';
  let readingAgreement = false;

  function setText(element, text) {
    if (element && element.textContent !== text) element.textContent = text;
  }

  function syncForm() {
    const placeholders = {
      '.b24-form-field-list input': 'Выберите из списка',
      '.b24-form-field-text textarea': 'например, ИП 222, RAL 7016, 200 кг',
      '.b24-form-field-phone input': '+7'
    };
    for (const [selector, example] of Object.entries(placeholders)) {
      const field = root.querySelector(selector);
      if (field && !field.placeholder) field.placeholder = example;
    }
    const checkbox = root.querySelector(checkboxSelector);
    const footer = root.querySelector('.b24-form-sign');
    if (checkbox && footer) {
      checkbox.required = checkbox.getAttribute('aria-required') === 'true';
      setText(root.querySelector('[data-testid="crm-agreement-label-AGREEMENT_1"]'), 'Соглашаюсь на обработку персональных данных');
      if (!footer.querySelector('.wh-read-consent')) {
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'wh-read-consent';
        link.textContent = 'Прочитать согласие';
        link.onclick = () => {
          readingAgreement = true;
          try { root.querySelector(checkboxSelector)?.click(); }
          finally { readingAgreement = false; }
        };
        footer.prepend(link);
      }
    }
    setText(root.querySelector('.b24-form-state-success .b24-form-state-text p:last-child'),
      'В ближайшее время с вами свяжется менеджер.');
  }
  root.addEventListener('click', event => {
    if (!readingAgreement && event.target.matches(checkboxSelector)) event.stopPropagation();
  }, true);
  function attachConsentWindow() {
    const mounts = document.querySelector('body > .b24-window-mounts');
    if (mounts) root.append(mounts);
  }
  new MutationObserver(attachConsentWindow).observe(document.body, {childList:true});
  new MutationObserver(syncForm).observe(root, {childList:true, subtree:true, attributes:true, attributeFilter:['class']});
  attachConsentWindow();
  syncForm();
})();
