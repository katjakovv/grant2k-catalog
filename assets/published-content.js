(() => {
  'use strict';
  // The published field keys are the original, untrimmed DOM text nodes.
  const media = {
    all: '',
    phone: '@container style(--layout: compact) or style(--layout: phone)',
    tablet: '@container style(--layout: tablet)',
    desktop: '@media (min-width: 1100px)'
  };
  const designProps={
  'font-size':/^([1-9]\d{0,2})(\.\d+)?px$/,'font-weight':/^(400|500|600|700|800|900)$/,'line-height':/^(0\.[8-9]\d*|[1-3](\.\d+)?|4)$/,'letter-spacing':/^-?\d{1,2}(\.\d+)?px$/,
  'color':/^#[a-f0-9]{6}$/i,'background-color':/^(transparent|#[a-f0-9]{6})$/i,'text-align':/^(left|center|right)$/,
  'padding-top':/^\d{1,3}px$/,'padding-right':/^\d{1,3}px$/,'padding-bottom':/^\d{1,3}px$/,'padding-left':/^\d{1,3}px$/,
  'margin-top':/^-?\d{1,3}px$/,'margin-bottom':/^-?\d{1,3}px$/,'margin-left':/^(auto|-?\d{1,3}px)$/,'margin-right':/^(auto|-?\d{1,3}px)$/,
  'gap':/^\d{1,3}px$/,'border-width':/^\d{1,2}px$/,'border-color':/^#[a-f0-9]{6}$/i,'border-style':/^(none|solid|dashed|dotted)$/,'border-radius':/^\d{1,3}px$/,'max-width':/^(none|[1-9]\d{0,3}(px|%))$/,'align-self':/^(auto|start|center|end|stretch)$/
  };
  const selectorPattern=/^(?:#[a-z][a-z0-9-]*|\[data-design-id="g\d+"\])( > [a-z][a-z0-9-]*:nth-of-type\([1-9]\d*\))*$/;
  function validStyles(styles) {
    if (!styles || typeof styles !== 'object' || Array.isArray(styles)) return false;
    const entries = Object.entries(styles);
    return entries.length < 6000 && entries.every(([key, value]) => {
      const parts = key.split('|');
      const [scope, selector, property] = parts;
      return parts.length === 3 && Object.hasOwn(media, scope) &&
        selectorPattern.test(selector) && Object.hasOwn(designProps, property) &&
        typeof value === 'string' && designProps[property].test(value);
    });
  }

  // Older saved settings may still address the original header and hero controls.
  const legacyTargets = {
    g0003: 'site-header', g0006: 'header-logo', g0007: 'menu-toggle',
    g0008: 'nav', g0034: 'hero-buy', g0259: 'back-top'
  };
  function publishedSelector(selector) {
    return selector.replace(/^\[data-design-id="(g\d+)"\]/, (old, key) =>
      legacyTargets[key] ? '#' + legacyTargets[key] : old);
  }

  function applyStyles(styles) {
    let css = '';
    for (const [scope, query] of Object.entries(media)) {
      let rules = '';
      for (const [key, value] of Object.entries(styles)) {
        const [target, selector, property] = key.split('|');
        if (target === scope) rules += `${publishedSelector(selector)}{${property}:${value}}\n`;
      }
      css += query ? `${query}{${rules}}\n` : rules;
    }
    const overrides = document.createElement('style');
    overrides.id = 'grant-design-overrides';
    overrides.textContent = `@layer published {
${css}
}`;
    document.head.append(overrides);
  }

  function fieldKey(node, original) {
    const product = node.parentElement.closest('#product-detail[data-tone], #catalog-grid [data-product]');
    const id = product?.dataset.tone || product?.dataset.product;
    return id ? JSON.stringify(['product', id, original]) : original;
  }

  function applyTexts(texts) {
    const originals = new WeakMap();
    const hasProductFields = Object.keys(texts).some(key => key.startsWith('["product",'));
    function paint(){
      const multiline=new Set();
      const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      let node;
      while(node=walk.nextNode()){
        if (!node.parentElement || node.parentElement.closest(
          'script,style,noscript,svg,select,textarea,input,[data-editor-ui]'
        )) continue;
        let key=originals.get(node);
        if(key===undefined){
          key=node.nodeValue;
          if(!key.trim())continue;
          originals.set(node,key);
        }
        const scoped = hasProductFields ? fieldKey(node,key) : key;
        const value = Object.hasOwn(texts,scoped) ? texts[scoped] : Object.hasOwn(texts,key) ? texts[key] : key;
        if(node.nodeValue!==value)node.nodeValue=value;
        if(value!==key && /[\r\n]/.test(value))multiline.add(node.parentElement);
      }
      for(const el of document.querySelectorAll('[data-text-lines]')){
        if(!multiline.has(el))el.removeAttribute('data-text-lines');
      }
      for(const el of multiline)el.setAttribute('data-text-lines','');
    }
    const options = {childList: true, subtree: true, characterData: true};
    const observer = new MutationObserver(() => {
      observer.disconnect();
      paint();
      observer.observe(document.body, options);
    });
    paint();
    observer.observe(document.body, options);
  }

  async function loadContent() {
    const response = await fetch('texts.json?_=' + Date.now(), {cache: 'no-store'});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const {version, texts, styles = {}} = await response.json();
    if (version !== 1 || !texts || typeof texts !== 'object' || Array.isArray(texts) ||
        !Object.entries(texts).every(([key, value]) =>
          key.length < 20000 && typeof value === 'string' && value.length < 20000
        ) || !validStyles(styles)) throw new Error('Неизвестный формат texts.json');
    applyStyles(styles);
    applyTexts(texts);
  }

  function openEditor() {
    if (window.parent === window && location.hash === '#edit') {
      location.replace('editor.html');
      return true;
    }
    return false;
  }

  window.addEventListener('hashchange', openEditor);
  if (!openEditor()) loadContent().catch(error => console.error('Не удалось загрузить texts.json', error));
})();
