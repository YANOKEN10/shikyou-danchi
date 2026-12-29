import {annex,hauntFloor,investigate,newNight,outcome} from './another-night.js';
import {group,word,trackGoal} from './home.js';
import {recordRoom} from './exploration-journal.js';
import { MirrorFigures } from './mirror-figures.js';
// ============================================================
//  ゲーム本体
//   ・階を1つずつ組み立て／片づけしながら進みます（軽くするため）
//   ・記録はクラウド（ログイン時）と端末内の両方に残します
// ============================================================
import * as THREE from "../lib/three.module.js";
import * as B from "./build.js";
import * as TX from "./textures.js";
import { Player } from "./player.js";
import { Stalkers, Apparition } from "./entity.js";
import { UI } from "./ui.js";
import { Haunts } from "./haunt.js";
import { DreadDirector } from "./dread.js";
import * as S from "./story.js";

const SAVE_V = 1;

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + "分" + String(s).padStart(2, "0") + "秒";
}

export class Game {
  constructor(canvas, sound, cloud) {
    this.canvas = canvas;
    this.snd = sound;
    this.cloud = cloud;
    this.ui = new UI(sound);
    this.running = false;
    this.paused = false;

    this.touch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    this.quality = this.touch ? "low" : "high";

    this._initThree();

    this.player = new Player(this.camera, sound);
    this.player.bindMouse(canvas);
    this.player.onBatteryDead = () => {
      this.ui.sayNow("——電池が切れた。懐中電灯は持っている。電池を交換しよう。");
      this.snd.click();
    };
    this.player.onLockChange = (locked) => {
      if (!locked && this.running && !this.ui.open) this.doPause();
    };
    // 部屋の中を歩くと、ときどき床がきしむ
    this.player.onStep = () => {
      if (this.player.inUnit && !this.player.crouch && Math.random() < 0.22) this.snd.creakFloor();
    };
    // 「灯」を押したのに点かないとき、理由を出す
    this.player.onLightFail = (why) => {
      if (why === "none") this.ui.sayNow("懐中電灯を持っていない。一〇一号室の玄関に置いたままだ。");
      else if (why === "empty") this.ui.sayNow("懐中電灯の電池が切れている。この階の部屋で交換用の電池を探そう。");
      else if (why === "swap") this.ui.sayNow("電池を入れ替えた。");
    };

    this.stalkers = new Stalkers(this.scene);
    this.appar = new Apparition(this.scene);

    this.ui.onClose = () => this._afterClose();

    // 開いている画面は Esc / Tab でも閉じられるように（ゲーム側の更新は止まっているため）
    window.addEventListener("keydown", (e) => {
      if (!this.ui.open || this.ui.open === "ending") return;
      if (e.code !== "Escape" && e.code !== "Tab") return;
      if (this.ui.open === 'item' && e.code === 'Tab') return;
      e.preventDefault();
      if (this.ui.open === "reader") this.ui.closeReader();
      else if (this.ui.open === 'item') this.ui.closeItem();
      else if (this.ui.open === "book") this.ui.closeBook();
      else if (this.ui.open === "pause") this.resume();
    });

    this.state = this._fresh();
    this.floor = null;
    this.haunt = new Haunts(this);
    this.dread = new DreadDirector(this);
    this.clock = new THREE.Clock();

    addEventListener("resize", () => this._resize());
    this._resize();
  }

  _fresh() {
    return {
      v: SAVE_V,
      floor: 1,
      lap: 0,
      memos: [],
      items: {},
      spare: 0,
      flags: {},
      seconds: 0,
      endings: [],
      light: null,
    };
  }

  /* ---------------- 三次元の下ごしらえ ---------------- */

  _initThree() {
    const r = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.quality === "high",
      powerPreference: "high-performance",
    });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality === "high" ? Math.min(1.5,Math.sqrt(2304000 / (innerWidth*innerHeight))) : 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04050a);
    this.scene.fog = new THREE.FogExp2(0x04050a, 0.062);

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 90);

    // ほとんど見えないくらいの環境光。暗さがこのゲームの本体です
    this.amb = new THREE.HemisphereLight(0x1b2230, 0x05070a, 0.30);
    this.scene.add(this.amb);
    // 電灯とは独立した補助環境光で、消灯した住戸でも床・家具・壁の形を読めるようにする。
    this.roomVisibility = new THREE.HemisphereLight(0xc1cad6, 0x85817a, 0);
    this.scene.add(this.roomVisibility);

    // 懐中電灯
    this.torch = new THREE.SpotLight(0xffeec8, 0, 26, 0.53, 0.94, 1.5);
    this.torch.position.set(0, 0, 0);
    this.torchTarget = new THREE.Object3D();
    this.scene.add(this.torch);
    this.scene.add(this.torchTarget);
    this.torch.target = this.torchTarget;

    // 手元のごくわずかな明かり（真っ暗で何も分からないのを防ぐ）
    this.near = new THREE.PointLight(0x8899bb, 1.6, 5.0, 1.8);
    this.scene.add(this.near);

    // 「それ」だけは別の層（1）に置く。
    // 懐中電灯は強すぎて、当てると何を置いても白く飛んでしまう。
    // 追跡者には弱い専用の光だけを当て、距離で見え方が壊れないようにする。
    this.camera.layers.enable(1);
    this.amb.layers.enable(1);
    // 手元の光は当てない（近づくと白く見えてしまうため）
    this.torch.layers.set(0);
    // 距離で減衰しない光にする。近づいても白く飛ばず、どこから見ても同じ姿になる
    this.entityLight = new THREE.DirectionalLight(0xdde3ea, 0);
    this.entityLight.layers.set(1);
    this.scene.add(this.entityLight);
    this.scene.add(this.entityLight.target);
  }

  _resize() {
    const w = innerWidth, h = innerHeight;
    this.viewWidth=w; this.viewHeight=h;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;

    // 縦長の画面だと横の視野が狭くなりすぎるので、そのぶん縦を広げます
    const MIN_H = (58 * Math.PI) / 180;
    let vfov = (72 * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    if (hfov < MIN_H) vfov = 2 * Math.atan(Math.tan(MIN_H / 2) / aspect);
    this.camera.fov = Math.min(100, (vfov * 180) / Math.PI);

    this.camera.updateProjectionMatrix();
  }

  /* ---------------- 進行 ---------------- */

  async start(payload) {
    const previous=this._merge(payload);
    this.state=previous.flags.cleared?this._fresh():previous;
    if(previous.flags.cleared)newNight(this.state,previous);
    else if(!Number.isInteger(this.state.flags.night))newNight(this.state);
    this.player.restore(this.state.light);
    this.player.hasLight = Boolean(this.state.items.light);
    this.player.spare = this.state.spare | 0;

    this.snd.setMenuMusic(false);
    this.snd.unlock();
    this.snd.ambienceOn();

    await this.ui.fade(1, 0.01);
    await this.loadFloor(this.state.floor, this.state.lap, true);
    await this.ui.fade(0, .38);

    if (!this.state.flags.opened) {
      this.state.flags.opened = true;
      S.OPENING.forEach((l) => this.ui.say(l));
    }

    this.running = true;
    this.clock.getDelta();
    this._loop();
  }

  _merge(p) {
    const s = this._fresh();
    if (!p || p.v !== SAVE_V) return s;
    s.floor = Math.max(1, Math.min(5, p.floor | 0 || 1));
    s.lap = p.lap | 0;
    s.memos = Array.isArray(p.memos) ? p.memos.filter((m) => S.MEMOS[m]) : [];
    s.items = p.items && typeof p.items === "object" ? p.items : {};
    s.spare = p.spare | 0;
    s.flags = p.flags && typeof p.flags === "object" ? p.flags : {};
    s.seconds = Number(p.seconds) || 0;
    s.endings = Array.isArray(p.endings) ? p.endings : [];
    s.light = p.light || null;
    return s;
  }

  payload() {
    this.state.spare = this.player.spare;
    this.state.light = this.player.serialize();
    return JSON.parse(JSON.stringify(this.state));
  }

  async save(quiet) {
    const r = await this.cloud.save(this.payload());
    if (r.conflict) { this._askConflict(r); return; }
    if (!quiet) {
      this.ui.toast(r.where === "cloud" ? "記録しました（どの端末でも続けられます）" : "この端末に記録しました");
    }
  }

  _askConflict(r) {
    this.doPause((body) => {
      const p = document.createElement("p");
      p.className = "warn";
      p.textContent = "別の端末に、あとから保存された記録があります。どちらを残しますか。";
      body.appendChild(p);

      const mine = document.createElement("button");
      mine.className = "big";
      mine.textContent = "この端末の記録を残す";
      mine.onclick = async () => {
        await this.cloud.save(this.payload(), true);
        this.ui.toast("この端末の記録で上書きしました");
        this.resume();
      };
      body.appendChild(mine);

      const theirs = document.createElement("button");
      theirs.className = "ghost";
      theirs.textContent = "向こうの記録を読み込む";
      theirs.onclick = async () => {
        this.state = this._merge(r.theirs);
        this.player.restore(this.state.light);
        this.player.hasLight = Boolean(this.state.items.light);
        this.player.spare = this.state.spare | 0;
        this.cloud.rev = (r.user && r.user.rev) | 0;
        this.ui.closePause();
        await this.ui.fade(1, 0.5);
        await this.loadFloor(this.state.floor, this.state.lap, true);
        await this.ui.fade(0, 0.9);
        this.resume();
      };
      body.appendChild(theirs);
    });
  }

  /* ---------------- 階の読み込み ---------------- */

  async loadFloor(n, lap, silent) {
    const def = S.FLOORS[n - 1];
    this.state.floor = n;
    this.state.lap = lap | 0;

    B.disposeFloor(this.scene, this.floor);
    this.stalkers.clear();
    this.appar.hide();

    this.floor = B.buildFloor(this.scene, def, {
      lap: this.state.lap,
      canExit: Boolean(this.state.flags.hasNotebook),
    });
    this.def = def;
    this.wave=null;
    if(n===2&&!this.state.flags.hasNotebook)annex(this);

    // 開けたままにしていた扉を戻す
    this.usedInter = new Set(this.state.flags.used || []);

    this.player.place(this.floor.spawn, -Math.PI / 2);
    this.player.inUnit = false;

    // 追跡者
    const lapDef = this.floor.lapDef;
    const ecfg = def.entity;
    if (ecfg) {
      this.stalkers.spawn(ecfg, this.floor.len, lapDef ? lapDef.entities : 1);
    }

    // 部屋まわりの状態を初期化
    this.curRoom = null;
    this.slamDoor = null;
    this.slamT = 0;
    this.passT = 999;
    this.snd.roomToneOff();
    this.snd.waterOff();

    if (this.state.flags.chase && !this.state.flags.cleared) this._spawnEscapePursuer(true);

    // 事件の時計
    this.floorTime = 0;
    if(!this.versus?.on && !this.state.flags.hasNotebook)this._prepareNearby(this.floor,this.player.pos);
    this.eventsDone = new Set();
    this.apparT = 8 + Math.random() * 12;
    this.apparCooldown = 10 + Math.random() * 10;
    this.lastLookYaw = this.player.yaw;
    this.turnLook = 0;
    this.whisperT = 14 + Math.random() * 18;
    this.gustT = 12 + Math.random() * 20;
    this.haunt.reset();
    this.dread.reset();
    this.popT = 10 + Math.random() * 18;
    this.dripT = 0;

    this.snd.buzzOff();
    if (!def.lightsOut) this.snd.buzzOn(def.flicker ? 0.045 : 0.022);

    if (!silent) {
      this.ui.floorTag(def.title);
    } else {
      this.ui.floorTag(def.title);
    }
    const introText = (lapDef && lapDef.intro) || def.intro;
    if (introText) this.ui.say(introText);
    if (lapDef && lapDef.say) this.ui.say(lapDef.say);
    if (def.stairHint && this._stairBlocked()) this.ui.say(def.stairHint);
  }

  _warmInterior(f,door) {
    // Stage uploads independently of simulation and stop if the player moves on.
    const renderer=this.renderer, room=door.interior;
    const maps=new Set();
    room.traverse(o=>{
      const m=o.material;
      if(m?.map)maps.add(m.map);
      if(m?.normalMap)maps.add(m.normalMap);
    });
    const queue=[...maps];
    let shaders=true;
    const schedule=()=>window.requestIdleCallback
      ? requestIdleCallback(work,{timeout:120})
      : setTimeout(work,24);
    const work=()=>{
      if(f!==this.floor || door.built || this.versus?.on || this.state.flags.hasNotebook)return;
      if(shaders){
        shaders=false;
        renderer.compile(room,this.camera,this.scene);
      }else{
        const start=performance.now();
        while(queue.length){
          const map=queue.shift();
          if(map.image?.width && map.image.height)renderer.initTexture(map);
          if(performance.now()-start>=3)break;
        }
      }
      if(queue.length)schedule();
    };
    schedule();
  }

  _prepareNearby(f,pos) {
    if(this._pendingRoom || pos.z<0 || pos.x<0)return;
    let next=null, best=5;
    for(const d of f.doors){
      if(!d.prepare || d.built || d.interior)continue;
      const distance=Math.abs(d.dx-pos.x);
      if(distance<best){best=distance;next=d;}
    }
    if(!next)return;
    this._pendingRoom=next;
    const prepare=()=>{
      this._pendingRoom=null;
      if(f!==this.floor || next.built || this.versus?.on || this.state.flags.hasNotebook ||
         Math.abs(pos.x-next.dx)>5 || pos.z<0)return;
      next.prepare();
      this._warmInterior(f,next);
    };
    if(window.requestIdleCallback)requestIdleCallback(prepare,{timeout:240});
    else setTimeout(prepare,32);
  }

  _ensureEmergencyBattery() {
    const p = this.player, f = this.floor;
    if (this.versus || !f || !p.hasLight || p.battery > 0.001 || p.spare > 0) return;
    if (f.inter.some(it => it.emergency && !it.done)) return;
    const rooms = f.doors.filter(d => d.canEnter);
    if (!rooms.length) return;
    const room = rooms[Math.floor(Math.random() * rooms.length)];
    B.addEmergencyBattery(f, room);
    this.ui.say("この階のどこかの部屋に、交換用の電池がある。部屋の中を探そう。");
  }

  _stairBlocked() {
    const d = this.def;
    if (!d.stairLocked) return false;
    if (d.stairKey) return !this.state.items[d.stairKey];
    if (d.stairTask === "breaker") return !this.state.flags.breaker;
    return false;
  }

  /* ---------------- 主ループ ---------------- */

  _loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this._loop());

    // 画面の大きさが変わったのに resize が来なかったとき（裏で開かれていた等）の保険
    if (innerWidth !== this.viewWidth || innerHeight !== this.viewHeight) {
      if (innerWidth > 0 && innerHeight > 0) this._resize();
    }

    let dt = this.clock.getDelta();
    if (dt > 0.1) dt = 0.1;

    if (!this.paused && !this.ui.open) {
      this.state.seconds += dt;
      this.floorTime += dt;
      this._step(dt);
    } else {
      this.snd.backgroundOff();
    }

    this.renderer.render(this.scene, this.camera);
  }

  _step(dt) {
    const p = this.player;
    const f = this.floor;

    p.update(dt, f.col);

    // 住戸の出入り
    const rec = this.versus?.on ? null : this._insideUnit();
    // Keep the whole interior through the swing and while crossing the threshold.
    for(const door of f.doors){
      if(!door.built)continue;
      const atDoor=Math.abs(p.pos.x-door.dx)<.8&&p.pos.z<.18;
      door.interior.visible=door===rec||atDoor||(!rec&&(door.open||Math.abs(door.pivot.rotation.y)>.001));
      if(door.interior.visible)for(const wet of door.interior.wetDoors||[]){
        const inside=p.pos.x<wet.pivot.position.x && Math.abs(p.pos.z-wet.pivot.position.z-wet.width/2)<.89;
        wet.fixtures.visible=inside||wet.open||Math.abs(wet.pivot.rotation.y-wet.shut)>.001;
      }
    }
    p.inUnit = Boolean(rec);
    this.roomVisibility.intensity += ((rec ? 1.55 : 0) - this.roomVisibility.intensity) * Math.min(1, dt * 5);
    if(!rec && !this.versus?.on && !this.state.flags.hasNotebook)this._prepareNearby(f,p.pos);
    this._ensureEmergencyBattery();
    if (rec !== this.curRoom) {
      if (this.curRoom) this._roomExit();
      this.curRoom = rec;
      if (rec) this._roomEnter(rec);
    }

    if (p.inUnit) {
      // 廊下を、誰かが通っていく
      this.passT -= dt;
      if (this.passT <= 0) {
        this.passT = 40 + Math.random() * 32;
        this.snd.passBy();
        if (Math.random() < 0.55) this.ui.say("……廊下を、誰かが通った。");
      }
      // 風呂の向こうの水滴
      if (this.dripT > 0) {
        this.dripT -= dt;
        if (this.dripT <= 0) { this.snd.drip(); this.dripT = 4 + Math.random() * 7; }
      }
      // 扉がひとりでに閉まる
      if (this.slamT > 0) {
        this.slamT -= dt;
        if (this.slamT <= 0 && this.slamDoor && this.slamDoor.open) {
          const d = this.slamDoor;
          this.slamDoor = null;
          d.open = false;
          d.col = f.col.add(d.dx - B.D.DOOR_W / 2, B.D.CORR_Z0 - 0.1, d.dx + B.D.DOOR_W / 2, B.D.CORR_Z0 + 0.06, "door");
          this._swing(d, 0);
          const di = f.inter.find((i2) => i2.kind === "door" && i2.door === d);
          if (di) di.label = "開ける";
          this.snd.slam();
          this.ui.hit();
          this.ui.sayNow("——扉が、閉まった。");
        }
      }
    }

    if(!this.versus?.on){this._roomFx(dt);}

    // 懐中電灯
    const on = p.lightOn && p.hasLight && p.battery > 0;
    const weak = p.battery < 0.2 ? (0.55 + Math.sin(performance.now() * 0.02) * 0.15 * (0.2 - p.battery) * 5) : 1;
    this.torch.intensity += ((on ? 26 * weak : 0) - this.torch.intensity) * Math.min(1, dt * 12);
    this.torch.position.copy(this.camera.position);
    // 「それ」を照らす光。見ている方向から、ほぼ一定の弱さで当てる
    this.entityLight.position.copy(this.camera.position);
    this.entityLight.position.y += 0.9;
    this.entityLight.target.position.copy(this.torchTarget.position);
    this.entityLight.intensity = on ? 1.15 : 0.42;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.torchTarget.position.copy(this.camera.position).add(fwd.multiplyScalar(6));
    this.near.position.copy(this.camera.position);

    // 蛍光灯の明滅
    f.lights.forEach((L) => {
      if (L.dead && !L.flicker) return;
      if (L.flicker) {
        // 常時ちらつくと慣れてしまうため、長い静けさの後に二度だけ短く瞬かせる。
        if (L.flickerWait == null) L.flickerWait = 24 + Math.random() * 34;
        if (L.flickerBurst > 0) {
          L.flickerBurst -= dt;
          const on2 = Math.floor(L.flickerBurst * 22) % 2 === 0;
          L.light.intensity = on2 ? L.base * 0.82 : 0;
          L.tube.material.color.setHex(on2 ? 0xd8e6d8 : 0x121512);
          if (L.flickerBurst <= 0) {
            L.light.intensity = L.base; L.tube.material.color.setHex(0xd8e6d8);
            L.flickerWait = 32 + Math.random() * 48;
          }
        } else {
          L.flickerWait -= dt;
          if (L.flickerWait <= 0) { L.flickerBurst = 0.24 + Math.random() * 0.12; this.snd.tubePop(); }
        }
      }
    });

    // 鬼ごっこ中は、物語のしかけを止めて対戦の進行だけを回す
    if (this.versus && this.versus.on) {
      this.versus.update(dt);
      this._interact();
      delete this.ui.el.objective.dataset.progress;
      delete this.ui.el.objective.dataset.clue;
      this.ui.setObjective(this.versus.hint || "");
      this.ui.setBattery(p.battery, p.hasLight);
      this.ui.setStamina(p.stamina);
      this.ui.tickSub(dt);
      if (p.wantPause) { p.wantPause = false; this.doPause(); }
      return;
    }

    // 追跡者
    let out = { tension: 0, veryNear: 0, caught: false, spotted: false,
      hunting: false, nearestDistance: Infinity, nearPan: 0 };
    if (this.stalkers.active) out = this.stalkers.update(dt, p, f.col, this.snd);
    this.appar.update(dt, p);
    this.dread.update(dt, out);
    this.haunt.update(dt);

    if (out.spotted && !this._spotFlag) {
      this._spotFlag = true;
      // Ghost sightings are silent.
      this.ui.sayNow(S.CHASE_LINES[Math.floor(Math.random() * S.CHASE_LINES.length)]);
      this.ui.hit();
    }
    if (!out.spotted && this._spotFlag && out.tension < 0.3) this._spotFlag = false;

    const tension = Math.min(1, out.tension + (this.state.flags.chase ? 0.35 : 0));
    // 平常・警戒・追跡・目前を音響側で分け、無関係な環境音が恐怖場面へ重ならないようにする。
    this.snd.setThreat(tension, {
      hunting: Boolean(out.hunting),
      near: out.veryNear > 0.5,
      pan: out.nearPan || 0,
      closeApparition: this.appar.mesh.visible && this.appar.stopDistance <= 0.25,
      indoors: p.inUnit,
    });
    this.ui.setTension(tension);

    if (out.caught) { this._caught(); return; }

    // 事件
    this._events(dt);

    // 調べられるもの
    this._interact();

    this.ui.setBattery(p.battery, p.hasLight);
    this.ui.setStamina(p.stamina);
    trackGoal(this,dt);
    this.ui.tickSub(dt);

    // 帳面・ポーズ
    if (p.wantBook) { p.wantBook = false; this._openBook(); }
    if (p.wantPause) { p.wantPause = false; this.doPause(); }
  }

  // いま入っている住戸（入っていなければ null）
  _insideUnit() {
    const p = this.player.pos;
    if (p.z > -0.1) return null;
    for (const d of this.floor.doors) {
      if (!d.unitBounds) continue;
      const b = d.unitBounds;
      if (p.x > b.x0 && p.x < b.x1 && p.z < b.z0 && p.z > b.z1) return d;
    }
    return null;
  }

  /* ---------------- 部屋の中 ---------------- */

  // 扉を開けたとき
  // 演出用と追跡用が同時に見えると二体に見えるため、安全な時だけ本体と入れ替えて出す。
  _showApparition(x, z, sec, opt) {
    if (this.appar.mesh.visible || !this.dread.pacing.canScare) return false;
    let unsafe = false;
    this.stalkers.list.forEach((s) => {
      const dist = Math.hypot(s.x - this.player.pos.x, s.z - this.player.pos.z);
      if (s.state === "hunt" || s.awareness > 0.72 || dist < 4) unsafe = true;
    });
    if (unsafe) return false;
    this.stalkers.list.forEach((s) => {
      s.state = "gone";
      s.goneT = Math.max(s.goneT || 0, (sec || 1.4) + 2.5);
      s.mesh.visible = false;
    });
    this.appar.show(x, z, sec, opt);
    if (opt && opt.pose === "lean") this.snd.suddenTerror();
    return true;
  }

  _roomOpened(d) {
    if(d.echo){d.echo=false;this.snd.passBy();this.ui.sayNow("戸を開けた途端、足音が背後に移った。");}
    const room = d.room || {};
    const key = "note" + d.no + "_" + d.dx.toFixed(1);
    if (!this.usedInter.has(key)) {
      this.usedInter.add(key);
      const line = (d.unit && d.unit.note) || room.enter;
      if (line) this.ui.say(line);
    }

    // 扉の向こうからゆっくり寄る姿を混ぜ、廊下の端だけを待つ遊びにしない。
    const doorChance = this.state.floor === 4 ? 0.34 : 0.16;
    if (!d.peeked && Math.random() < doorChance && this.state.floor >= 2) {
      d.peeked = true;
      const b = d.unitBounds;
      if (b) {
        if (this._showApparition(d.dx + (Math.random() - 0.5) * 1.2, b.z1 + 1.0, 3.4, { mode: "approach", speed: 0.24 })) {
          this.snd.whisper(); this.ui.hit();
        }
      }
    }
  }

  // 部屋に入った／出た
  _roomEnter(d) {
    recordRoom(this);
    this.snd.roomToneOn();
    const room = d.room || {};
    if (room.scare === "water") {
      this.snd.waterOn(); this.dripT = 3 + Math.random() * 4;
      // 毎回声がすると仕掛けを待たれるため、水回りでも低確率に限って排水口から鳴らす。
      if (this.state.floor >= 2 && Math.random() < 0.22) {
        setTimeout(() => this.snd.sample("drain-voice", { vol: 0.27, pan: Math.random() < 0.5 ? -0.45 : 0.45, wet: 0.58 }), 1300);
      }
    }
    if (room.kind === "tv") this.snd.crtOn();

    // 廊下を誰かが通る音（部屋にいるあいだ）
    this.passT = 24 + Math.random() * 26;

    // 出たときに靴が増えている用の仕込み
    if (this.state.floor >= 2) this.haunt.armShoes();

    // まれに、扉がひとりでに閉まる
    if (!d.slammed && this.state.floor >= 2 && Math.random() < 0.07) {
      d.slammed = true;
      this.slamT = 2.6 + Math.random() * 3.4;
      this.slamDoor = d;
    }
  }

  _roomExit() {
    this.haunt.dropShoes(this.curRoom);
    this.snd.roomToneOff();
    this.snd.waterOff();
    this.snd.crtOff();
    this.dripT = 0;
    this.slamT = 0;
    this.slamDoor = null;
  }

  // 部屋の中の「調べる」に付いているしかけ
  _detailScare(it) {
    if (it.scare === "fridge" && it.fixture) {
      const f = it.fixture;
      f.open = !f.open;
      this._swingTo(f.pivot, f.open ? f.opened : 0);
      f.inside.visible = f.open;
      it.label = f.open ? "冷蔵庫を閉める" : "冷蔵庫を開ける";
      if (f.open) {
        this.snd.doorOpen();
        // 空の冷蔵庫から毎回鳴らすと警報になるので、ときどき内側から三度だけ返事をさせる。
        if (Math.random() < 0.38) setTimeout(() => this.snd.sample("fridge-knocks", { vol: 0.38, wet: 0.42 }), 520);
      } else this.snd.doorShut();
      return;
    }
    // まず、触ったものの音
    const kind = this.curRoom && this.curRoom.room ? this.curRoom.room.kind : "";
    if (kind === "boxes" || kind === "storage" || kind === "office" || kind === "child" || kind === "kitchen") this.snd.drawer();
    else if (kind === "trash" || kind === "futon") this.snd.rustle();
    else if (kind === "bath") this.snd.drip();
    else if (kind === "mirrors") this.snd.mirrorRing();
    else if (kind === "letter") this.snd.paper();
    else this.snd.woodTouch();

    const s = it.scare;
    if (!s) return;
    if (s === "bulge") {
      const f = this.floor.fx.find((k) => k.kind === "bulge" && !k.done);
      if (f) { f.done = true; f.deflate = 0.001; }
      this.snd.whisper();
    } else if (s === "water") {
      this.snd.waterOff();
      this.snd.thud(true);
    } else if (s === "portrait") {
      this.snd.whisper();
      this.ui.hit();
    } else if (s === "eyes") {
      const f = this.floor.fx.find((k) => k.kind === "eyes");
      if (f) f.mesh.visible = false;
      this.snd.whisper();
      this.ui.hit();
    } else if (s === "turned") {
      const f = this.floor.fx.find((k) => k.kind === "turned");
      if (f) f.dolls.forEach((g2) => { g2.rotation.y = 0; });
      // The visual reveal has no sting.
      this.ui.hit();
    } else if (s === "mirror") {
      const f = this.floor.fx.filter(k => k.kind === "mirror").sort((a,b) => Math.hypot(a.x-it.x,a.z-it.z)-Math.hypot(b.x-it.x,b.z-it.z))[0];
      if (f) { f.ph = 0.0001; f.t = 14 + Math.random() * 14; this.snd.suddenTerror(); }
      this.snd.whisper();
    } else if (s === "static") {
      const f = this.floor.fx.find((k) => k.kind === "static");
      if (f) f.burst = 1.6;
      this.snd.whisper();
    } else if (s === "shape" || s === "scribble" || s === "warm") {
      this.snd.whisper();
    }
  }

  // 部屋のしかけを、毎フレーム少しずつ動かす
  _roomFx(dt) {
    const fx = this.floor.fx;
    if (!fx || !fx.length) return;
    const p = this.player.pos;
    const fwd = this.player.forward();

    for (const f of fx) {
      const dx = (f.x == null ? 0 : f.x) - p.x;
      const dz = (f.z == null ? 0 : f.z) - p.z;
      const dist = Math.hypot(dx, dz);
      const facing = dist < 0.01 ? 1 : (dx / dist) * fwd.x + (dz / dist) * fwd.z;

      if (f.kind === "mirror") {
        if(f.unit && f.unit!==this.curRoom)continue;
        // A closed partition blocks the mirror on the hall side only.
        if(f.wetDoor && !f.wetDoor.open && p.x>f.wetDoor.pivot.position.x)continue;
        if(!this.mirrorFigures && (dist>5.5 || facing<.3))continue;
        if (!this.mirrorFigures) {
          this.mirrorFigures = new MirrorFigures(this.renderer, B.buildEntity(),true);
        }
        if (this._mirrorFrame == null || this.state.seconds - this._mirrorFrame > .12) { this.mirrorFigures.render(this.state.seconds); this._mirrorFrame = this.state.seconds; }
        this.mirrorFigures.apply(f, this.player, this.scene, this.camera);
        // 見ているあいだに、うしろへ何かが立つ
        if (f.ph != null && f.ph > 0) {
          f.ph += dt / 1.6;
          const k = Math.min(1, f.ph);
          // 専用画像の目と口が曇りに負けない濃さまで出し、見間違いでは済まない一瞬にする。
          f.mesh.material.opacity = Math.sin(Math.PI * k) * 0.9;
          if (f.ph >= 1) { f.ph = 0; f.mesh.material.opacity = 0; }
        } else if ((!f.unit || f.unit===this.curRoom) && dist < 5 && facing > 0.55 && this.player.inUnit) {
          f.t -= dt;
          if (f.t <= 0) {
            f.ph = 0.0001;
            f.t = 16 + Math.random() * 20;
            this.snd.suddenTerror();
            this.snd.whisper();
          }
        }
      } else if (f.kind === "static") {
        f.t = (f.t || 0) + dt;
        if (f.t > 0.07) {
          f.t = 0;
          f.i = ((f.i || 0) + 1) % 4;
          f.mesh.material.map = TX.tvStatic(f.i);
          f.mesh.material.needsUpdate = true;
        }
        const b = f.burst > 0 ? (f.burst -= dt, 3.4) : 1;
        f.light.intensity = (1.6 + Math.random() * 1.4) * b;
      } else if (f.kind === "eyes") {
        // 近づくと、いなくなる
        if (dist < 2.0 && f.mesh.visible) {
          f.mesh.visible = false;
          this.snd.whisper();
        }
      } else if (f.kind === "turned") {
        // 見ていないあいだに、一つずつこちらを向く
        if (this.player.inUnit && dist < 6) {
          if (facing < 0.2) {
            f.t = (f.t || 0) + dt;
            if (f.t > 2.4) {
              f.t = 0;
              const still = f.dolls.filter((g2) => Math.abs(g2.rotation.y) > 0.1);
              if (still.length) still[Math.floor(Math.random() * still.length)].rotation.y = 0;
            }
          } else f.t = 0;
        }
      } else if (f.kind === "bulge") {
        if (f.deflate != null) {
          f.deflate = Math.min(1, f.deflate + dt * 1.6);
          const k = 1 - f.deflate;
          f.mesh.scale.y = 0.42 * Math.max(0.04, k);
          f.mesh.position.y = f.y0 * Math.max(0.15, k);
        } else if (this.player.inUnit && dist < 4) {
          // ゆっくり上下する（息をしているように）
          f.mesh.position.y = f.y0 + Math.sin(performance.now() * 0.0011) * 0.012;
        }
      } else if (f.kind === "sink") {
        if (this.player.inUnit && dist < 5 && facing < 0.3) {
          f.mesh.position.y = Math.max(0.34, f.mesh.position.y - dt * 0.05);
        }
      } else if (f.kind === "cord") {
        // そばを通ると、引き紐が揺れる。誰もいなくても、ときどき揺れる
        if (dist < 1.4 && this.player.moving) f.sway = 1;
        else if (this.player.inUnit && dist < 5 && Math.random() < 0.0006) f.sway = 0.7;
        if (f.sway > 0.001) {
          f.sway *= Math.pow(0.55, dt);
          const a = Math.sin(performance.now() * 0.006) * 0.28 * f.sway;
          f.mesh.rotation.z = a;
          // The pull and cord share a hinge on the light fixture.
        }
      } else if (f.kind === "water") {
        // 近づくと、音が止まる
        if (dist < 1.8) this.snd.waterOff();
      }
    }
  }

  /* ---------------- 出来事 ---------------- */

  _events(dt) {
    hauntFloor(this,dt);
    const def = this.def;
    (def.events || []).forEach((e, i) => {
      if (this.eventsDone.has(i)) return;
      if (this.floorTime < e.at) return;

      this.eventsDone.add(i);
      if (e.sound === "thud") this.snd.thud(true);
      if (e.sound === "doorShut") this.snd.doorShut();
      if (e.sound === "whisper") this.snd.whisper();
      if (e.say) this.ui.say(e.say);
    });

    // 短時間に大きく振り向いた時だけ背後の出現を抽選し、何度も連発しない。
    this.apparCooldown = Math.max(0, (this.apparCooldown || 0) - dt);
    let turn = this.player.yaw - this.lastLookYaw;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    this.lastLookYaw = this.player.yaw;
    this.turnLook = Math.max(0, (this.turnLook || 0) - dt * 1.5) + Math.abs(turn);
    if (this.turnLook > 2.25 && this.apparCooldown <= 0 && !this.player.inUnit && def.n >= 3) {
      const f = this.player.forward();
      const x = this.player.pos.x + f.x * 0.48;
      const z = this.player.pos.z + f.z * 0.48;
      // 顔そのものが模型の中心より前へ張り出すため、中心を少し離しても表面は旧版より近く見える。
      if (this._showApparition(x, z, 4.2,
        { mode: "approach", speed: 0.16, stopDistance: 0.40, scale: 1.55, pose: "lean" })) {
        // 音は _showApparition の出現成功時に一度だけ鳴らす。
        this.ui.hit();
        this.apparCooldown = 28 + Math.random() * 24;
      }
      this.turnLook = 0;
    }

    // 出現場所を端・途中・目前に分け、毎回同じ予告にならないようにする。
    if (this.stalkers.active || def.n >= 3) {
      this.apparT -= dt;
      if (this.apparT <= 0) {
        this.apparT = 28 + Math.random() * 32;
        if (!this.player.inUnit) {
          const p = this.player.pos, f = this.player.forward();
          const roll = Math.random();
          let shown = false;
          if (roll < 0.24) {
            // 短い飛び出しは添付参考のように背景がほぼ消える距離で顔を見せる。
            shown = this._showApparition(p.x + f.x * 0.48, p.z + f.z * 0.48, 1.45,
              { mode: "approach", speed: 0.9, stopDistance: 0.40, scale: 1.55, pose: "lean" });
            if (shown) this.ui.hit();
          } else if (roll < 0.72) {
            const x = Math.max(0.9, Math.min(this.floor.len - 0.9, p.x + f.x * 3.8));
            shown = this._showApparition(x, p.z + f.z * 3.2, 4.8, { mode: "approach", speed: 0.38 });
            if (shown) this.snd.whisper();
          } else {
            const far = p.x < this.floor.len / 2 ? this.floor.len - 1.2 : 1.2;
            if (Math.abs(far - p.x) > 8) shown = this._showApparition(far, null, 1.0 + Math.random() * 0.7);
            if (shown) this.snd.whisper();
          }
        }
      }
    }

    // 外廊下を抜ける風
    this.gustT -= dt;
    if (this.gustT <= 0) {
      this.gustT = 28 + Math.random() * 40;
      if (!this.player.inUnit) this.snd.gust();
    }
    // 切れかけの蛍光灯が、ときどき鳴る
    if (def.flicker) {
      this.popT -= dt;
      if (this.popT <= 0) { this.popT = 14 + Math.random() * 26; this.snd.tubePop(); }
    }

    this.whisperT -= dt;
    if (this.whisperT <= 0) {
      this.whisperT = 26 + Math.random() * 40;
      if (def.n >= 2) {
        this.snd.whisper();
        if (Math.random() < 0.5) this.ui.say(S.WHISPERS[Math.floor(Math.random() * S.WHISPERS.length)]);
      }
    }
  }

  /* ---------------- 調べる ---------------- */

  _nearest() {
    const p = this.player.pos;
    const fwd = this.player.forward();
    let best = null, bestScore = -1;
    for (const it of this.floor.inter) {
      if (it.done) continue;
      const dx = it.x - p.x, dz = it.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const dot = d < 0.01 ? 1 : (dx / d) * fwd.x + (dz / d) * fwd.z;
      if (dot < 0.15) continue;
      // 拾うもの・読むものは、ただの「調べる」より先に拾わせる
      const pri = it.kind === "detail" ? -0.5 : 0;
      const score = dot * 2 - d * 0.3 + pri;
      if (score > bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  _interact() {
    const it = this._nearest();
    this.ui.setPrompt(it ? it.label : "");
    if (!this.player.wantInteract) return;
    this.player.wantInteract = false;
    if (!it) return;
    this._doInteract(it);
  }

  async _doInteract(it) {
    const p = this.player;

    if(this.versus?.on && ['up','down','exit'].includes(it.kind)){
      if(it.kind==='up'||it.kind==='down')await this.versus.travel(it.kind==='up'?1:-1);
      else this.ui.sayNow(this.versus.keys.filter(k=>k.by).length>=3?'外へ出る':'鍵を三本あつめて、階段室から出る。走れば聞かれる。');
      return;
    }
    if(["seam","letter","rewind"].includes(it.kind)){investigate(this,it);return;}
    if (it.kind === "door") {
      const d = it.door;
      if (!d.canEnter) {
        this.snd.locked();
        this.ui.sayNow(d.no === 404 ? "……四〇四号室。名前の札が、無い。" : "鍵がかかっている。人の気配もない。");
        return;
      }
      // 準備済みの部屋を有効化。先に開けた場合はここで生成する。
      if (!d.built && d.build) {
        const firstNew = this.floor.inter.length;
        d.build();
        // 住戸は扉を開けた時に生成されるため、保存済みの持ち物は生成直後に隠さないと再び置かれて見える。
        this.floor.inter.slice(firstNew).forEach((entry) => {
          if (entry.kind === "item" && !entry.emergency && this.state.items[entry.id]) {
            entry.done = true;
            if (entry.prop) entry.prop.visible = false;
          }
        });
      }

      d.open = !d.open;
      if (d.open) {
        this.snd.doorOpen();
        this.floor.col.remove(d.col);
        this._swing(d, -1.95);
        it.label = "閉める";
        this._roomOpened(d);
      } else {
        this.snd.doorShut();
        d.col = this.floor.col.add(d.dx - B.D.DOOR_W / 2, B.D.CORR_Z0 - 0.1, d.dx + B.D.DOOR_W / 2, B.D.CORR_Z0 + 0.06, "door");
        this._swing(d, 0);
        it.label = "開ける";
      }
      return;
    }

    if (it.kind === "sdoor") {
      const s = it.door || it.sdoor;
      s.open = !s.open;
      if (s.open) {
        this.snd.doorOpen();
        if (s.col) { this.floor.col.remove(s.col); s.col = null; }
        this._swingTo(s.pivot, s.opened);
        it.label = "扉を閉める";
      } else {
        this.snd.doorShut();
        s.col = this.floor.col.add(B.D.STAIR_X1 - 0.06, s.cz - 0.9, B.D.STAIR_X1 + 0.06, s.cz + 0.1, "sdoor");
        this._swingTo(s.pivot, s.shut);
        it.label = "扉を開ける";
      }
      return;
    }

    if (it.kind === "fixtureDoor") {
      const d = it.door;
      d.open = !d.open;
      if (d.open) {
        this.snd.doorOpen();
        if (d.col) { this.floor.col.remove(d.col); d.col = null; }
        this._swingTo(d.pivot, d.opened);
        it.label = it.label.replace("開ける", "閉める");
      } else {
        this.snd.doorShut();
        const p2 = d.pivot.position;
        d.col = this.floor.col.add(p2.x - 0.05, p2.z, p2.x + 0.05, p2.z + d.width, "fixtureDoor");
        this._swingTo(d.pivot, d.shut);
        it.label = it.label.replace("閉める", "開ける");
      }
      return;
    }

    if (it.kind === "detail") {
      if (!it.repeat) it.done = true;
      this.ui.sayNow(it.say);
      this._detailScare(it);
      return;
    }

    if (it.kind === "memo" || it.kind === "goal") {
      it.done = true;
      if (it.prop) it.prop.visible = false;
      if (this.state.memos.indexOf(it.id) < 0) this.state.memos.push(it.id);
      if (it.id === "m5") this.state.flags.loopBroken = true;
      recordRoom(this,"memo",it.id);
      this.ui.showMemo(it.id);
      if(it.id==="m2"&&!this.state.flags.annex)this.ui.sayNow("封筒の折り目に、二階の廊下の突き当たりを示す矢印がある。",7);
      // 読んでいる最中にだけ鉛筆音を重ね、文章を書いた存在がまだ近くにいる印象を残す。
      if (this.state.floor >= 2 && Math.random() < 0.34) {
        setTimeout(() => this.snd.sample("pencil-writing", { vol: 0.24, pan: Math.random() < 0.5 ? -0.65 : 0.65, wet: 0.35 }), 650);
      }
      if (it.kind === "goal") {
        this.state.flags.hasNotebook = true;
        this._pendingChase = true;
      }
      this.save(true);
      return;
    }

    if (it.kind === "item") {
      it.done = true;
      if (it.prop) it.prop.visible = false;
      const info = S.ITEMS[it.id];
      if (it.id === "battery") {
        p.spare += 1;
        this.state.items.battery = true;
      } else {
        this.state.items[it.id] = true;
      }
      if (it.id === "light" || it.id === "spareLight") {
        this.state.items.light = true;
        if (it.id === "spareLight") p.battery = 1;
        p.hasLight = true;
        p.lightOn = true;
        this.snd.click();
      }
      this.state.spare = p.spare;
      this.snd.pickup();
      recordRoom(this,"item",it.id);
      this.ui.showItem(it.id, p.spare);
      // 説明文だけでは取得できたか分かりにくいため、品名と完了を最初にはっきり表示する。
      this.ui.sayNow((info ? info.name : "品物") + "を取りました。");
      if (it.note) this.ui.say(it.note);
      if (info) this.ui.say(info.say);
      this.save(true);
      return;
    }

    if (it.kind === "breaker") {
      if (this.state.flags.breaker) { this.ui.sayNow("もう入れてある。"); return; }
      this.state.flags.breaker = true;
      it.label = "調べる";
      this.snd.switchFlip();
      setTimeout(() => {
        this.snd.thud(false);
        this.snd.buzzOn(0.05);
        this.floor.lights.forEach((L) => { L.dead = false; L.flicker = false; L.light.intensity = L.base * 0.8; L.tube.material.color.setHex(0xd8e6d8); });
        const st = this.floor.stair;
        if (st && st.bulbLight) { st.bulbLight.intensity = 6; st.bulb.material.color.setHex(0xffe6b0); }
        this.ui.sayNow("階段室に、明かりがついた。");
        // 音と光に、向こうも気づく
        this.stalkers.list.forEach((s) => { s.awareness = Math.min(1, s.awareness + 0.75); s.spawnDelay = 0; s.mesh.visible = true; });
      }, 700);
      this.save(true);
      return;
    }

    if (it.kind === "up") {
      if (this._stairBlocked()) {
        this.snd.locked();
        this.ui.sayNow(this.def.stairHint || "上れない。");
        this.ui.say("——" + S.currentGoal(this.state).now + "。（休 → こまったときは、で詳しく）");
        return;
      }
      await this._goUp();
      return;
    }

    if (it.kind === "down") {
      await this._goDown();
      return;
    }

    if (it.kind === "exit") {
      if (this.state.flags.hasNotebook) { await this._escape(); return; }
      this.snd.locked();
      this.ui.sayNow("……まだ帰れない。");
      return;
    }
  }

  _swing(d, rad) { this._swingTo(d.pivot, rad); }

  _swingTo(pivot, rad) {
    const d = { pivot }, to = rad;
    const from = d.pivot.rotation.y;
    const t0 = performance.now();
    const dur = 620;
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      d.pivot.rotation.y = from + (to - from) * e;
      if (k < 1) requestAnimationFrame(tick);
    };
    tick();
  }

  /* ---------------- 階の移動 ---------------- */

  async _goUp() {
    const n = this.state.floor;
    this.paused = true;
    this.snd.backgroundOff();
    await this._stairWalk(true);

    // 四階のループ（母の手紙を読むまで、上っても四階に出る）
    if (n === 4 && !this.state.flags.loopBroken) {
      const lap = this.state.lap;
      if (lap < 2) {
        await this.loadFloor(4, lap + 1);
      } else {
        await this.loadFloor(4, 2);
        this.ui.say("……まだ、上に行かせてもらえない。");
      }
    } else {
      await this.loadFloor(Math.min(5, n + 1), 0);
    }

    await this.ui.fade(0, 1.1);
    this.paused = false;
    this.save(true);
  }

  async _goDown() {
    const n = this.state.floor;
    this.paused = true;
    this.snd.backgroundOff();
    await this._stairWalk(false);
    await this.loadFloor(Math.max(1, n - 1), 0);
    await this.ui.fade(0, 1.1);
    this.paused = false;
    this.save(true);
  }

  async _stairWalk(up) {
    await this.ui.fade(1, 0.75);
    this.snd.breathOff();
    this.snd.setTension(0);
    const n = 8 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      this.snd.stepStair();
      await new Promise((r) => setTimeout(r, up ? 190 : 165));
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  /* ---------------- 終盤 ---------------- */

  _startChase() {
    this.state.flags.chase = true;
    // Begin the chase without an appearance sting.
    this.floor.lights.forEach((L) => { L.light.intensity = 0; L.dead = true; L.flicker = false; L.tube.material.color.setHex(0x121512); });
    this.snd.buzzOff();
    this.ui.sayNow("——廊下の灯りが、いっせいに落ちた。");
    this.ui.say("階段まで。振り返るな。");
    this._spawnEscapePursuer(false);
  }

  _spawnEscapePursuer(fromStairs) {
    const stair=this.floor.stair;
    this.stalkers.spawn({escape:true,fromStairs,landingX:this.floor.spawn.x,landingZ:this.floor.spawn.z},this.floor.len,1);
    const s=this.stalkers.list[0];
    if(fromStairs){const up=this.floor.inter.find(it=>it.kind==="up");s.x=up.x;s.z=up.z;s.escapeDelay=3.5;}
    else {s.x=Math.min(this.floor.len-1.5,Math.max(8,this.player.pos.x+7));s.z=1.25;s.escapeDelay=2.5;}
    s.mesh.position.set(s.x,fromStairs?1.5:0,s.z);s.mesh.visible=true;s.state="hunt";
  }
  async _escape() {
    this.paused = true;
    this.snd.backgroundOff();
    this.snd.allOff();
    await this.ui.fade(1, 1.0);
    this.running = false;
    this.state.flags.cleared = true;

    const end = outcome(this.state);
    if (this.state.endings.indexOf(end.id) < 0) this.state.endings.push(end.id);
    await this.save(true);
    await this._showEnding(end);
  }

  async _caught() {
    if (this._ending) return;
    this._ending = true;
    this.running = false;
    this.snd.stinger("caught");
    this.ui.hit();
    this.snd.allOff();
    this.player.unlock();
    await this.ui.fade(1, 1.4);

    const end = S.ENDINGS.caught;
    if (this.state.endings.indexOf(end.id) < 0) this.state.endings.push(end.id);
    // 捕まっても記録は残す（同じ階からやり直せます）
    this.state.flags.chase = false;
    await this.save(true);
    await this._showEnding(end, true);
  }

  async _showEnding(end, retry) {
    this.ui.closeAll();
    await this.ui.showEnding(end, {
      memos: this.state.memos.length,
      time: fmtTime(this.state.seconds),
    }, async () => {
      this.ui.closeEnding();
      this._ending = false;
      if (retry) {
        // その階のはじめから
        await this.ui.fade(1, 0.4);
        await this.loadFloor(this.state.floor, this.state.lap, true);
        await this.ui.fade(0, 1.2);
        this.running = true;
        this.paused = false;
        this.clock.getDelta();
        this.snd.ambienceOn();
        this._loop();
      } else if (this.onFinish) {
        this.onFinish();
      }
    });
  }

  /* ---------------- 鬼ごっこ ---------------- */

  async startVersus(versus, floorNo, oniSlot, keys) {
    this.versus = versus;
    this.snd.setMenuMusic(false);
    this.snd.unlock();
    this.snd.ambienceOn();
    this.ui.closeAll();
    await this.ui.fade(1, 0.4);
    await versus.start(floorNo, oniSlot, keys);
    await this.ui.fade(0, 1.0);
    this.running = true;
    this.paused = false;
    this.player.frozen = false;
    this.clock.getDelta();
    this._loop();
  }

  endVersus() {
    if (!this.versus) return;
    this.versus.stop();
    this.versus = null;
    this.ui.setVersus("");
    this.player.frozen = false;
  }

  /* ---------------- 帳面・ポーズ ---------------- */

  _openBook() {
    this.snd.backgroundOff();
    this.player.unlock();
    this.ui.showBook({
      items: this.state.items, spare: this.player.spare, memos: this.state.memos,
      survey:this.versus?.on?null:(this.state.flags.survey||{}), floor:this.state.floor, room:this.curRoom?.no,
      rooms:this.floor.doors.filter(d=>d.canEnter).map(d=>d.no),goal:S.currentGoal(this.state).now,
    }, this.touch);
  }

  // custom を渡すと、小休止の中身を差し替えます（アカウント設定・確認など）
  doPause(custom) {
    this.paused = true;
    this.snd.backgroundOff();
    this.player.unlock();
    this.snd.breathOff();

    this.ui.showPause((body) => {
      if (custom) { custom(body); return; }

      const who = document.createElement("p");
      who.className = "dim";
      who.textContent = this.cloud.signedIn
        ? "ログイン中：" + this.cloud.display + (this.cloud.user.hasMail ? "（" + this.cloud.user.mail + "）" : "")
        : "この端末だけに記録しています";
      body.appendChild(who);

      const stat = document.createElement("p");
      stat.className = "dim";
      stat.textContent = S.FLOORS[this.state.floor - 1].title + "　／　見つけたもの " + this.state.memos.length + " / " + S.MEMO_ORDER.length + "　／　" + fmtTime(this.state.seconds);
      body.appendChild(stat);

      // いま何をすればいいか。ここで詰まらせない
      const goal = document.createElement("p");
      goal.className = "goalnow";
      goal.textContent = "▸ " + S.currentGoal(this.state).now;
      body.appendChild(goal);

      const mk = (label, cls, fn) => {
        const b = document.createElement("button");
        b.className = cls;
        b.textContent = label;
        b.onclick = () => { this.snd.ui(); fn(b); };
        body.appendChild(b);
        return b;
      };

      body.prepend(goal);
      mk("つづける", "big", () => this.resume());

      // 鬼ごっこ中は、記録も物語も関係ない
      if (this.versus && this.versus.on) {
        who.remove();stat.remove();goal.remove();
        mk("鬼ごっこをやめる", "danger", () => { if (this.onQuitVersus) this.onQuitVersus(); });
        mk("音のたしかめ", "ghost", () => this._soundPanel());
        return;
      }

      const saveButton=mk("いま記録する", "ghost", async (b) => {
        b.disabled = true; b.textContent = "記録しています…";
        await this.save();
        b.disabled = false; b.textContent = "いま記録する";
      });
      mk("こまったときは（やり方とヒント）", "ghost", () => this._hintPanel());
      mk("持ち物とメモ", "ghost", () => { this.ui.closePause(); this._openBook(); });
      const soundButton=mk("音のたしかめ", "ghost", () => this._soundPanel());
      mk("友達と遊ぶ（鬼ごっこ）", "ghost", () => { this.ui.closePause(); if (this.onWantVersus) this.onWantVersus(); });

      // 音・操作
      const opt = document.createElement("div");
      opt.className = "opts";
      body.appendChild(opt);

      const chk = (label, val, fn) => {
        const l = document.createElement("label");
        l.className = "chk";
        const i = document.createElement("input");
        i.type = "checkbox"; i.checked = val;
        i.onchange = () => fn(i.checked);
        l.appendChild(i);
        l.appendChild(document.createTextNode(label));
        opt.appendChild(l);
      };
      chk("音を消す", this.snd.muted, (v) => this.snd.setMuted(v));
      chk("上下の視点を反転", this.player.invertY, (v) => { this.player.invertY = v; this.player.saveControls(); });

      const vol = document.createElement("label");
      vol.className = "rng";
      vol.innerHTML = "<span>音の大きさ</span>";
      const vi = document.createElement("input");
      vi.type = "range"; vi.min = "0"; vi.max = "100";
      vi.value = String(Math.round((this.snd.volume == null ? 1 : this.snd.volume) * 100));
      vi.oninput = () => this.snd.setVolume(Number(vi.value) / 100);
      vi.onchange = () => this.snd.step("walk", true);
      vol.appendChild(vi);
      opt.appendChild(vol);

      const sens = document.createElement("label");
      sens.className = "rng";
      sens.innerHTML = "<span>視点の速さ</span>";
      const ri = document.createElement("input");
      ri.type = "range"; ri.min = "40"; ri.max = "260"; ri.value = String(Math.round((this.touch ? this.player.sensTouch / 0.0042 : this.player.sensPC / 0.0022) * 100));
      ri.oninput = () => {
        const k = Number(ri.value) / 100;
        this.player.sensPC = 0.0022 * k;
        this.player.sensTouch = 0.0042 * k;
        this.player.saveControls();
      };
      sens.appendChild(ri);
      opt.appendChild(sens);

      group(body,word(7),opt,soundButton);
      const accountStart=body.lastElementChild;

      if (this.cloud.signedIn) {
        mk("アカウントの設定", "ghost", () => this._accountPanel());
        mk("ログアウト", "ghost", () => {
          this.cloud.signOut();
          this.ui.toast("ログアウトしました。この端末の記録は残ります。");
          this.ui.closePause();
          this.doPause();
        });
      } else {
        mk("ログインして、どの端末でも続ける", "ghost", () => {
          if (this.onWantLogin) this.onWantLogin();
        });
      }

      mk("最初からやり直す", "danger", () => {
        this.doPause((b2) => {
          const p = document.createElement("p");
          p.className = "warn";
          p.textContent = "いまの記録を消して、最初からやり直しますか。";
          b2.appendChild(p);
          const yes = document.createElement("button");
          yes.className = "danger"; yes.textContent = "消してやり直す";
          yes.onclick = async () => {
            const previous=this.state;
            this.state = this._fresh();
            newNight(this.state,previous);this.goalKey=null;this._pendingChase=false;
            this.player.hasLight = false; this.player.lightOn = false;
            this.player.battery = 1; this.player.spare = 0;
            await this.cloud.save(this.payload(), true);
            this.ui.closePause();
            await this.ui.fade(1, 0.4);
            await this.loadFloor(1, 0, true);
            await this.ui.fade(0, 1.2);
            this.resume();
          };
          b2.appendChild(yes);
          const no = document.createElement("button");
          no.className = "ghost"; no.textContent = "やめる";
          no.onclick = () => { this.ui.closePause(); this.doPause(); };
          b2.appendChild(no);
        });
      });
      const actions=Array.from(body.children).slice(Array.from(body.children).indexOf(accountStart)+1);
      group(body,word(8),who,saveButton,...actions);
    });
  }

  // 詰まったときの手がかり
  _hintPanel() {
    this.doPause((body) => {
      const goal = S.currentGoal(this.state);

      const t = document.createElement("h3");
      t.textContent = "いま、どうすれば";
      body.appendChild(t);

      const now = document.createElement("p");
      now.className = "goalnow";
      now.textContent = "▸ " + goal.now;
      body.appendChild(now);

      const box = document.createElement("div");
      box.className = "hintbox";
      goal.lines.forEach((l) => {
        const p = document.createElement("p");
        p.textContent = l;
        if (!l) p.className = "gap";
        box.appendChild(p);
      });
      body.appendChild(box);

      const t2 = document.createElement("h3");
      t2.textContent = "「それ」から逃げるには";
      body.appendChild(t2);

      const list = document.createElement("div");
      list.className = "survlist";
      S.SURVIVAL.forEach(([head, detail]) => {
        const d = document.createElement("div");
        d.className = "survrow";
        const h = document.createElement("b");
        h.textContent = head;
        const p = document.createElement("span");
        p.textContent = detail;
        d.appendChild(h); d.appendChild(p);
        list.appendChild(d);
      });
      body.appendChild(list);

      const hr = document.createElement("hr");
      body.appendChild(hr);
      const back = document.createElement("button");
      back.className = "big";
      back.textContent = "戻る";
      back.onclick = () => { this.snd.ui(); this.ui.closePause(); this.doPause(); };
      body.appendChild(back);
    });
  }

  // 効果音をひとつずつ鳴らして確かめる
  _soundPanel() {
    this.doPause((body) => {
      const t = document.createElement("h3");
      t.textContent = "音のたしかめ";
      body.appendChild(t);

      const p = document.createElement("p");
      p.className = "dim";
      p.textContent = "このゲームの音は、録音ではなく、その場で作っています。押すと鳴ります。";
      body.appendChild(p);

      if (!this.snd.ready) {
        const w = document.createElement("p");
        w.className = "warn";
        w.textContent = "まだ音を出せていません。いちど画面をさわってから、もう一度開いてください。";
        body.appendChild(w);
      }

      const vol = document.createElement("label");
      vol.className = "rng";
      vol.innerHTML = "<span>音の大きさ</span>";
      const vi = document.createElement("input");
      vi.type = "range"; vi.min = "0"; vi.max = "100";
      vi.value = String(Math.round((this.snd.volume == null ? 1 : this.snd.volume) * 100));
      vi.oninput = () => this.snd.setVolume(Number(vi.value) / 100);
      vol.appendChild(vi);
      body.appendChild(vol);

      const grid = document.createElement("div");
      grid.className = "sfxlist";
      this.snd.catalog().forEach(([name, play]) => {
        const b = document.createElement("button");
        b.className = "sfx";
        b.textContent = name;
        b.onclick = () => { this.snd.unlock(); play(); };
        grid.appendChild(b);
      });
      body.appendChild(grid);

      const note = document.createElement("p");
      note.className = "dim";
      note.textContent = "音が出ないときは、端末の音量と、iPhone のマナーモード（消音スイッチ）を確かめてください。";
      body.appendChild(note);

      const hr = document.createElement("hr");
      body.appendChild(hr);
      const back = document.createElement("button");
      back.className = "big";
      back.textContent = "戻る";
      back.onclick = () => { this.snd.ui(); this.ui.closePause(); this.doPause(); };
      body.appendChild(back);
    });
  }

  _accountPanel() {
    this.doPause((body) => {
      const u = this.cloud.user;
      const t = document.createElement("h3");
      t.textContent = "アカウントの設定";
      body.appendChild(t);

      const info = document.createElement("p");
      info.className = "dim";
      info.textContent = "名前：" + u.display + "　／　メール：" + (u.hasMail ? u.mail : "登録なし");
      body.appendChild(info);

      const note = document.createElement("p");
      note.className = "dim";
      note.textContent = "メールアドレスを登録しておくと、名前を忘れてもログインできます。登録しないままでも、ずっと遊べます。";
      body.appendChild(note);

      const field = (labelText, type, ph) => {
        const l = document.createElement("label");
        l.className = "fld";
        const s = document.createElement("span");
        s.textContent = labelText;
        const i = document.createElement("input");
        i.type = type; i.placeholder = ph || "";
        if (type === "password") i.autocomplete = "current-password";
        l.appendChild(s); l.appendChild(i);
        body.appendChild(l);
        return i;
      };

      const pw = field("いまの合言葉", "password", "確認のため必要です");
      const mail = field("メールアドレス", "email", u.hasMail ? "変更するときだけ入力" : "登録するときだけ入力");
      const npw = field("新しい合言葉", "password", "変えるときだけ入力");

      const msg = document.createElement("p");
      msg.className = "msg";
      body.appendChild(msg);

      const run = async (fn, okText) => {
        if (!pw.value) { msg.textContent = "いまの合言葉を入れてください。"; msg.className = "msg err"; return; }
        msg.textContent = "送っています…"; msg.className = "msg";
        const r = await fn();
        if (r.ok) { msg.textContent = okText; msg.className = "msg ok"; info.textContent = "名前：" + this.cloud.user.display + "　／　メール：" + (this.cloud.user.hasMail ? this.cloud.user.mail : "登録なし"); }
        else { msg.textContent = r.why; msg.className = "msg err"; }
      };

      const mk = (label, cls, fn) => {
        const b = document.createElement("button");
        b.className = cls; b.textContent = label;
        b.onclick = () => { this.snd.ui(); fn(); };
        body.appendChild(b);
      };

      mk("メールアドレスを登録・変更", "ghost", () => {
        if (!mail.value) { msg.textContent = "メールアドレスを入れてください。"; msg.className = "msg err"; return; }
        run(() => this.cloud.setMail(pw.value, mail.value), "メールアドレスを登録しました。");
      });
      if (u.hasMail) {
        mk("メールアドレスを外す", "ghost", () => run(() => this.cloud.clearMail(pw.value), "メールアドレスを外しました。"));
      }
      mk("合言葉を変える", "ghost", () => {
        if (!npw.value) { msg.textContent = "新しい合言葉を入れてください。"; msg.className = "msg err"; return; }
        run(() => this.cloud.setPw(pw.value, npw.value), "合言葉を変えました。");
      });

      const hr = document.createElement("hr");
      body.appendChild(hr);
      mk("戻る", "big", () => { this.ui.closePause(); this.doPause(); });
    });
  }

  resume() {
    this.ui.closeAll();
    this.paused = false;
    this._ending = false;
    this.clock.getDelta();
    if (!this.touch && !this.player.locked && this.canvas.requestPointerLock) {
      this.canvas.requestPointerLock();
    }
  }

  _afterClose() {
    if (this.ui.open) return;
    this.paused = false;
    this.clock.getDelta();
    // 「閉じる」を押した勢いで、そのまま何かを調べてしまわないように
    this.player.wantInteract = false;
    this.player.wantBook = false;
    this.player.wantPause = false;
    // ノートを読み終えた、そのとき
    if (this._pendingChase) { this._pendingChase = false; this._startChase(); }
  }
}
