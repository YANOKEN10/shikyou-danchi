import {controls} from './control-labels.js';
import {renderJournal} from './exploration-journal.js';
// ============================================================
//  画面まわり
//   ・字幕、調べる案内、メモの全画面表示、持ち物、ポーズ、終幕
//   ・3D の上に重ねた普通の HTML です
// ============================================================
import { tr, language } from "./i18n.js";
import { MEMOS, MEMO_ORDER, ITEMS, HELP_PC, HELP_TOUCH } from "./story.js";

import { showAcquired, itemImage } from './item-acquired.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(snd) {
    this.snd = snd;
    this.el = {
      sub: $("sub"), prompt: $("prompt"), vig: $("vig"), flash: $("flash"),
      hud: $("hud"), bat: $("bat"), batFill: $("batFill"), stam: $("stamFill"),
      reader: $("reader"), readerTitle: $("readerTitle"), readerWhere: $("readerWhere"),
      readerBody: $("readerBody"), readerClose: $("readerClose"),
      book: $("book"), bookBody: $("bookBody"), bookClose: $("bookClose"),
      pause: $("pause"), pauseBody: $("pauseBody"),
      ending: $("ending"), endingBody: $("endingBody"),
      toast: $("toast"), fade: $("fade"), floorTag: $("floorTag"), versus: $("versus"),
      objective: $("objective"),
      grain: $("grain"),
    };
    this.subQueue = [];
    this.subTimer = 0;
    this.open = null;   // "reader" | "book" | "pause" | "ending"

    if (this.el.readerClose) this.el.readerClose.onclick = () => this.closeReader();
    if (this.el.bookClose) this.el.bookClose.onclick = () => this.closeBook();
  }

  /* ---------- 字幕 ---------- */

  say(text, sec) {
    if (!text) return;
    text = tr(text);
    const readingTime = ["en", "es"].includes(language) ? Math.max(2.8, Math.min(14, text.split(/\s+/).length / 3.2)) : Math.max(2.2, text.length * 0.11);
    this.subQueue.push({ text, sec: ["en", "es"].includes(language) ? Math.max(sec || 0, readingTime) : (sec || readingTime) });
    if (!this.subTimer && !this._gap) this._nextSub();
  }

  sayNow(text, sec) {
    this.subQueue.length = 0;
    this.subTimer = 0;
    clearTimeout(this._gap);
    this._gap = 0;
    this.say(text, sec);
  }

  _nextSub() {
    const n = this.subQueue.shift();
    if (!n) { this.el.sub.classList.remove("show"); this.subTimer = 0; return; }
    this.el.sub.textContent = n.text;
    this.el.sub.classList.add("show");
    this.subTimer = n.sec;
  }

  tickSub(dt) {
    if (!this.subTimer) return;
    this.subTimer -= dt;
    if (this.subTimer > 0) return;
    // いったん消して、少し間を置いてから次の一行を出す
    this.subTimer = 0;
    this.el.sub.classList.remove("show");
    if (this._gap) return;
    this._gap = setTimeout(() => { this._gap = 0; this._nextSub(); }, 200);
  }

  /* ---------- 調べる案内 ---------- */

  setPrompt(label) {
    label = tr(label);
    const p = this.el.prompt;
    if (!label) { p.classList.remove("show"); return; }
    if (p.textContent !== label) p.textContent = label;
    p.classList.add("show");
  }

  /* ---------- 体調まわり ---------- */

  setBattery(v, has) {
    this.el.bat.style.display = has ? "" : "none";
    this.el.batFill.style.width = Math.max(0, Math.min(1, v)) * 100 + "%";
    this.el.batFill.classList.toggle("low", v < 0.25);
    // 「灯」ボタン。まだ持っていない／電池切れは、見て分かるようにする
    const b = document.getElementById("bLight");
    if (b) b.classList.toggle("off", !has || v <= 0.001);
  }

  setStamina(v) {
    this.el.stam.style.width = Math.max(0, Math.min(1, v)) * 100 + "%";
    this.el.stam.parentElement.style.opacity = v > 0.98 ? 0 : 1;
  }

  // いま、すること
  setObjective(text) {
    if(this.previousGoal===text)return;
    this.previousGoal=text;
    text = tr(text);
    const el = this.el.objective;
    if (!el) return;
    if (this.lastObjective !== text) { this.lastObjective=text; el.textContent=text||""; }
    el.classList.toggle("show", Boolean(text));
  }

  // 鬼ごっこの表示（残り時間・鍵・人数）
  setVersus(text, isOni) {
    const el = this.el.versus;
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("show", Boolean(text));
    el.classList.toggle("oni", Boolean(isOni));
  }

  setTension(v) {
    // 画面のふち。近いほど暗く、赤みが差す
    this.el.vig.style.opacity = (0.35 + v * 0.5).toFixed(3);
    this.el.vig.style.setProperty("--t", v.toFixed(3));
    this.el.grain.style.opacity = (0.05 + v * 0.14).toFixed(3);
  }

  hit() {
    this.el.flash.classList.remove("go");
    void this.el.flash.offsetWidth;
    this.el.flash.classList.add("go");
  }

  floorTag(text) {
    const t = this.el.floorTag;
    t.textContent = text;
    t.classList.remove("go");
    void t.offsetWidth;
    t.classList.add("go");
  }

  toast(text) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- 暗転 ---------- */

  fade(to, sec) {
    return new Promise((res) => {
      const f = this.el.fade;
      f.style.transition = "opacity " + (sec || 0.8) + "s ease";
      f.style.opacity = to;
      setTimeout(res, (sec || 0.8) * 1000);
    });
  }

  showItem(id, count) { showAcquired(this, id, ITEMS[id], count); }

  closeItem() {
    if (this.open !== 'item') return;
    this.itemDialog.close();
    this.open = null;
    if (this.onClose) this.onClose();
  }

  /* ---------- メモを読む ---------- */

  showMemo(id) {
    const m = MEMOS[id];
    if (!m) return;
    this.el.readerTitle.textContent = m.title;
    this.el.readerWhere.textContent = m.where;
    this.el.readerBody.innerHTML = "";
    const lines=id==="m2"?[...m.body,"","封筒の折り目に、二階の廊下の突き当たりを示す矢印がある。"]:m.body;
    lines.forEach((line) => {
      const p = document.createElement("p");
      p.textContent = tr(line);
      if (!line) p.className = "gap";
      this.el.readerBody.appendChild(p);
    });
    this.el.reader.classList.add("show");
    this.open = "reader";
    this.snd.paper();
  }

  closeReader() {
    this.el.reader.classList.remove("show");
    if (this.open === "reader") this.open = null;
    if (this.onClose) this.onClose();
  }

  /* ---------- 持ち物とメモ ---------- */

  showBook(state, touch) {
    const b = this.el.bookBody;
    b.innerHTML = "";

    const sec = (t) => {
      const h = document.createElement("h3");
      h.textContent = t;
      b.appendChild(h);
    };

    renderJournal(b,state);
    sec("持ち物");
    const inv = document.createElement("div");
    inv.className = "invlist";
    const items = Object.keys(state.items || {}).filter((k) => state.items[k]);
    if (!items.length) {
      inv.innerHTML = '<p class="dim">なにも持っていない。</p>';
    } else {
      items.forEach((k) => {
        const d = document.createElement("div");
        d.className = "invrow";
        let extra = "";
        if (k === "battery") extra = "　×" + state.spare;
        d.textContent = "・" + ((ITEMS[k] && ITEMS[k].name) || k) + extra;
        if (ITEMS[k]) {
          const label=document.createElement('span'); label.textContent=d.textContent;
          const img=document.createElement('img'); img.src=itemImage(k); img.alt=''; img.width=64; img.height=64;
          d.replaceChildren(img,label); d.classList.add('has-item-art');
        }
        inv.appendChild(d);
      });
    }
    b.appendChild(inv);

    sec("見つけたもの　" + (state.memos || []).length + " / " + MEMO_ORDER.length);
    const list = document.createElement("div");
    list.className = "memolist";
    MEMO_ORDER.forEach((id) => {
      const got = (state.memos || []).indexOf(id) >= 0;
      const row = document.createElement("button");
      row.className = "memorow" + (got ? "" : " locked");
      const floor = "一二三四五".indexOf(MEMOS[id].where[0])+1;
      row.textContent = floor+"F   ·   "+(got ? tr(MEMOS[id].title) : "？？？");
      row.disabled = !got;
      if (got) row.onclick = () => { this.snd.ui(); this.showMemo(id); };
      list.appendChild(row);
    });
    b.appendChild(list);

    sec("操作");
    const help = document.createElement("div");
    help.className = "helplist";
    (touch ? HELP_TOUCH : HELP_PC).forEach(([k, v]) => {
      const r = document.createElement("div");
      r.className = "helprow";
      r.innerHTML = "<kbd></kbd><span></span>";
      const ids={"調":"bAct","走":"bRun","屈":"bCrouch","灯":"bLight","帳":"bBook"};
      r.querySelector("kbd").textContent = (controls[language]||controls.ja)[ids[k]] || k;
      r.querySelector("span").textContent = v;
      help.appendChild(r);
    });
    b.appendChild(help);

    this.el.book.classList.add("show");
    this.open = "book";
    this.snd.paper();
  }

  closeBook() {
    this.el.book.classList.remove("show");
    if (this.open === "book") this.open = null;
    if (this.onClose) this.onClose();
  }

  /* ---------- ポーズ ---------- */

  showPause(build) {
    this.el.pauseBody.innerHTML = "";
    build(this.el.pauseBody);
    this.el.pause.classList.add("show");
    this.open = "pause";
  }

  closePause() {
    this.el.pause.classList.remove("show");
    if (this.open === "pause") this.open = null;
    if (this.onClose) this.onClose();
  }

  /* ---------- 終幕 ---------- */

  // 黒い文章画面へ直行せず、玄関を抜けて夜明けへ出る距離をCanvasのカメラ移動で見せる。
  async showEnding(ending, stats, onAgain) {
    // 脱出後は生成済みの外景を最後まで固定し、扉や歩行の別アニメーションへ切り替えない。
    this.el.ending.classList.toggle("exterior", !ending.bad);
    if (!ending.bad) this.snd.endingDawn(Boolean(ending.best));
    const b = this.el.endingBody;
    b.innerHTML = "";

    const h = document.createElement("h2");
    h.textContent = ending.name;
    b.appendChild(h);

    const wrap = document.createElement("div");
    wrap.className = "endlines";
    b.appendChild(wrap);

    this.el.ending.classList.add("show");
    this.open = "ending";

    // 一行ずつ、ゆっくり出す
    for (const line of ending.lines) {
      const p = document.createElement("p");
      p.textContent = line;
      if (!line) p.className = "gap";
      wrap.appendChild(p);
      p.classList.add("in");
      const readingDelay = ["en", "es"].includes(language) ? Math.max(900, tr(line).split(/\s+/).length * 220) : Math.max(600, line.length * 55);
      await new Promise((r) => setTimeout(r, line ? readingDelay : 320));
    }

    const st = document.createElement("div");
    st.className = "endstats";
    st.innerHTML =
      "<div>見つけたもの　" + stats.memos + " / " + MEMO_ORDER.length + "</div>" +
      "<div>かかった時間　" + stats.time + "</div>";
    b.appendChild(st);

    const again = document.createElement("button");
    again.className = "big";
    if(!ending.bad){const note=document.createElement("p");note.textContent=tr("結末を記録しました。ホームで結末の記録を開けます。");st.append(note);}
    again.textContent = ending.bad?"もう一度":tr("ホームへ戻る");
    again.onclick = () => { this.snd.ui(); onAgain(); };
    b.appendChild(again);
  }

  closeEnding() {
    this.el.ending.classList.remove("show", "exterior");
    this.open = null;
  }

  closeAll() {
    this.closeReader();
    this.closeBook();
    this.closePause();
    this.closeEnding();
  }
}
