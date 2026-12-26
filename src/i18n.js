import { trSpanish } from './es-locale.js';
import { EN } from './en.js';

const KEY = 'shikyou:language';
export const languages = {ja:'日本語',en:'English',es:'Español','zh-CN':'简体中文','zh-TW':'繁體中文',ko:'한국어',pt:'Português',bn:'বাংলা','ja-hira':'ひらがな','ja-ruby':'日本語（ふりがな）'};
function normalizeLanguage(value) {
 const v=String(value||'').toLowerCase();
 if(v==='ja-hira'||v==='ja-ruby')return v;
 if(v.startsWith('zh'))return /tw|hk|hant/.test(v)?'zh-TW':'zh-CN';
 const base=v.split('-')[0];return Object.hasOwn(languages,base)?base:null;
}
export function preferredLanguage() {
 const requested=normalizeLanguage(new URLSearchParams(location.search).get('lang'));if(requested)return requested;
 try {const saved=normalizeLanguage(localStorage.getItem(KEY));if(saved)return saved;}catch{}
 for(const locale of navigator.languages?.length?navigator.languages:[navigator.language]){const language=normalizeLanguage(locale);if(language)return language;}
 return 'en';
}
export const language=preferredLanguage();
const extraLanguages=['zh-CN','zh-TW','ko','pt','bn'];
const dictionary=!language.startsWith('ja')?await fetch(new URL('./locales/'+language+'.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Locale unavailable');return r.json()}):{};
const readings=language.startsWith('ja-')?await fetch(new URL('./locales/readings.json',import.meta.url)).then(r=>r.json()):{};
function readingParts(value){if(readings[value])return readings[value];if(readings[value.trim()])return readings[value.trim()];let rest=value,parts=[];while(rest){let best='';for(const key of Object.keys(readings))if(key&&rest.startsWith(key)&&key.length>best.length)best=key;if(best){parts.push(...readings[best]);rest=rest.slice(best.length);}else{parts.push([rest[0],rest[0]]);rest=rest.slice(1);}}return parts;}
export function localeText(value){return dictionary[value]??tr(value);}
const translatedValues=new Set(Object.values(dictionary));
const englishToJapanese=new Map(Object.entries(EN).map(([ja,en])=>[en,ja]));
function extraTranslation(value){
 if(translatedValues.has(value)||translatedValues.has(value.trim()))return value;
 const text=value.trim(),direct=dictionary[value]??dictionary[text]??dictionary[englishToJapanese.get(text)];if(direct!==undefined)return direct;
 const format=(key,values)=>{let result=dictionary[key];if(!result)return null;for(const [k,v]of Object.entries(values))result=result.replaceAll('{'+k+'}',v);return result;};let m;
 if((m=text.match(/^(.*) さん、おかえりなさい。$/)))return format('@welcome',{name:m[1]});
 if((m=text.match(/^ログイン中：(.*)$/)))return format('@logged',{name:m[1]});
 if((m=text.match(/^名前：(.*?)　／　メール：(.*)$/)))return dictionary['@name']+': '+m[1]+' / '+dictionary['@email']+': '+(dictionary[m[2]]||m[2]);
 for(const [pattern,key]of [[/^(.+)を取りました。$/,'@acquired'],[/^(.+)を取る$/,'@take'],[/^(.+)を開ける$/,'@open'],[/^(.+)を閉める$/,'@close'],[/^(.+)で遊びます$/,'@selected']])if((m=text.match(pattern)))return format(key,{item:tr(m[1])});
 for(const [suffix,key]of [[' がつかまった。','@caught'],[' が起きあがった。','@rescued'],[' が連れて行かれた。','@taken']])if(text.endsWith(suffix))return format(key,{name:text.slice(0,-suffix.length)});
 if((m=text.match(/^はじめる（(\d+)人）$/)))return format('@start',{count:m[1]});
 if((m=text.match(/^はじめての方へ · (\d+)\/2$/)))return format('@guide',{count:m[1]});
 if((m=text.match(/^うまくいきませんでした（(.*)）$/)))return format('@error',{message:tr(m[1])});
 if((m=text.match(/^▸\s*(.*)$/)))return '▸ '+tr(m[1]);
 if((m=text.match(/^・(.*?)(　×\d+)?$/)))return '• '+tr(m[1])+(m[2]||'');
 if(/見つけたもの|かかった時間|のこり|^鍵 |　鍵 |　あと|^\d+分|^\d+秒/.test(text)){let result=text;for(const [ja,key]of [['見つけたもの','@found'],['かかった時間','@time'],['のこり','@remaining'],['鍵','@keys'],['あと','@left'],['人','@players'],['分','@minutes'],['秒','@seconds']])result=result.replaceAll(ja,' '+dictionary[key]+' ');for(const [ja,en]of Object.entries(floors))result=result.replaceAll(ja,en);return result;}
 return null;
}
export const missingTranslations = new Set();
const trimmed = new Map(Object.entries(EN).map(([key, value]) => [key.trim(), value]));
const japanese = /[\u3040-\u30ff\u3400-\u9fff]/;
const floors = { '一階': '1F', '二階': '2F', '三階': '3F', '四階': '4F', '五階': '5F' };

// Only display strings enter this function. Save IDs, account names and game state stay untouched.
export function tr(value) {
  if (typeof value !== 'string') return value;
  if (language === 'ja-hira') return readingParts(value).map(x=>x[1]).join('');
  if (extraLanguages.includes(language)) {
    const result=extraTranslation(value);if(result!==null)return result;
    if(!/[\u3040-\u30ff\u3400-\u9fff]/.test(value))return value;
    missingTranslations.add(value);return value;
  }
  if ((language==='es'||language==='en') && Object.hasOwn(dictionary,value.trim()) && !Object.hasOwn(EN,value.trim()))return dictionary[value.trim()];
  if (language === 'es') return trSpanish(value, missingTranslations);
  if (language !== 'en' || typeof value !== 'string') return value;
  if (Object.hasOwn(EN, value)) return EN[value];
  const text = value.trim();
  if (trimmed.has(text)) return trimmed.get(text);
  if (!japanese.test(text)) return value;
  let match;
  if ((match = text.match(/^(.*) さん、おかえりなさい。$/))) return `${match[1]}, welcome back.`;
  if ((match = text.match(/^ログイン中：(.*)$/))) return `Logged in: ${match[1]}`;
  if ((match = text.match(/^名前：(.*?)　／　メール：(.*)$/))) return `Name: ${match[1]} / Email: ${match[2] === '登録なし' ? 'Not registered' : match[2]}`;
  if ((match = text.match(/^(.*?)( がつかまった。| が起きあがった。| が連れて行かれた。)$/))) return match[1] + EN[match[2]];
  if ((match = text.match(/^(.+)を取る$/))) return `Take ${tr(match[1])}`;
  if ((match = text.match(/^(.+)を取りました。$/))) return `Acquired: ${tr(match[1])}.`;
  if ((match = text.match(/^(.+)を開ける$/))) return `Open ${tr(match[1])}`;
  if ((match = text.match(/^(.+)を閉める$/))) return `Close ${tr(match[1])}`;
  if ((match = text.match(/^▸\s*(.*)$/))) return `▸ ${tr(match[1])}`;
  if ((match = text.match(/^・(.*?)(　×\d+)?$/))) return `• ${tr(match[1])}${match[2] || ''}`;
  if ((match = text.match(/^(.*)で遊びます$/))) return `${tr(match[1])} selected`;
  if ((match = text.match(/^はじめる（(\d+)人）$/))) return `Start (${match[1]} players)`;
  if ((match = text.match(/^(.+)。（休 → こまったときは、で詳しく）$/))) return `${tr(match[1])}. (Pause → Help for details.)`;
  // Composed status counters contain only game-owned labels and numbers.
  if (/見つけたもの|かかった時間|のこり|　鍵 |　あと|^鍵 |^\d+分|^\d+秒/.test(text)) {
    let result = text;
    for (const [ja, en] of Object.entries(floors)) result = result.replaceAll(ja, en);
    for (const [ja, en] of [['見つけたもの','Found: '],['かかった時間','Time: '],['のこり','Remaining: '],['階段室へ！','Get to the stairs!'],['それ','The Presence'],['住人','Resident'],['鍵','Keys '],['あと','Left: '],['人',' players'],['回',' times'],['分',' min'],['秒',' sec'],['　／　',' / ']]) result = result.replaceAll(ja, en);
    if (!japanese.test(result)) return result;
  }
  if ((match = text.match(/^(それ|住人)　——(勝ち|負け)$/))) return `${tr(match[1])} — ${match[2] === '勝ち' ? 'WIN' : 'LOSE'}`;
  if ((match = text.match(/^うまくいきませんでした（(.*)）$/))) return `Something went wrong (${match[1]})`;
  missingTranslations.add(value);
  return value;
}

const excluded = 'script,style,noscript,textarea,[data-user-content],[data-no-translate],#contName,#lobbyCode,ruby,rt';
function translateNode(node) {
  const parent = node.parentElement;
  if (!parent || parent.closest(excluded)) return;
  if (parent.id === 'whoami' && node.nodeValue.startsWith('☁')) return;
  if(language==='ja-ruby'&&/[一-龯]/.test(node.nodeValue)){
    const parts=readingParts(node.nodeValue);if(parts.some(([text,reading])=>text!==reading&&/[一-龯]/.test(text))){
      const fragment=document.createDocumentFragment();for(const [text,reading]of parts){if(text!==reading&&/[一-龯]/.test(text)){const ruby=document.createElement('ruby'),rt=document.createElement('rt');ruby.append(document.createTextNode(text));rt.textContent=reading;ruby.append(rt);fragment.append(ruby);}else fragment.append(document.createTextNode(text));}node.replaceWith(fragment);return;
    }
  }
  const translated = tr(node.nodeValue);
  if (translated !== node.nodeValue) node.nodeValue = translated;
}
function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) { translateNode(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE || root.matches(excluded)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);nodes.forEach(translateNode);
  for (const el of [root, ...root.querySelectorAll('[placeholder],[aria-label],[title]')]) {
    if (el.closest('[data-user-content],[data-no-translate]')) continue;
    for (const attribute of ['placeholder','aria-label','title']) {
      const text = el.getAttribute(attribute);
      if (text != null && tr(text) !== text) el.setAttribute(attribute, tr(text));
    }
  }
}
export function addLanguagePicker(host) {
  const label = document.createElement('label');
  label.className = 'language-picker';
  label.dataset.noTranslate = '';
  label.append('Language / 言語 ');
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Language / 言語');
  for(const [value,name]of Object.entries(languages)){const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);}
  select.value = language;
  select.onchange = () => {
    try {
      localStorage.setItem(KEY, select.value);
      if (document.querySelector('.welcome')) localStorage.removeItem('shikyou:onboarding:v1');
    } catch {}
    const url = new URL(location.href);
    url.searchParams.set('lang', select.value);
    location.replace(url.href);
  };
  label.append(select);
  host.prepend(label);
}
export function initLocale() {
  document.documentElement.lang = language.startsWith('ja-')?'ja':language;
  document.documentElement.dataset.reading=language;
  addLanguagePicker(document.querySelector('#gate .panel'));
  if (language === 'ja') return;
  document.title = 'Shikyou Danchi | '+localeText('無料ブラウザホラーゲーム');
  translateTree(document.body);
  // Covers dynamically created menus and server messages without changing gameplay strings.
  new MutationObserver(records => {
    const changed = new Set();
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(node => changed.add(node));
      else changed.add(record.target);
    }
    for (const node of changed) if (node.isConnected) translateTree(node);
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder','aria-label','title'] });
}
