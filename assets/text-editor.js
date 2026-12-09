(async()=>{
'use strict';
if (window.parent === window) return;
const sharedSession = window.parent.grantDraftSession;
if (!sharedSession || window.parent.document.getElementById('site-frame')?.contentWindow !== window) return;
const API='https://api.github.com/repos/katjakovv/grant2k-draft/contents/texts.json';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const valid=o=>o&&o.version===1&&o.texts&&typeof o.texts==='object'&&!Array.isArray(o.texts)&&Object.entries(o.texts).every(([k,v])=>k.length<20000&&typeof v==='string'&&v.length<20000);
const decode=s=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0))));
const encode=o=>{const bytes=new TextEncoder().encode(JSON.stringify(o,null,2)+'\n');let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s)};
let base=Object.create(null),draft=Object.create(null),token=sharedSession?.key||'',editing=false,busy=false,loaded=false;
// A shared, expiring lease. SHA checks serialize contenders on the service branch.
const LOCK_API='https://api.github.com/repos/katjakovv/grant2k-draft/contents/lock.json';
const LEASE_MS=300000,LEASE_GUARD_MS=15000;
const leaseId=crypto.randomUUID();
let leaseOwner=null,leaseHeld=false,leasePending=false,leaseError='',leaseSha='',serverOffset=0,lastLeaseRead=0,leaseQueue=Promise.resolve();
const leaseNow=()=>Date.now()+serverOffset;
const hasLease=()=>leaseHeld&&leaseOwner?.id===leaseId&&leaseOwner.expiresAt>leaseNow()+LEASE_GUARD_MS;
function leaseState(){const active=leaseOwner&&leaseOwner.expiresAt>leaseNow();return {mine:hasLease(),pending:leasePending,occupied:!!active,name:active?leaseOwner.name:'',expiresAt:active?leaseOwner.expiresAt:0,error:leaseError}}
function announceLease(){window.dispatchEvent(new CustomEvent('grant-editor-lock',{detail:leaseState()}));window.dispatchEvent(new Event('grant-editor-change'))}
function lostLease(message){leaseHeld=false;editing=false;document.body.classList.remove('text-editing');leaseError=message;announceLease()}
function serialLease(fn){const task=leaseQueue.then(fn,fn);leaseQueue=task.catch(()=>{});return task}
async function lockRead(){const r=await fetch(LOCK_API+'?ref=main&_='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json',...(token?{Authorization:'Bearer '+token}:{})}});if(!r.ok)throw new Error(r.status===401?'Ключ недействителен или истёк.':r.status===403?'Нет доступа к GitHub. Проверьте ключ или повторите позже.':'Не удалось проверить занятость редактора (HTTP '+r.status+').');const date=Date.parse(r.headers.get('Date'));if(Number.isFinite(date))serverOffset=date-Date.now();const f=await r.json(),data=decode(f.content);if(data.version!==1||!Object.prototype.hasOwnProperty.call(data,'owner')||(data.owner!==null&&(!data.owner||typeof data.owner.id!=='string'||typeof data.owner.name!=='string'||data.owner.name.length>60||!Number.isFinite(data.owner.expiresAt))))throw new Error('Неизвестный формат состояния редактора. Работа остановлена.');leaseOwner=data.owner;leaseSha=f.sha;lastLeaseRead=Date.now();return {sha:f.sha,owner:data.owner}}
async function lockWrite(fresh,owner,reason){const r=await fetch(LOCK_API,{method:'PUT',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({branch:'main',sha:fresh.sha,message:reason,content:encode({version:1,owner})})});if(!r.ok){const e=new Error(r.status===409||r.status===422?'Состояние редактора изменилось. Повторите проверку.':r.status===401?'Ключ недействителен или истёк.':'Не удалось обновить занятость редактора (HTTP '+r.status+').');e.conflict=r.status===409||r.status===422;throw e}const data=await r.json();leaseOwner=owner;leaseSha=data.content?.sha||'';return owner}
async function refreshLease(){return serialLease(async()=>{if(leasePending)return;try{await lockRead();leaseError='';if(leaseHeld&&!hasLease())lostLease('Сеанс завершился. Черновик остался в этой вкладке; занять редактор нужно снова.');else announceLease()}catch(e){leaseError=e.message;if(leaseHeld)lostLease('Не удалось подтвердить доступ. Черновик сохранён в открытой вкладке. Нажмите «Начать редактирование» после восстановления связи.');else announceLease()}})}
async function renewLease(){return serialLease(async()=>{if(!leaseHeld||!token)throw new Error('Сначала нажмите «Начать редактирование».');leasePending=true;announceLease();try{const fresh=await lockRead();if(!hasLease())throw new Error('Сеанс истёк или редактор уже занят другим человеком. Черновик остался в этой вкладке.');await lockWrite(fresh,{id:leaseId,name:fresh.owner.name,expiresAt:leaseNow()+LEASE_MS},'Продлить сеанс редактора');leaseError='';announceLease();return true}catch(e){lostLease(e.message);throw e}finally{leasePending=false;announceLease()}})}
async function acquireLease(name){return serialLease(async()=>{leasePending=true;announceLease();try{const fresh=await lockRead();if(fresh.owner&&fresh.owner.id!==leaseId&&fresh.owner.expiresAt>leaseNow()){leaseError='';leaseHeld=false;announceLease();status('Редактор занят: '+fresh.owner.name+'. Пока доступен только просмотр.');return false}const newest=await read(true);await lockWrite(fresh,{id:leaseId,name,expiresAt:leaseNow()+LEASE_MS},'Начать сеанс редактора');leaseHeld=true;leaseError='';if(!dirty()){base=Object.assign(Object.create(null),newest.texts);draft=Object.assign(Object.create(null),base);baseStyles={...newest.styles};draftStyles={...baseStyles};history=[];future=[];paint();applyStyles()}status('Редактор занят вами. Можно менять тексты.');return true}catch(e){leaseHeld=false;leaseError=e.message;try{await lockRead();if(e.conflict)leaseError=''}catch{}announceLease();status(e.conflict?'Другой человек уже занял редактор. Пока доступен только просмотр.':e.message);return false}finally{leasePending=false;announceLease()}})}
function beginEditing(){if(!loaded||busy||leasePending||hasLease())return;show('<h2>Начать редактирование</h2><p>Редактор может занять только один человек. Ваше имя увидит коллега.</p><label for="editor-name">Как вас показать коллеге</label><input id="editor-name" maxlength="50" autocomplete="given-name" placeholder="Например, Катя"><label for="editor-token">Ключ GitHub</label><input id="editor-token" type="password" autocomplete="off" spellcheck="false"><p>Используйте ключ только для grant2k-draft с Contents: Read and write. Ключ остаётся только в этой вкладке и передаётся только GitHub.</p><div class="actions"><button class="primary" id="editor-begin">Занять редактор</button><button id="editor-cancel">Отмена</button></div><p id="editor-session-error" role="status"></p>');try{dialog.querySelector('#editor-name').value=sessionStorage.getItem('grant-editor-name')||''}catch{}if(token){dialog.querySelector('#editor-token').value=token}dialog.querySelector('#editor-cancel').onclick=close;dialog.querySelector('#editor-begin').onclick=async()=>{const name=dialog.querySelector('#editor-name').value.trim(),key=dialog.querySelector('#editor-token').value.trim();if(!name||!key){dialog.querySelector('#editor-session-error').textContent='Введите имя и ключ GitHub.';return}token=key;try{sessionStorage.setItem('grant-editor-name',name)}catch{}close();await acquireLease(name)}}
async function releaseLease(){return serialLease(async()=>{leasePending=true;announceLease();try{const fresh=await lockRead();if(fresh.owner?.id===leaseId)await lockWrite(fresh,null,'Закончить сеанс редактора');leaseHeld=false;editing=false;document.body.classList.remove('text-editing');leaseError='';status(leaseOwner&&leaseOwner.expiresAt>leaseNow()?'Ваш сеанс завершён. Редактор занят: '+leaseOwner.name+'.':'Работа закончена. Редактор свободен.');return true}catch(e){lostLease('Не удалось освободить редактор. Он освободится автоматически не позднее чем через пять минут.');return false}finally{leasePending=false;announceLease()}})}
async function finishEditing(discard=false){if(busy||leasePending)return false;if(dirty()&&!discard){const ok=await save();if(!ok)return false}if(discard){draft=Object.assign(Object.create(null),base);draftStyles={...baseStyles};history=[];future=[];paint();applyStyles()}await releaseLease();token=sharedSession?.key||'';return true}
function watchLease(){if(window.parent===window||(!sharedSession&&location.hash!=='#edit'))return;refreshLease();setInterval(()=>{if(leasePending||busy)return;if(leaseHeld)renewLease().catch(()=>{});else if(Date.now()-lastLeaseRead>120000)refreshLease()},60000);setInterval(()=>{if(leaseHeld&&!hasLease())lostLease('Сеанс истёк. Черновик остался в этой вкладке; занять редактор нужно снова.')},1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!leasePending&&!busy){if(leaseHeld)renewLease().catch(()=>{});else refreshLease()}});window.addEventListener('pagehide',()=>{if(!leaseHeld||!leaseSha||!token)return;const body=JSON.stringify({branch:'main',sha:leaseSha,message:'Закрыть вкладку редактора',content:encode({version:1,owner:null})});fetch(LOCK_API,{method:'PUT',keepalive:true,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},body}).catch(()=>{});leaseHeld=false})}

let baseStyles={},draftStyles={},history=[],future=[];
const designProps={
'font-size':/^([1-9]\d{0,2})(\.\d+)?px$/,'font-weight':/^(400|500|600|700|800|900)$/,'line-height':/^(0\.[8-9]\d*|[1-3](\.\d+)?|4)$/,'letter-spacing':/^-?\d{1,2}(\.\d+)?px$/,
'color':/^#[a-f0-9]{6}$/i,'background-color':/^(transparent|#[a-f0-9]{6})$/i,'text-align':/^(left|center|right)$/,
'padding-top':/^\d{1,3}px$/,'padding-right':/^\d{1,3}px$/,'padding-bottom':/^\d{1,3}px$/,'padding-left':/^\d{1,3}px$/,
'margin-top':/^-?\d{1,3}px$/,'margin-bottom':/^-?\d{1,3}px$/,'margin-left':/^(auto|-?\d{1,3}px)$/,'margin-right':/^(auto|-?\d{1,3}px)$/,
'gap':/^\d{1,3}px$/,'border-width':/^\d{1,2}px$/,'border-color':/^#[a-f0-9]{6}$/i,'border-style':/^(none|solid|dashed|dotted)$/,'border-radius':/^\d{1,3}px$/,'max-width':/^(none|[1-9]\d{0,3}(px|%))$/,'align-self':/^(auto|start|center|end|stretch)$/
};
const selectorPattern=/^(?:#[a-z][a-z0-9-]*|\[data-design-id="g\d+"\])( > [a-z][a-z0-9-]*:nth-of-type\([1-9]\d*\))*$/;
function validStyles(styles){return styles&&typeof styles==='object'&&!Array.isArray(styles)&&Object.keys(styles).length<6000&&Object.entries(styles).every(([k,v])=>{const [scope,selector,prop,...rest]=k.split('|');return !rest.length&&['all','phone','tablet','desktop'].includes(scope)&&selectorPattern.test(selector)&&Object.prototype.hasOwnProperty.call(designProps,prop)&&typeof v==='string'&&designProps[prop].test(v)})}
const overrides=document.createElement('style');overrides.id='grant-design-overrides';document.head.append(overrides);
function applyStyles(){const media={all:'',phone:'(max-width:640px)',tablet:'(min-width:641px) and (max-width:1100px)',desktop:'(min-width:1101px)'};let css='';for(const scope of ['all','phone','tablet','desktop']){let rules='';for(const [k,v] of Object.entries(draftStyles)){const [s,selector,prop]=k.split('|');if(s===scope)rules+=`${selector}{${prop}:${v}!important}\n`}css+=media[scope]?`@media ${media[scope]}{${rules}}\n`:rules}overrides.textContent=css}
function snapshot(){return {texts:{...draft},styles:{...draftStyles}}}
function remember(){history.push(snapshot());if(history.length>100)history.shift();future=[]}
function restore(s){draft=Object.assign(Object.create(null),s.texts);draftStyles={...s.styles};paint();applyStyles();status(dirty()?'Есть несохранённые изменения.':'Изменения отменены.');window.dispatchEvent(new Event('grant-editor-change'))}

const emptyHint = document.createElement('style');
emptyHint.textContent = 'body.text-editing [data-empty-text]::after{content:"Пустой текст";outline:1px dashed currentColor}';
document.head.append(emptyHint);
const originals=new WeakMap();
const excluded=n=>!n.parentElement||n.parentElement.closest('script,style,noscript,svg,select,textarea,input,[data-editor-ui]');
function fieldKey(node, original) {
  const product = node.parentElement.closest('#product-detail[data-tone], #catalog-grid [data-product]');
  const id = product?.dataset.tone || product?.dataset.product;
  return id ? JSON.stringify(['product', id, original]) : original;
}
const textElements = 'h1,h2,h3,h4,h5,h6,p,small,strong,b,em,span,li,dt,dd,th,td,summary,figcaption,blockquote,label,button,a';
function editable(node, original) {
  const el = node.parentElement;
  return Boolean(original?.trim() && /[\p{L}\p{N}]/u.test(original) && !excluded(node) &&
    el.closest(textElements) && !el.closest('[aria-hidden=true], [role=status], [aria-live], code, pre') &&
    !/^(?:https?:\/\/|mailto:|tel:|www\.)/i.test(original.trim()));
}
function paint(){
  const multiline=new Set();
  const emptyFields = new Set();
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let node;
  while(node=walk.nextNode()){
    if(excluded(node))continue;
    let key=originals.get(node);
    if(key===undefined){
      key=node.nodeValue;
      if(!key.trim())continue;
      originals.set(node,key);
    }
    const scoped = fieldKey(node,key);
    const value = own(draft,scoped) ? draft[scoped] : own(draft,key) ? draft[key] : key;
    if (editable(node,key) && !value) emptyFields.add(node.parentElement);
    if(node.nodeValue!==value)node.nodeValue=value;
    if(value!==key && /[\r\n]/.test(value))multiline.add(node.parentElement);
  }
  for(const el of document.querySelectorAll('[data-text-lines]')){
    if(!multiline.has(el))el.removeAttribute('data-text-lines');
  }
  for(const el of multiline)el.setAttribute('data-text-lines','');
  for (const el of document.querySelectorAll('[data-empty-text]'))
    if (!emptyFields.has(el)) el.removeAttribute('data-empty-text');
  for (const el of emptyFields) el.setAttribute('data-empty-text','');
}
const observer=new MutationObserver(()=>{observer.disconnect();paint();observe()});
function observe(){observer.observe(document.body,{childList:true,subtree:true,characterData:true})}
const dialog=document.createElement('dialog');dialog.id='text-editor-dialog';dialog.dataset.editorUi='';document.body.append(dialog);
const status=s=>{window.dispatchEvent(new CustomEvent('grant-editor-status',{detail:s}));};
const equal=(a,b)=>JSON.stringify(Object.entries(a).sort())===JSON.stringify(Object.entries(b).sort());
const dirty=()=>!equal(base,draft)||!equal(baseStyles,draftStyles);
function show(html){dialog.innerHTML=html;dialog.showModal();dialog.querySelector('textarea,input,button')?.focus()}
function close(){dialog.close();dialog.innerHTML=''}
function edit(node, original){
  const key = fieldKey(node, original);
  const fallback = key !== original && own(draft,original) ? draft[original] : original;
  const hint = key === original ? 'Одинаковые фразы на странице изменятся вместе.' : 'Правка относится к выбранному продукту.';
  show('<h2>Изменить текст</h2><p>'+hint+'</p><label for="editor-value">Текст</label><p id="editor-lines-help">Enter переносит текст на следующую строку. Чтобы отделить абзац пустой строкой, нажмите Enter дважды.</p><textarea id="editor-value" maxlength="19999" aria-describedby="editor-lines-help"></textarea><div class="actions"><button id="editor-paragraph">Вставить абзац</button><button class="primary" id="editor-apply">Применить</button><button id="editor-cancel">Отмена</button></div>');const field=dialog.querySelector('textarea');
field.value=own(draft,key)?draft[key]:fallback;
dialog.querySelector('#editor-paragraph').onclick=()=>{
  if(field.value.length-(field.selectionEnd-field.selectionStart)+2<=field.maxLength){
    field.setRangeText('\n\n',field.selectionStart,field.selectionEnd,'end');
  }
  field.focus();
};
dialog.querySelector('#editor-cancel').onclick=close;dialog.querySelector('#editor-apply').onclick=()=>{const value=dialog.querySelector('textarea').value;if(value.length>19999)return;if(!hasLease()){status('Редактор не занят вами. Начните сеанс заново.');return}remember();if(value===fallback)delete draft[key];else draft[key]=value;paint();close();status('Есть несохранённые изменения. Нажмите «Сохранить в черновик».')}}
async function read(authenticated=false){const r=await fetch(API+'?ref=main&_='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json',...(authenticated?{Authorization:'Bearer '+token}:{})}});if(!r.ok)throw new Error(r.status===401?'Ключ недействителен или истёк.':r.status===403?'Нет доступа. Проверьте Contents: Read and write для grant2k-draft.':'GitHub недоступен (HTTP '+r.status+'). Правки остались в этой вкладке.');const f=await r.json();const data=decode(f.content);if(!valid(data))throw new Error('Файл текстов имеет неизвестный формат. Сохранение остановлено.');if(!validStyles(data.styles||{}))throw new Error('Неизвестный формат оформления. Запись остановлена.');return {sha:f.sha,texts:data.texts,styles:data.styles||{},data}}
async function save(){if(busy)return false;if(!hasLease()){status('Сначала нажмите «Начать редактирование».');return false}if(!dirty()){status('Все изменения сохранены.');return true}if(!token){beginEditing();return false}busy=true;status('Сохраняю в черновик…');try{await renewLease();const fresh=await read(true);const mergedStyles=fresh.styles;const merged=Object.assign(Object.create(null),fresh.texts);for(const key of new Set([...Object.keys(base),...Object.keys(draft)])){if(base[key]===draft[key])continue;if(fresh.texts[key]!==base[key]&&fresh.texts[key]!==draft[key])throw new Error('Этот текст уже изменён в GitHub. Перезагрузите страницу и повторите правку, предварительно скопировав свой текст.');if(own(draft,key))merged[key]=draft[key];else delete merged[key]}await renewLease();const r=await fetch(API,{method:'PUT',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({message:'Обновить тексты через редактор сайта',branch:'main',sha:fresh.sha,content:encode({...fresh.data,version:1,texts:merged,styles:mergedStyles})})});if(!r.ok)throw new Error(r.status===409?'На сайте появились новые изменения. Нажмите «Сохранить» ещё раз.':r.status===401?'Ключ недействителен или истёк.':'Не удалось сохранить (HTTP '+r.status+'). Проверьте права ключа. Правки остались в этой вкладке.');base=Object.assign(Object.create(null),merged);draft=Object.assign(Object.create(null),merged);baseStyles={...mergedStyles};draftStyles={...mergedStyles};history=[];future=[];applyStyles();paint();status('Сохранено в общем черновике.');return true}catch(e){status(e.message);if(/ключ|Ключ|401|403/.test(e.message)){token='';lostLease('Нет доступа к GitHub. Черновик остался в этой вкладке.')}return false}finally{busy=false;window.dispatchEvent(new Event('grant-editor-change'));}}
document.addEventListener('click', event => {
  if (!editing || !event.isTrusted || event.altKey || busy || !hasLease() ||
      event.target.closest('[data-editor-ui]')) return;
  const pos = document.caretPositionFromPoint?.(event.clientX,event.clientY);
  let node = pos?.offsetNode || document.caretRangeFromPoint?.(event.clientX,event.clientY)?.startContainer;
  const empty = event.target.closest('[data-empty-text]');
  if (empty) node = [...empty.childNodes].find(n => originals.has(n) && !n.nodeValue) || node;
  const original = originals.get(node);
  if (!original || !editable(node,original)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  edit(node,original);
},true);
window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
try{const data=sharedSession.initial;if(!valid(data))throw new Error('format');base=Object.assign(Object.create(null),data.texts);draft=Object.assign(Object.create(null),base);if(!validStyles(data.styles||{}))throw new Error('styles');baseStyles={...(data.styles||{})};draftStyles={...baseStyles};loaded=true;applyStyles();paint();observe();}catch(e){console.error('Не удалось загрузить texts.json');}
window.grantEditor={get ready(){return loaded},get busy(){return busy},getState:()=>({styles:{...draftStyles},dirty:dirty(),undo:history.length,redo:future.length}),undo(){if(busy||!hasLease()||!history.length)return;future.push(snapshot());restore(history.pop())},redo(){if(busy||!hasLease()||!future.length)return;history.push(snapshot());restore(future.pop())},setMode(mode){editing=mode==='text'&&hasLease();document.body.classList.toggle('text-editing',editing);},save,hasLease,getLock:leaseState,beginEditing,finishEditing,refreshLease,discard(){draft=Object.assign(Object.create(null),base);draftStyles={...baseStyles};history=[];future=[];paint();applyStyles()},clearToken(){token=''},isDirty:dirty};
watchLease();
})();
