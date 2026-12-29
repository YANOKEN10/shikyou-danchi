import {ceramic,pillow,bedCover,tubShell} from './furnishing-detail.js';
import {wornWood,plasticGrain,bevelGeometry} from './material-detail.js';
import { cc0Head } from './cc0-human.js';
import { roomStyle, styleWalls, sofa, styledTable, deskChair } from './interior-style.js';
// ============================================================
//  四号棟の組み立て
//   ・団地の外廊下は「片側に住戸の扉、片側に手すりと夜」
//   ・階段室は左端に一つだけ。各階、行って戻ってくることになる。
//   ・当たり判定は上から見た四角（AABB）の集まりで持ちます。
// ============================================================
import * as THREE from "../lib/three.module.js";
import * as TX from "./textures.js";
import { ROOMS, ITEMS } from "./story.js";

export const D = {
  CEIL: 2.42,        // 廊下の天井
  CORR_Z0: 0,        // 住戸側の壁
  CORR_Z1: 2.55,     // 手すり側
  CORR_LEN: 36,      // 廊下の長さ（階によって変わる）
  WALL: 0.22,
  DOOR_W: 0.98,
  DOOR_H: 2.02,
  STAIR_X0: -5.0,    // 階段室
  STAIR_X1: -0.3,
  STAIR_Z0: -1.2,
  STAIR_Z1: 3.6,
  PARAPET: 1.08,     // 腰壁の高さ
  RAIL: 1.34,
  UNIT_D: 8.2,       // 奥の居室と水回りが窮屈にならない奥行き
  UNIT_W: 5.7,       // 隣戸の扉間隔を越えない範囲で横幅も広げる
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- 小道具 ---------- */

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function plane(w, h, mat) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

function put(g, mesh, x, y, z) {
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

function lam(opt) { return new THREE.MeshLambertMaterial(opt); }

// 生成画像は一度だけ読み込み、階を移るたびに同じ大きな画像を再取得しないようにする。
const generatedLoader = new THREE.TextureLoader();
const pendingViews=new WeakMap();
function atlasView(atlas){
  const view=atlas.clone();
  pendingViews.get(atlas)?.add(view);
  return view;
}
function generatedTexture(path, rx = 1, ry = 1) {
  // Supply a small neutral surface until the image arrives, including atlas views.
  const base=document.createElement('canvas');
  base.width=base.height=2;
  const ctx=base.getContext('2d');
  ctx.fillStyle=path.includes('window')?'#15202a':path.includes('wall-plaster')?'#d0c6b6':
    path.includes('interior-decay')?'#876b51':path.includes('entity-red')?'#691820':'#98938a';
  ctx.fillRect(0,0,2,2);
  const tex=new THREE.Texture(base);
  tex.needsUpdate=true;
  const pending=new Set([tex]);
  pendingViews.set(tex,pending);
  generatedLoader.load(path,loaded=>{
    tex.image=loaded.image;
    for(const view of pending)view.needsUpdate=true;
    pending.clear();
    pendingViews.delete(tex);
  },undefined,()=>{pending.clear();pendingViews.delete(tex);});
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  return tex;
}
const bathAtlas = generatedTexture('./assets/generated/bath-porcelain-tile-v1-lite.webp');
function bathTexture(tile=false,floor=false){const t=atlasView(bathAtlas);t.repeat.set(.494,tile&&floor?.49:.99);t.offset.set(tile?.502:.002,.004);return t;}
const entityAtlas = generatedTexture("./assets/entity-red-atlas-lite.webp");
const generatedWall = generatedTexture("./assets/generated/wall-plaster-v2-lite.webp", 2, 1);
const generatedTatami = generatedTexture("./assets/generated/tatami-aged.webp", 2, 2);
const interiorAtlas = generatedTexture("./assets/generated/interior-decay-atlas-v2-lite.webp");
const wetAreaAtlas = generatedTexture("./assets/generated/wet-area-decay-atlas-v1-lite.webp");
// 四分割素材では鏡の中で顔が小さく潰れたため、鏡だけは縦長の専用画像を原寸で使う。
const roomSurfacesAtlas = generatedTexture("./assets/generated/room-surfaces-atlas-v1-lite.webp");
const butsudanAtlas = generatedTexture("./assets/generated/butsudan-atlas-v1-lite.webp");
const generatedWindow = generatedTexture("./assets/generated/window-night-v1-lite.webp");
const fridgeInterior = generatedTexture("./assets/generated/fridge-interior-v1-lite.webp");
const fridgeDoorInside = generatedTexture("./assets/generated/fridge-door-inside-v1-lite.webp");

// 一枚の生成画像を六つの素材へ切り分け、通信量を増やさず家具ごとの質感を変える。
function interiorTexture(col, row) {
  const tex = atlasView(interiorAtlas);
  tex.needsUpdate = true;
  tex.repeat.set(1 / 3, 1 / 2);
  // Three.js の画像原点は下なので、row=0 を画像の上段として反転する。
  tex.offset.set(col / 3, row === 0 ? 1 / 2 : 0);
  return tex;
}

// 生成した生活用品を六区画から切り出し、各住戸で違う組み合わせを置けるようにする。


// 水回り専用の四区画素材。共通画像から切り出して床・戸・照明の年代感を揃える。
function wetAreaTexture(col, row) {
  const tex = atlasView(wetAreaAtlas);
  tex.needsUpdate = true;
  tex.repeat.set(1 / 2, 1 / 2);
  tex.offset.set(col / 2, row === 0 ? 1 / 2 : 0);
  return tex;
}

// 台所床・水回り壁・トイレ床・浴室床を別面として切り出し、同じ模様が壁から床へ続く不自然さを防ぐ。
function roomSurfaceTexture(col, row) {
  const tex = atlasView(roomSurfacesAtlas);
  tex.needsUpdate = true;
  tex.repeat.set(1 / 2, 1 / 2);
  tex.offset.set(col / 2, row === 0 ? 1 / 2 : 0);
  return tex;
}

// 仏壇は扉・金箔・位牌・敷物で材質が違うため、専用画像を四面に分けて立体の輪郭を読みやすくする。
function butsudanTexture(col, row) {
  const tex = atlasView(butsudanAtlas);
  tex.needsUpdate = true;
  tex.repeat.set(1 / 2, 1 / 2);
  tex.offset.set(col / 2, row === 0 ? 1 / 2 : 0);
  return tex;
}

/* ---------- 当たり判定 ---------- */

export class Colliders {
  constructor() { this.list = []; }
  add(x0, z0, x1, z1, tag) {
    this.list.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), tag: tag || "" });
    return this.list[this.list.length - 1];
  }
  remove(c) {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
  }
  // 半径 r の円が、どこにも重ならない位置へ押し戻す
  resolve(p, r) {
    for (let k = 0; k < 3; k++) {
      let hit = false;
      for (const c of this.list) {
        const cx = Math.max(c.x0, Math.min(p.x, c.x1));
        const cz = Math.max(c.z0, Math.min(p.z, c.z1));
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          p.x = cx + (dx / d) * r;
          p.z = cz + (dz / d) * r;
        } else {
          // 完全に中にいる。いちばん近い辺へ出す
          const l = p.x - c.x0, rr = c.x1 - p.x, u = p.z - c.z0, dn = c.z1 - p.z;
          const m = Math.min(l, rr, u, dn);
          if (m === l) p.x = c.x0 - r;
          else if (m === rr) p.x = c.x1 + r;
          else if (m === u) p.z = c.z0 - r;
          else p.z = c.z1 + r;
        }
      }
      if (!hit) break;
    }
  }
  // 2点のあいだが壁で遮られていないか（追跡者の視線に使う）
  clear(ax, az, bx, bz) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      for (const c of this.list) {
        if (c.tag === "soft") continue;
        if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false;
      }
    }
    return true;
  }
}

/* ---------- 住戸の中 ---------- */
//  部屋ごとに家財を変えています（story.js の ROOMS）。
//  組み立ては扉を開けた瞬間なので、開けていない部屋のぶんは作りません。

function unitMaterials(mats, room) {
  const f = room.floor === "wood" ? mats.wood_floor : room.floor === "bare" ? mats.bare_floor : mats.tatami;
  return f;
}

// Preserve UVs and material maps while varying indirect light across flat surfaces.
function shadePlane(mesh,nx,ny,sample){
  const {width,height}=mesh.geometry.parameters;
  const geo=new THREE.PlaneGeometry(width,height,nx,ny);
  const pos=geo.attributes.position,colors=new Float32Array(3*pos.count);
  for(let i=0;i<pos.count;i++)colors.set(sample(pos.getX(i),pos.getY(i)),3*i);
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  mesh.geometry.dispose();
  mesh.geometry=geo;
  mesh.material=mesh.material.clone();
  mesh.material.vertexColors=true;
}

function buildUnit(g, col, inter, unit, dx, mats, room, fx) {
  mats = roomStyle(mats, room);
  const z0 = -0.16, z1 = z0 - D.UNIT_D;
  const x0 = dx - D.UNIT_W / 2, x1 = dx + D.UNIT_W / 2;
  const H = 2.3;
  const layout = (unit.no + Math.floor(unit.no / 100)) % 3;
  const zMid = z0 - [3.8, 4.05, 4.3][layout];

  /* --- 床・天井・壁 --- */
  const f1 = plane(D.UNIT_W, z0 - zMid, mats.entryFloor);      // 手前は台所の床
  f1.rotation.x = -Math.PI / 2;
  put(g, f1, dx, 0.01, (z0 + zMid) / 2);
  const f2 = plane(D.UNIT_W, zMid - z1, mats.style === 'western' ? mats.wood_floor : unitMaterials(mats, room));
  f2.rotation.x = -Math.PI / 2;
  put(g, f2, dx, 0.012, (zMid + z1) / 2);

  const cl = plane(D.UNIT_W, D.UNIT_D, mats.ceil);
  cl.rotation.x = Math.PI / 2;
  put(g, cl, dx, H, (z0 + z1) / 2);

  const wallMat = room.floor === "bare" ? mats.tile : mats.paper;
  const mk = (w, rotY, px, pz) => {
    const m = plane(w, H, wallMat);
    shadePlane(m,16,12,(u,v)=>{
      const corner=Math.min(w/2-Math.abs(u),H/2-Math.abs(v));
      const tone=1-.32*Math.exp(-corner*5);
      const cool=rotY===0?0:Math.exp(-(D.UNIT_D/2-Math.sign(rotY)*u)*.8);
      return [tone*(1-.12*cool),tone,tone*(1+.26*cool)];
    });
    m.rotation.y = rotY;
    put(g, m, px, H / 2, pz);
  };
  mk(D.UNIT_D, Math.PI / 2, x0, (z0 + z1) / 2);
  mk(D.UNIT_D, -Math.PI / 2, x1, (z0 + z1) / 2);
  mk(D.UNIT_W, 0, dx, z1);

  const sideW = (D.UNIT_W - D.DOOR_W) / 2;
  const bk = (w, px) => {
    const m = plane(w, H, wallMat);
    m.rotation.y = Math.PI;
    put(g, m, px, H / 2, z0);
  };
  bk(sideW, x0 + sideW / 2);
  bk(sideW, x1 - sideW / 2);
  const lint = plane(D.DOOR_W, H - D.DOOR_H, wallMat);
  lint.rotation.y = Math.PI;
  put(g, lint, dx, D.DOOR_H + (H - D.DOOR_H) / 2, z0);

  col.add(x0 - 0.1, z1 - 0.1, x0, z0, "unit");
  col.add(x1, z1 - 0.1, x1 + 0.1, z0, "unit");
  col.add(x0 - 0.1, z1 - 0.1, x1 + 0.1, z1, "unit");
  col.add(x0 - 0.1, z0, x0 + sideW, z0 + 0.1, "unit");
  col.add(x1 - sideW, z0, x1 + 0.1, z0 + 0.1, "unit");

  // 住戸ごとに台所の奥行きと通り口を変え、中央には歩行幅を残す。
  const opening = dx + [-0.05, 0.25, 0.5][layout], halfGap = 0.7;
  [[x0, opening - halfGap], [opening + halfGap, x1]].forEach(([a, b]) => {
    const m = box(b - a, H, 0.08, mats.fusuma);
    put(g, m, (a + b) / 2, H / 2, zMid);
    col.add(a, zMid - 0.06, b, zMid + 0.06, "unit");
  });
  // 生成画像を一枚の窓として使い、枠と夜景が別々に浮いて見えるのを防ぐ。
  const win = plane(1.72, 0.97, mats.generatedWindow);
  put(g, win, dx, 1.45, z1 + 0.03);

  const style = (unit.no || 0) % 3; // 部屋ごとの怪異の違いは保つ。
  // 窓の前には覆いを置かず、窓枠と夜景がそのまま見えるようにする。

  // Bridge the 16 cm reveal between the room wall and corridor facade.
  // Keep the existing clear doorway width and height for movement and the door swing.
  const revealDepth = D.CORR_Z0 - z0 + .02, revealZ = (z0 + D.CORR_Z0) / 2;
  const threshold = plane(D.DOOR_W + .04, revealDepth, mats.entryFloor);
  threshold.rotation.x = -Math.PI / 2;put(g,threshold,dx,.012,revealZ);
  threshold.name = 'entrance-threshold';
  for(const side of [-1,1]) {
    const jamb=box(.04,D.DOOR_H,revealDepth,wallMat);
    put(g,jamb,dx+side*(D.DOOR_W/2+.02),D.DOOR_H/2,revealZ);
    jamb.name='entrance-reveal';
  }
  const soffit=box(D.DOOR_W,H-D.DOOR_H,revealDepth,wallMat);
  put(g,soffit,dx,(H+D.DOOR_H)/2,revealZ);soffit.name='entrance-reveal';

  /* --- 家財 --- */
  const C = {
    g, col, inter, fx, mats, dx, x0, x1, z0, z1, zMid, H, room, unit, layout,
    pb(w, h, d, mat, px, py, pz, ry) {
      const m = box(w, h, d, mat);
      m.position.set(px, py, pz);
      if (ry) m.rotation.y = ry;
      C.g.add(m);
      return m;
    },
    blk(ax, az, bx, bz) { col.add(ax, az, bx, bz, "prop"); },
    // 壁に貼るもの（奥の壁は rot=0、左は +90、右は -90）
    wall(w, h, mat, px, py, pz, ry) {
      const m = plane(w, h, mat);
      m.position.set(px, py, pz);
      m.rotation.y = ry || 0;
      C.g.add(m);
      return m;
    },
  };

  commonRoom(C);
  styleWalls(C);
  commonWetArea(C);
  if(unit.item==='spareLight'){
    cabinet(C,.76,.75,.38,x1-.34,z0-1.38).rotation.y=-Math.PI/2;
    C.blk(x1-.56,z0-1.76,x1-.12,z0-1);
    C.itemAt=[x1-.34,z0-1.38];
  }
  // Repeated atlas props removed: they read as distorted spirals.
  (FURNISH[room.kind] || FURNISH.kitchen)(C);

  /* --- 部屋の中のもの（拾う・読む） --- */
  if (unit.item) {
    const at = unit.item==="key3" ? [x1-.075,z0-1.49] : C.itemAt || [x0 + 1.0, z0 - 0.9];
    const prop = buildItemProp(C, unit.item, at[0], at[1]);
    inter.push({
      x: at[0], y: prop.userData.interactY || 0.8, z: at[1], r: 1.35,
      kind: "item", id: unit.item, label: (ITEMS[unit.item] ? ITEMS[unit.item].name : "品物") + "を取る", once: true, note: unit.note, prop,
    });
  }
  if (unit.memo && !unit.goal) {
    const at = C.memoAt || [dx, zMid - 1.4];
    const prop = buildMemoProp(C, unit.memo, at[0], at[1]);
    inter.push({
      x: at[0], y: prop.userData.interactY || 0.55, z: at[1], r: 1.3,
      kind: "memo", id: unit.memo, label: "読む", once: true, prop,
    });
  }
  if (unit.goal) {
    const at = C.goalAt || [x0 + 1.0, z1 + 1.15];
    const prop = buildMemoProp(C, unit.memo || "m6", at[0], at[1]);
    inter.push({
      x: at[0], y: prop.userData.interactY || 0.76, z: at[1], r: 1.2,
      kind: "goal", id: unit.memo || "m6", label: "手に取る", once: true, prop,
    });
  }

  furnishHome(C);
  // Bake soft contact shadows into the floor grid once. No extra shadow pass.
  const props=col.list.filter(c=>c.tag==='prop');
  for(const floor of [f1,f2]){
    shadePlane(floor,40,28,(u,v)=>{
      const x=dx+u,z=floor.position.z-v;
      let dist=Math.min(x-x0,x1-x,z-z1,z0-z);
      for(const c of props){
        const dx=Math.max(0,c.x0-x,x-c.x1),dz=Math.max(0,c.z0-z,z-c.z1);
        if(dx<dist&&dz<dist)dist=Math.min(dist,Math.sqrt(dx*dx+dz*dz));
      }
      const occlusion=1-.49*Math.exp(-dist*8);
      const moon=Math.exp(-u*u*.67-(z-z1)*.68);
      return [occlusion*(1-.07*moon),occlusion*(1+.10*moon),occlusion*(1+.34*moon)];
    });
  }

  // 部屋ごとの「調べる」
  if (room.detail) {
    inter.push({
      x: C.detailAt ? C.detailAt[0] : dx,
      y: 1.1,
      z: C.detailAt ? C.detailAt[1] : zMid - 1.2,
      r: 1.35,
      kind: "detail", label: room.detail.label || "調べる",
      say: room.detail.say, scare: room.scare, once: true,
    });
  }

  // 怪異側にも実際の窓の内寸を渡し、人物画像が枠や腰壁からはみ出さないようにする。
  return {
    x0, x1, z0, z1, dx, layout, zMid, opening,
    window: { x: dx, y: 1.43, z: z1 + 0.075, ghostW: style === 1 ? 0.50 : 0.62, ghostH: 0.82 },
  };
}

/* ---------- どの部屋にもあるもの ---------- */
//  巾木・天井の照明器具と引き紐・カレンダー・玄関の靴。
//  こまごました物があるだけで、「人が住んでいた」感じが出ます。

function commonRoom(C) {
  const { mats, dx, x0, x1, z0, z1, zMid, H } = C;

  // 巾木
  const skirt = (w, px, pz, ry) => {
    const m = box(w, 0.09, 0.03, mats.darkwood);
    m.position.set(px, 0.045, pz);
    if (ry) m.rotation.y = ry;
    C.g.add(m);
  };
  skirt(D.UNIT_W, dx, z1 + 0.02);
  skirt(D.UNIT_D, x0 + 0.02, (z0 + z1) / 2, Math.PI / 2);
  skirt(D.UNIT_D, x1 - 0.02, (z0 + z1) / 2, Math.PI / 2);

  // 天井の照明器具。生成素材の錆・虫・黄ばみを下面へ貼り、新品の白い笠に見せない。
  const shadeZ = (zMid + z1) / 2;
  C.pb(0.96, 0.09, 0.3, mats.rustedSteel, dx, H - 0.055, shadeZ);
  const shade = plane(0.88, 0.24, mats.roomLight);
  shade.rotation.x = Math.PI / 2;
  shade.position.set(dx, H - 0.105, shadeZ);
  C.g.add(shade);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.003,.003,.62,6),mats.cord);
  cord.geometry.translate(0,-.31,0);
  cord.position.set(dx+.16,H-.105,shadeZ);
  C.g.add(cord);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.009,12,8),new THREE.MeshBasicMaterial({color:0x584e3e}));knob.scale.y=1.35;
  knob.position.set(0,-.62,0);
  cord.add(knob);
  C.fx.push({ kind: "cord", mesh: cord, knob, x: dx, z: shadeZ, base: H - 0.5, sway: 0 });

  // 玄関の靴（そろえてある／片方だけ裏返っている）
  const leather=lam({color:C.unit.no%2?0x59443a:0x424344});
  const oval=new THREE.SphereGeometry(1,12,8);
  for(const side of [-1,1]){
    const shoe=new THREE.Group();
    shoe.position.set(dx-.14+side*.09,.012,z0-.37+side*.012);
    shoe.rotation.y=side*.12+(side===1&&C.unit.no%3===0?2.35:0);
    const part=(mat,w,h,d,y,z)=>{
      const m=new THREE.Mesh(oval,mat);
      m.scale.set(w,h,d);m.position.set(0,y,z);shoe.add(m);
    };
    part(mats.darksteel,.059,.016,.142,.01,0);
    part(leather,.055,.036,.11,.036,.032);
    part(leather,.051,.051,.064,.052,-.069);
    part(mats.darkwood,.034,.01,.044,.096,-.069);
    C.g.add(shoe);
  }

  // カレンダー
  const cal = plane(0.34, 0.47, mats.calendar);
  cal.rotation.y = Math.PI / 2;
  cal.position.set(x0 + 0.04, 1.52, zMid - 0.9);
  C.g.add(cal);

  // コンセントと、壁のしみ
  C.pb(0.09, 0.13, 0.015, mats.plate, x1 - 0.02, 0.32, z1 + 1.6, -Math.PI / 2);
}

/* ---------- どの部屋にもある水まわり ---------- */

function hingedDoor(C, opt) {
  const pivot = new THREE.Group();
  pivot.position.set(opt.x, 0, opt.z);
  pivot.rotation.y = opt.shut || 0;
  const mesh = box(opt.w, opt.h, 0.055, opt.mat);
  mesh.position.set(opt.w / 2, opt.h / 2, 0);
  pivot.add(mesh);
  C.g.add(pivot);
  const rec = { pivot, open: false, opened: opt.opened, shut: opt.shut || 0, col: opt.collider, width: opt.w };
  C.inter.push({ x: opt.ix, y: 1.0, z: opt.iz, r: 1.05, kind: "fixtureDoor", door: rec, label: opt.label });
  return rec;
}

function commonWetArea(C) {
  const { mats, x0, x1, z0, H } = C;
  const front = z0 - 0.25, back = z0 - 3.55;
  const left = x0 + 0.12, right = x0 + 2.05;
  const doorW = 0.78;
  // Close both ends and the unused strip up to the living-room partition.
  for (const z of [front, back]) {
    const wall = C.pb(right - x0 + .04, H, .10, mats.wetWall, (x0 + right) / 2, H / 2, z);
    wall.name = 'wet-end-wall';
    C.blk(x0, z - .05, right + .04, z + .05);
  }
  const infill = C.pb(.10, H, back - C.zMid + .08, mats.paper, right, H / 2, (back + C.zMid) / 2);
  infill.name = 'wet-side-infill';
  C.blk(right - .05, C.zMid - .04, right + .05, back + .04);
  const frontInfill=C.pb(.10,H,z0-front+.08,mats.paper,right,H/2,(front+z0)/2);
  frontInfill.name='wet-front-infill';
  C.blk(right-.05,front-.04,right+.05,z0+.04);

  // 水まわりを左へ寄せ、玄関から居室まで一直線に歩ける幅を中央に残す。
  const split = z0 - 1.88;
  // 同じ新品タイルを敷き通すと間取りが読めないため、トイレと浴室で汚れ方と目地を変える。
  C.pb(right - x0, 0.06, front - split, mats.wetToiletFloor, (x0 + right) / 2, 0.035, (front + split) / 2);
  C.pb(right - x0, 0.06, split - back, mats.wetBathFloor, (x0 + right) / 2, 0.035, (split + back) / 2);
  C.pb(right - x0, H, 0.08, mats.wetWall, (x0 + right) / 2, H / 2, split);
  C.blk(x0, split - 0.04, right, split + 0.04);

  // 廊下側の壁は戸口だけ切り欠く。戸を開けたときだけ当たり判定も外す。
  const makeFront = (za, zb, name) => {
    const gap0 = za + 0.36, gap1 = gap0 + doorW;
    C.pb(0.08, H, gap0 - za, mats.wetWall, right, H / 2, (za + gap0) / 2);
    C.pb(0.08, H, zb - gap1, mats.wetWall, right, H / 2, (gap1 + zb) / 2);
    C.blk(right - 0.04, za, right + 0.04, gap0);
    C.blk(right - 0.04, gap1, right + 0.04, zb);
    C.pb(.08, H - 1.92, doorW, mats.wetWall, right, (H + 1.92) / 2, (gap0 + gap1) / 2);
    const dc = C.col.add(right - 0.05, gap0, right + 0.05, gap1, "fixtureDoor");
    // 戸口は正のZ方向へ続くため、閉状態では戸板も正のZへ伸ばして隙間を塞ぐ。
    return hingedDoor(C, { x: right, z: gap0, w: doorW, h: 1.92, mat: mats.wetDoor, shut: -Math.PI / 2, opened: 0,
      collider: dc, ix: right + 0.38, iz: (gap0 + gap1) / 2, label: name + "を開ける" });
  };
  const toiletDoor=makeFront(split, front, "トイレ");
  const bathDoor=makeFront(back, split, "風呂");
  C.g.wetDoors=[toiletDoor,bathDoor];

  const outer=C.g;
  const fixtures=door=>{
    const group=new THREE.Group();
    outer.add(group);
    group.visible=false;
    door.fixtures=group;
    return group;
  };
  C.g=fixtures(toiletDoor);
  // Continuous ceramic shell curves over the rim and down inside the bowl.
  const toilet=new THREE.Group();toilet.name='toilet';toilet.position.set(left+.58,.065,z0-.88);toilet.rotation.y=-Math.PI/2;C.g.add(toilet);
  // Connect the tank to the back wall and fit a roll on the side partition.
  C.pb(.31,.038,.038,mats.kitchenSteel,x0+.16,.236,z0-.88);
  C.pb(.19,.028,.10,mats.kitchenSteel,left+1.04,.78,front-.10);
  const roll=new THREE.Mesh(new THREE.CylinderGeometry(.058,.058,.134,20),mats.porcelain);
  roll.rotation.z=Math.PI/2;roll.position.set(left+1.04,.713,front-.112);C.g.add(roll);
  C.pb(.13,.128,.006,mats.porcelain,left+1.04,.655,front-.17);
  const shellProfile=[[.15,0],[.18,.025],[.165,.16],[.20,.255],[.245,.32],[.248,.36],[.225,.377],
    [.198,.36],[.175,.32],[.13,.22],[.07,.16],[0,.15]].map(([r,y])=>new THREE.Vector2(r,y));
  const bowl=new THREE.Mesh(new THREE.LatheGeometry(shellProfile,64),mats.porcelain);bowl.scale.z=1.35;bowl.name='bowl';toilet.add(bowl);
  const seat=new THREE.Mesh(new THREE.TorusGeometry(.218,.024,12,64),mats.porcelain);
  seat.rotation.x=Math.PI/2;seat.scale.y=1.36;seat.position.y=.398;seat.name='seat';toilet.add(seat);
  const water=new THREE.Mesh(new THREE.CircleGeometry(.08,40),new THREE.MeshStandardMaterial({color:0x637b78,roughness:.17}));
  water.rotation.x=-Math.PI/2;water.scale.y=1.35;water.position.y=.17;toilet.add(water);
  const tank=new THREE.Mesh(new THREE.BoxGeometry(.40,.49,.19),mats.porcelain);tank.position.set(0,.37,.30);toilet.add(tank);
  const lidPivot=new THREE.Group();lidPivot.position.set(0,.408,.21);lidPivot.rotation.x=-.10;toilet.add(lidPivot);
  const lid=new THREE.Mesh(new THREE.SphereGeometry(1,40,28),mats.porcelain);lid.scale.set(.235,.285,.019);lid.position.y=.265;lid.name='lid';lidPivot.add(lid);
  const hinge=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,.30,16),mats.porcelain);hinge.rotation.z=Math.PI/2;hinge.position.set(0,.408,.21);toilet.add(hinge);
  const lever=new THREE.Mesh(new THREE.BoxGeometry(.07,.022,.028),mats.kitchenSteel);lever.position.set(.217,.54,.30);toilet.add(lever);
  const supply=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.24,12),mats.kitchenSteel);supply.position.set(.20,.15,.30);toilet.add(supply);
  C.blk(left + .14, z0 - 1.17, left + 1.02, z0 - .59);

  // 狭いトイレほど鏡の中の奥行きが不自然に見えるため、便器の横に縦長の鏡を置く。
  addWetMirror(C, left + 0.035, 1.38, z0 - 0.94, Math.PI / 2, 0.52, 0.78, "トイレの鏡を覗く",toiletDoor);
  const toiletStain = plane(0.58, 0.72, mats.damp);
  toiletStain.rotation.x = -Math.PI / 2;
  toiletStain.position.set(left + 0.6, 0.068, z0 - 0.92);
  C.g.add(toiletStain);

  C.g=fixtures(bathDoor);
  const tubZ=z0-3.02,tubW=.9,tubD=.94,tubX=left+.55;
  tubShell(C.g,tubX,tubZ,mats.porcelain,mats.kitchenSteel);
  // 右側に約70cmの洗い場を残し、扉から奥まで直線で歩ける当たり判定にする。
  C.blk(tubX - tubW / 2 - 0.04, tubZ - tubD / 2 - 0.04, tubX + tubW / 2 + 0.04, tubZ + tubD / 2 + 0.04);

  // 浴室の鏡は洗い場から正面に見える位置へ置き、見続けたときだけ人影を出す。
  addWetMirror(C, left + 0.035, 1.35, z0 - 2.35, Math.PI / 2, 0.62, 0.76, "風呂の鏡を覗く",bathDoor);
  C.g=outer;
  // 右壁を共通の台所にし、部屋の種類にかかわらず流しと冷蔵庫を持たせる。
  // 冷蔵庫と流しの背面だけを古いタイルにし、居室の壁紙へ水汚れが唐突に続かないよう区切る。
  C.wall(3.35, 1.82, mats.kitchenWall, x1 - 0.025, 1.03, z0 - 1.82, -Math.PI / 2);
  const sinkX=x1-.96, sinkZ=z0-.29;
  cabinet(C,1.55,.79,.54,sinkX,sinkZ).rotation.y=Math.PI;
  C.pb(1.59,.045,.58,mats.kitchenSteel,sinkX,.824,sinkZ);
  C.wall(1.59,.70,mats.kitchenWall,sinkX,1.18,z0-.024,Math.PI);
  C.blk(x1-1.78,z0-.63,x1-.1,z0);
  const faucet=new THREE.Mesh(new THREE.TorusGeometry(.086,.013,8,20,Math.PI),mats.kitchenSteel);
  faucet.rotation.y=Math.PI/2;faucet.position.set(sinkX,1.03,z0-.20);C.g.add(faucet);
  C.pb(.026,.19,.026,mats.kitchenSteel,sinkX,.94,z0-.114);
  C.pb(.03,.064,.03,mats.kitchenSteel,sinkX,1,z0-.286);
  C.pb(.56,.015,.385,mats.darksteel,sinkX,.85,sinkZ-.04);
  for(const side of [-1,1]){
    C.pb(.58,.02,.022,mats.kitchenSteel,sinkX,.86,sinkZ-.04+side*.2);
    C.pb(.022,.02,.40,mats.kitchenSteel,sinkX+side*.28,.86,sinkZ-.04);
  }
  const upper=cabinet(C,1.48,.55,.3,sinkX,z0-.158,1.50);
  upper.userData.kind="kitchenUpper";upper.rotation.y=Math.PI;
  buildFridge(C, x1 - [.54,.64,.55][C.layout], z0 - [3.08,3.35,3.6][C.layout]);
}

function addWetMirror(C, px, py, pz, ry, w, h, label, door) {
  const frame = box(0.055, h + 0.1, w + 0.1, C.mats.rustedSteel);
  frame.position.set(px, py, pz); C.g.add(frame);
  const mirror = C.wall(w, h, C.mats.mirror, px + 0.035, py, pz, ry);
  // 指形の曇りは小さな鏡では記号のように見えたため、腐食した鏡面だけを残して自然な汚れにする。
  // 鏡像の人影を鏡面よりわずかに手前へ置き、ちらつき時のZファイティングを避ける。
  addGhost(C, mirror, px + 0.052, py - 0.05, pz, ry, w * 0.68, h * 0.82).wetDoor=door;
  C.inter.push({ x: px + 0.42, y: py, z: pz, r: 0.95, kind: "detail", label,
    say: "曇った鏡に、自分ではない息の跡が増えている。", scare: "mirror", once: true });
  return { mirror };
}

function buildFridge(C, px, pz) {
  const { mats } = C;
  const w = 0.78, h = 1.65, d = 0.68, t = 0.055;
  const front = pz + d / 2;
  // 中身まで詰まった直方体では扉を開けても正面が塞がるため、外板を組んで空洞を作る。
  C.pb(w, t, d, mats.appliance, px, t / 2, pz);
  C.pb(w, t, d, mats.appliance, px, h - t / 2, pz);
  C.pb(t, h, d, mats.appliance, px - w / 2 + t / 2, h / 2, pz);
  C.pb(t, h, d, mats.appliance, px + w / 2 - t / 2, h / 2, pz);
  C.blk(px - w / 2 - 0.02, pz - d / 2 - 0.02, px + w / 2 + 0.02, pz + d / 2 + 0.02);

  C.pb(w-.10,h-.10,.035,mats.appliance,px,h/2,pz-d/2+.02);
  const inside = new THREE.Group();
  // 食品入りの生成画像を奥板へ貼り、棚板も重ねて写真だけに見えない実奥行きを作る。
  const cavity = plane(w - 0.12, h - 0.14, mats.fridgeInterior);
  cavity.position.set(px, h / 2, pz - d / 2 + t + 0.008); inside.add(cavity);
  for (const y of [0.45, 0.84, 1.23]) {
    const shelf = box(w - 0.13, 0.026, d - 0.12, mats.fridgeShelf);
    shelf.position.set(px, y, pz + 0.01); inside.add(shelf);
  }
  inside.visible = false; C.g.add(inside);

  // 右蝶番に変えると、開いた扉の内側が部屋の中央を向き、収納画像を正面から確認できる。
  const pivot = new THREE.Group();
  pivot.position.set(px + w / 2, 0, front + 0.018);
  const door = box(w, h - 0.06, 0.055, mats.fridgeDoor);
  door.position.set(-w / 2, h / 2, 0); pivot.add(door);
  const doorInner = plane(w - 0.08, h - 0.13, mats.fridgeDoorInside);
  doorInner.position.set(-w / 2, h / 2, -0.031);
  doorInner.rotation.y = Math.PI;
  pivot.add(doorInner);
  const handle = box(0.035, 0.55, 0.04, mats.darksteel);
  handle.position.set(-w + 0.09, 0.93, 0.045); pivot.add(handle); C.g.add(pivot);
  const trim=box(w-.015,.019,.012,mats.darksteel);trim.position.set(-w/2,1.22,.032);pivot.add(trim);
  const badge=box(.135,.042,.009,mats.kitchenSteel);badge.position.set(-.14,1.48,.034);pivot.add(badge);
  const vent=box(w-.045,.07,.02,mats.darksteel);vent.position.set(-w/2,.07,.031);pivot.add(vent);
  pivot.userData.kind = "fridgeDoor";
  C.inter.push({ x: px, y: 1.0, z: pz + 0.7, r: 1.2, kind: "detail", label: "冷蔵庫を開ける",
    say: "電気は止まっているのに、中が冷えている。", scare: "fridge", repeat: true,
    fixture: { pivot, inside, open: false, opened: Math.PI * 0.52 } });
}

function buildItemProp(C, id, px, pz) {
  const g = new THREE.Group();
  if (id === "light" || id === "spareLight") {
    // 暗い靴箱の上でも輪郭が沈まないよう、実寸より少し大きくし銀色の節を足す。
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.34, 16), C.mats.darksteel);
    body.rotation.x = Math.PI / 2; g.add(body);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.07, 0.09, 16), C.mats.steel);
    lens.rotation.x = Math.PI / 2; lens.position.z = -0.21; g.add(lens);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.095, 16), C.mats.lens);
    glass.position.z = -0.258; glass.rotation.y = Math.PI; g.add(glass);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 5, 16), C.mats.steel);
      rib.position.z = -0.07 + i * 0.055; g.add(rib);
    }
    const sw = box(0.055, 0.035, 0.075, C.mats.switchMat); sw.position.set(0, 0.085, -0.02); g.add(sw);
    g.scale.setScalar(.55);
    g.position.set(px,.828,pz);g.rotation.y=-.12;g.userData.interactY=.828;
  } else if (id.indexOf("key") === 0) {
    // Hang the key by its ring above the shoe cabinet. The hook stays on the wall.
    const hook=box(.10,.012,.012,C.mats.darksteel);
    hook.position.set(px+.017,1.389,pz);C.g.add(hook);
    const stud=new THREE.Mesh(new THREE.SphereGeometry(.011,10,8),C.mats.key);stud.position.set(px-.032,1.389,pz);C.g.add(stud);
    const plate=box(.03,.125,.094,C.mats.wood);
    plate.position.set(px+.055,1.37,pz);C.g.add(plate);
    const brass=C.mats.key;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.022,.003,8,28),brass);
    ring.position.y=.035;g.add(ring);
    const shaft=box(.013,.08,.006,brass);shaft.position.y=-.026;g.add(shaft);
    for(const [y,w] of [[-.059,.021],[-.043,.015]]){
      const tooth=box(w,.009,.006,brass);tooth.position.set(.009,y,0);g.add(tooth);
    }
    const tag=box(.035,.071,.005,C.mats.keyTag);
    tag.position.set(-.029,-.012,-.008);tag.rotation.z=-.33;g.add(tag);
    g.position.set(px,1.34,pz);g.rotation.y=-Math.PI/2;g.userData.interactY=1.34;
  } else {
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.092, 16), C.mats.darksteel);
    cell.rotation.z = Math.PI / 2; g.add(cell);
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(.021,.021,.02,16),C.mats.key);
    cap.rotation.z=Math.PI/2;cap.position.x=.038;g.add(cap);
    g.position.set(px,.769,pz);g.userData.interactY=.769;
  }
  C.g.add(g);
  return g;
}

// 入れる住戸の玄関側の床に置き、家具の生成や取得済みアイテムの復活を起こさない。
export function addEmergencyBattery(floor, room) {
  const x = room.dx + 0.42, z = -1.05;
  const prop = buildItemProp({ g: floor.group, mats: floor.mats }, "battery", x, z);
  prop.position.y = 0.024;
  prop.scale.setScalar(1);
  floor.inter.push({ kind: "item", id: "battery", emergency: true, roomNo: room.no,
    x, y: 0.024, z, r: 1.35, label: "交換用の電池を取る", prop });
}
// 空き家・物置の物語は保ち、生活する部屋には用途に合う家具を足す。
function furnishHome(C) {
  const sets = {
    kitchen: ["dresser"], butsudan: ["dresser", "sideTable"], boxes: ["dresser"],
    child: ["bed", "desk"], futon: ["dresser", "sideTable"], flowers: ["sideTable", "dresser"],
    office: ["sofa", "sideTable"], tv: ["sofa", "sideTable"], dolls: ["bed", "dresser"],
    letter: ["desk", "dresser"], home: ["bed", "dresser"], mirrors: ["dresser"], bath: ["sideTable"],
  };
  const sizes = {sofa:[1.6,.78], bed:[1.05,1.95], dresser:[1.0,.5], desk:[1.15,.65], sideTable:[.6,.55]};
  for (const kind of sets[C.room.kind] || []) {
    const [w,d] = sizes[kind];
    const candidates = [];
    for (const side of (C.layout === 1 ? [1,-1] : [-1,1])) {
      const x = side < 0 ? C.x0 + w/2 + .18 : C.x1 - w/2 - .18;
      for (let z = C.zMid - d/2 - .5; z > C.z1 + d/2 + .15; z -= .25) candidates.push([x,z]);
    }
    const at = candidates.find(([x,z]) => {
      const a=x-w/2-.12,b=x+w/2+.12,c=z-d/2-.12,e=z+d/2+.12;
      // 家具・壁との重なりと、拾う物や鏡の前をふさぐ配置を避ける。
      if(C.col.list.some(o=>a<o.x1&&b>o.x0&&c<o.z1&&e>o.z0)) return false;
      return !C.inter.some(it=>it.x>a-.4&&it.x<b+.4&&it.z>c-.4&&it.z<e+.4);
    });
    if(!at) continue;
    const [x,z]=at, g=new THREE.Group(); g.position.set(x,0,z);
    g.userData.furniture=kind; g.userData.roomNo=C.unit.no; C.g.add(g);
    const part=(ww,h,dd,mat,px,py,pz)=>put(g,box(ww,h,dd,mat),px,py,pz);
    const m=C.mats;
    if(kind==='sofa') {
      sofa(g,w,d,m);
    } else if(kind==='bed') {
      part(w,.2,d,m.darkwood,0,.25,0); part(w-.08,.18,d-.1,m.cushion,0,.44,0);
      part(w,.85,.08,m.wood,0,.48,-d/2+.04);
      pillow(g,w-.24,0,.59,-d/2+.35);
      for (const xx of [-w/2+.05,w/2-.05]) part(.07,.16,d,m.wood,xx,.36,0);
      for (const xx of [-w/2+.07,w/2-.07]) part(.10,1,.10,m.darkwood,xx,.5,-d/2+.04);
      part(w-.14,.07,.035,m.darkwood,0,.83,-d/2+.09);
      bedCover(g,w,d);
      for(const xx of [-w/2+.08,w/2-.08])for(const zz of [-d/2+.1,d/2-.1])part(.09,.3,.09,m.darkwood,xx,.15,zz);
    } else if(kind==='dresser') {
      C.g.remove(g);buildDresser(C,w,1.30,d,x,z);
    } else {
      const h=kind==='desk'?.74:.48;
      part(w,.065,d,m.wood,0,h,0);
      for(const xx of [-w/2+.06,w/2-.06])for(const zz of [-d/2+.06,d/2-.06])part(.065,h,.065,m.darkwood,xx,h/2,zz);
      for(const zz of [-d/2+.055,d/2-.055])part(w-.10,.11,.045,m.wood,0,h-.075,zz);
      for(const xx of [-w/2+.055,w/2-.055])part(.045,.11,d-.10,m.wood,xx,h-.075,0);
      if(kind==='desk'){part(w*.36,.18,d-.04,m.darkwood,w*.27,h-.12,0);part(.15,.025,.035,m.steel,w*.27,h-.12,d/2);}
    }
    C.blk(x-w/2,z-d/2,x+w/2,z+d/2);
    if(kind==='desk') deskChair(C,x,z+d/2+.44);
  }
}
function buildDresser(C,w,h,d,x,z) {
  const g=new THREE.Group();g.position.set(x,0,z);g.userData.furniture='dresser';g.userData.roomNo=C.unit.no;C.g.add(g);
  h=Math.min(h,C.H-.085);
  const wood=wornWood();
  const side=new THREE.MeshStandardMaterial({map:wood,roughness:.86,color:0xe0cebb});
  const body=box(w,h-.05,d,side);body.position.y=h/2;g.add(body);
  put(g,box(w-.055,h-.1,.01,C.mats.darkwood),0,h/2,d/2+.002);
  const cap=box(w+.04,.055,d+.035,side);cap.position.y=h+.015;g.add(cap);
  for(let i=0;i<4;i++){
    const map=wood;
    const faceMat=new THREE.MeshStandardMaterial({map,roughness:.82,color:0xe8d3b5});
    const drawer=new THREE.Mesh(bevelGeometry(w-.07,(h-.12)/4-.025,.055),faceMat);
    drawer.position.set(0,.07+(i+.5)*(h-.12)/4,d/2+.037);g.add(drawer);
    for(const xx of [-w*.23,w*.23]) {
      for(const off of [-.055,.055])put(g,box(.022,.035,.035,C.mats.darksteel),xx+off,drawer.position.y,d/2+.052);
      const handle=new THREE.Mesh(new THREE.TorusGeometry(.055,.009,8,20,Math.PI),new THREE.MeshStandardMaterial({color:0x8b7445,metalness:.55,roughness:.55}));handle.rotation.z=Math.PI;put(g,handle,xx,drawer.position.y,d/2+.075);
    }
  }
  put(g,box(w+.02,.07,d+.02,side),0,.045,0);
  for(const xx of [-w/2+.022,w/2-.022])put(g,box(.044,h-.07,.045,side),xx,h/2,d/2+.016);
  return g;
}

// Recessed door panels and raised hardware make small storage cabinets legible in silhouette.
function cabinet(C,w,h,d,x,z,y=0) {
  const g=new THREE.Group();g.position.set(x,y,z);g.userData.furniture='cabinet';C.g.add(g);
  const m=C.mats;
  const paint=z>C.zMid?m.cabinetPaint:m.wood;
  put(g,box(w,h,d,m.darkwood),0,h/2,0);
  put(g,box(w+.035,.035,d+.025,m.wood),0,h,0);
  for(const sign of [-1,1]) {
    const cx=sign*w/4;
    put(g,box(w/2-.018,h-.07,.025,paint),cx,h/2,d/2+.005);
    put(g,box(w/2-.09,h-.17,.013,paint),cx,h/2,d/2+.022);
    put(g,box(.018,.12,.032,m.steel),sign*.055,h*.6,d/2+.046);
  }
  put(g,box(w-.06,.055,.025,m.darkwood),0,.027,d/2+.028);
  return g;
}

// A filled plastic sack: flattened base, uneven shoulders, gathered neck and tied tails.
function garbageBag(C,r,x,z,seed,y=.035) {
  const g=new THREE.Group();g.name='garbage-bag';g.position.set(x,y,z);C.g.add(g);
  const profile=[[0,0],[.68,.015],[.93,.14],[1,.43],[.89,.78],[.65,1.02],[.24,1.24],[.10,1.32]];
  const rings=[];
  for(let j=0;j<profile.length-1;j++)for(let k=0;k<3;k++){const t=k/3; rings.push(new THREE.Vector2((profile[j][0]*(1-t)+profile[j+1][0]*t)*r,(profile[j][1]*(1-t)+profile[j+1][1]*t)*r));}
  rings.push(new THREE.Vector2(.10*r,1.32*r));
  const geo=new THREE.LatheGeometry(rings,48);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const xx=pos.getX(i),zz=pos.getZ(i),yy=pos.getY(i),a=Math.atan2(xx,zz),v=yy/r;
    const fold=1+.025*Math.sin(a*23+v*13+seed)+.055*Math.sin(a*11-v*7)+.10*Math.cos(a*3+seed)+.055*Math.sin(a*5+v*4+seed*2);
    const squeeze=.82+.13*Math.sin(seed*1.7);
    pos.setXYZ(i,xx*fold+Math.sin(seed)*r*.16*v*v,yy*(.90+.16*Math.cos(seed)),zz*fold*squeeze);
  }
  geo.computeVertexNormals();g.add(new THREE.Mesh(geo,C.mats.bag));
  const knot=new THREE.Mesh(new THREE.TorusGeometry(r*.105,r*.043,8,16),C.mats.bag);knot.rotation.x=Math.PI/2;put(g,knot,0,r*1.30,0);
  for(const side of [-1,1]) {
    const tail=new THREE.Mesh(new THREE.ConeGeometry(r*.14,r*.32,7,2),C.mats.bag);
    tail.rotation.z=side*.7;tail.rotation.x=.3;tail.scale.z=.22;put(g,tail,side*r*.09,r*1.45,0);
  }
  g.rotation.y=seed;return g;
}

function buildMemoProp(C, id, px, pz) {
  const g = new THREE.Group();
  const isLetter = id === "m5" || id === "m3draft";
  if (isLetter) {
    const env = box(0.3, 0.025, 0.2, C.mats.envelope); env.position.x = -0.12; env.rotation.y = -0.12; g.add(env);
    const sheet = box(0.32, 0.012, 0.42, C.mats.letterPaper); sheet.position.set(0.13, 0.018, 0.08); sheet.rotation.y = 0.14; g.add(sheet);
    for (let i = 0; i < 5; i++) { const line = box(0.22 - i * 0.012, 0.006, 0.008, C.mats.ink); line.position.set(0.13, 0.028, -0.06 + i * 0.055); g.add(line); }
  } else {
    const cover = box(0.32, 0.055, 0.42, C.mats.notebook); g.add(cover);
    const pages = box(0.29, 0.045, 0.39, C.mats.letterPaper); pages.position.x = 0.012; pages.position.y = 0.012; g.add(pages);
    const band = box(0.025, 0.062, 0.43, C.mats.darkwood); band.position.x = -0.12; g.add(band);
  }
  const surface=id==="m6" ? .7 : id==="m5" ? .32 : .389;
  g.position.set(px,surface+(isLetter ? .014 : .032),pz); g.rotation.y = 0.18;
  g.userData.interactY = g.position.y; C.g.add(g); return g;
}

/* ---------- 家財のひとそろい ---------- */

const FURNISH = {
  // 台所と茶の間（ふつうの住まい）
  kitchen(C) {
    const { mats, dx, x0, x1, z0, z1, zMid, H } = C;
    // 靴箱
    cabinet(C,.85,.75,.42,x1-.26,z0-1.49).rotation.y=-Math.PI/2;
    C.blk(x1-.52,z0-1.92,x1-.04,z0-1.06);
    // 靴箱の上。ここに懐中電灯や鍵を置きます
    C.itemAt = [x1-.27,z0-1.49];
    // 押し入れ
    buildDresser(C,1.64,H,.5,x1-1.1,z1+.26);
    C.blk(x1 - 1.92, z1, x1 - 0.28, z1 + 0.5);
    // ちゃぶ台
    lowTable(C, dx, zMid - 1.4);
    C.detailAt = [x1 - 0.6, z0 - 2.0];
  },

  // 仏間
  butsudan(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    const cx = x0 + 0.8, front = z1 + 0.64;
    // 外箱を一枚の箱にせず、台輪・柱・屋根を重ねて古い大型仏壇の段差と影を出す。
    C.pb(1.18, 0.12, 0.62, mats.butsudanWood, cx, 0.06, z1 + 0.34);
    C.pb(1.08, 0.12, 0.58, mats.butsudanWood, cx, 0.16, z1 + 0.34);
    C.pb(1.02, 1.34, 0.52, mats.butsudanWood, cx, 0.88, z1 + 0.32);
    C.pb(0.09, 1.25, 0.08, mats.butsudanWood, cx - 0.48, 0.91, front);
    C.pb(0.09, 1.25, 0.08, mats.butsudanWood, cx + 0.48, 0.91, front);
    C.pb(1.16, 0.11, 0.62, mats.butsudanWood, cx, 1.57, z1 + 0.34);
    C.pb(1.04, 0.1, 0.68, mats.butsudanWood, cx, 1.67, z1 + 0.36);
    C.blk(x0 + 0.25, z1, x0 + 1.35, z1 + 0.65);
    const inner = C.wall(0.78, 1.18, mats.butsudanGold, cx, 0.98, front + 0.006);
    inner.rotation.y = 0;

    // 彫刻扉は左右へ開いた状態にし、正面を塞がずに仏壇らしい厚みを見せる。
    C.pb(0.34, 1.2, 0.055, mats.butsudanDoor, cx - 0.68, 0.94, front + 0.08, -0.2);
    C.pb(0.34, 1.2, 0.055, mats.butsudanDoor, cx + 0.68, 0.94, front + 0.08, 0.2);

    // 内陣の屋根と三段棚を別部品にし、金箔の平面だけに見えない奥行きを作る。
    C.pb(0.7, 0.08, 0.13, mats.butsudanGold, cx, 1.42, front + 0.075);
    C.pb(0.58, 0.07, 0.11, mats.butsudanGold, cx, 1.34, front + 0.09);
    C.pb(0.08, 0.54, 0.08, mats.butsudanGold, cx - 0.29, 1.09, front + 0.1);
    C.pb(0.08, 0.54, 0.08, mats.butsudanGold, cx + 0.29, 1.09, front + 0.1);
    for (const [y, w, d] of [[0.78, 0.8, 0.2], [0.58, 0.88, 0.24], [0.38, 0.94, 0.28]]) {
      C.pb(w, 0.055, d, mats.altarCloth, cx, y, front + d / 2);
    }

    // 位牌は台座・札・丸い頂部を分け、前後二列で「数が多すぎる」部屋の設定を形にする。
    const ihai = (px, y, pz, s) => {
      C.pb(0.13 * s, 0.045, 0.07, mats.ihai, px, y, pz);
      C.pb(0.085 * s, 0.2 * s, 0.045, mats.ihai, px, y + 0.12 * s, pz);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.052 * s, 8, 6), mats.ihai);
      top.scale.y = 1.25; top.position.set(px, y + 0.23 * s, pz); C.g.add(top);
    };
    for (let i = 0; i < 5; i++) ihai(cx - 0.3 + i * 0.15, 0.8, front + 0.13, 0.88);
    for (let i = 0; i < 4; i++) ihai(cx - 0.225 + i * 0.15, 0.59, front + 0.18, 0.72);

    // 吊灯籠は金属の笠と乳白色の灯りを分け、暗い部屋でも左右対称の祭壇だと分かるようにする。
    for (const sx of [-1, 1]) {
      const px = cx + sx * 0.34;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), mats.darksteel);
      cord.position.set(px, 1.28, front + 0.16); C.g.add(cord);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.altarLamp);
      lamp.scale.y = 1.25; lamp.position.set(px, 1.13, front + 0.16); C.g.add(lamp);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 10), mats.butsudanGold);
      shade.position.set(px, 1.22, front + 0.16); C.g.add(shade);
    }

    // 香炉・ろうそく・供物まで置き、調べたときの「まだ温かい灰」が目で確かめられるようにする。
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.1, 12), mats.butsudanGold);
    burner.position.set(cx, 0.47, front + 0.28); C.g.add(burner);
    for (const sx of [-1, 1]) {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.18, 8), mats.candleWax);
      candle.position.set(cx + sx * 0.26, 0.53, front + 0.27); C.g.add(candle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 8), mats.candleFlame);
      flame.position.set(cx + sx * 0.26, 0.655, front + 0.27); C.g.add(flame);
    }
    for (let i = 0; i < 3; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22 - i * 0.035, 5), mats.incense);
      stick.position.set(cx - 0.025 + i * 0.025, 0.59 - i * 0.017, front + 0.28); C.g.add(stick);
    }
    for (const sx of [-1, 1]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.065, 12), mats.porcelain);
      bowl.position.set(cx + sx * 0.15, 0.835, front + 0.24); C.g.add(bowl);
    }

    // 上部の欄間と遺影を額縁で囲み、仏壇の上だけが空白になる不自然さをなくす。
    C.wall(1.18, 0.36, mats.butsudanDoor, cx, 2.06, z1 + 0.035);
    for (const sx of [-1, 1]) {
      // 添付写真の房飾りを立体化し、暗い中でも欄間から祭壇まで視線が縦につながるようにする。
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.25, 6), mats.darkwood);
      cord.position.set(cx + sx * 0.4, 2.05, z1 + 0.14); C.g.add(cord);
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 10), mats.darkwood);
      tassel.rotation.x = Math.PI; tassel.position.set(cx + sx * 0.4, 1.86, z1 + 0.14); C.g.add(tassel);
    }
    C.pb(0.48, 0.6, 0.045, mats.frame, cx, 1.9, z1 + 0.09);
    C.wall(0.4, 0.51, mats.portrait, cx, 1.9, z1 + 0.12);
    // 座布団
    C.pb(0.6, 0.09, 0.6, mats.cushion, x0 + 0.8, 0.05, z1 + 1.3);
    C.pb(0.6, 0.09, 0.6, mats.cushion, x0 + 1.6, 0.05, z1 + 1.3);
    // 花立てと線香
    C.pb(0.09, 0.22, 0.09, mats.steel, x0 + 0.42, 0.98, z1 + 0.58);
    C.pb(0.09, 0.22, 0.09, mats.steel, x0 + 1.18, 0.98, z1 + 0.58);
    lowTable(C, dx + 0.9, zMid - 1.5);
    C.fx.push({ kind: "portrait", mesh: inner, x: x0 + 0.8, z: z1 + 0.6 });
    C.detailAt = [x0 + 0.8, z1 + 1.05];
  },

  // 引っ越しの途中
  boxes(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    const spots = [
      [x0 + 0.7, z1 + 0.6, 3], [x0 + 1.5, z1 + 0.7, 2], [x1 - 0.8, z1 + 0.9, 3],
      [dx, zMid - 1.2, 2], [x0 + 0.6, zMid - 2.2, 1], [x1 - 1.0, zMid - 2.4, 2],
    ];
    spots.forEach(([px, pz, n]) => {
      for (let i = 0; i < n; i++) {
        const s = 0.52 - i * 0.04;
        C.pb(s, 0.42, s, mats.cardboard, px + (Math.random() - 0.5) * 0.1, 0.21 + i * 0.42, pz, (Math.random() - 0.5) * 0.5);
      }
      C.blk(px - 0.32, pz - 0.32, px + 0.32, pz + 0.32);
    });
    C.detailAt = [x0 + 0.7, z1 + 1.25];
  },

  // 子ども部屋
  child(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    // 学習机と椅子
    cabinet(C,1.15,.72,.6,x0+.9,z1+.45);
    for(const side of [-1,1])C.pb(.035,.64,.24,mats.wood,x0+.9+side*.55,1.055,z1+.23);
    for(const y of [1.04,1.36])C.pb(1.12,.035,.25,mats.wood,x0+.9,y,z1+.23);
    for(let j=0;j<9;j++)C.pb(.056,.22,.16,[mats.notebook,mats.satchel,mats.envelope][j%3],x0+.48+j*.065,1.168,z1+.24);
    C.blk(x0 + 0.3, z1, x0 + 1.5, z1 + 0.8);
    deskChair(C,x0+.9,z1+1.19);
    // ランドセル
    C.pb(0.3, 0.36, 0.22, mats.satchel, x0 + 1.7, 0.18, z1 + 0.9);
    // 本棚
    const shelf=new THREE.Group();shelf.userData.furniture='bookshelf';shelf.position.set(x1-.5,0,z1+.3);C.g.add(shelf);
    put(shelf,box(.8,1.5,.035,mats.darkwood),0,.75,-.13);
    for(const x of [-.38,.38])put(shelf,box(.04,1.5,.3,mats.wood),x,.75,0);
    for(const y of [.035,.4,.77,1.14,1.48])put(shelf,box(.8,.035,.3,mats.wood),0,y,0);
    for(let row=0;row<3;row++)for(let i=0;i<8;i++) {
      const h=.21+((i*3+row)%5)*.019;
      put(shelf,box(.052,h,.18,[mats.notebook,mats.darkwood,mats.envelope][(i+row)%3]),-.30+i*.079,.4+row*.37+.018+h/2,.025);
    }
    C.blk(x1 - 0.9, z1, x1 - 0.1, z1 + 0.5);
    // 柱の傷
    for (let i = 0; i < 12; i++) {
      C.pb(0.16, 0.012, 0.012, mats.scar, x1 - 0.04, 0.62 + i * 0.11, zMid - 0.4);
    }
    // 落書き
    C.wall(1.5, 1.0, mats.scribble, dx, 0.85, z1 + 0.04);
    lowTable(C, dx + 0.4, zMid - 1.9);
    C.detailAt = [x1 - 0.55, zMid - 0.5];
  },

  // 空室
  empty(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    // 畳に焼きついた家財の跡
    const stain = (px, pz, w, d) => {
      const m = plane(w, d, mats.stain);
      m.rotation.x = -Math.PI / 2;
      m.position.set(px, 0.022, pz);
      C.g.add(m);
      return m;
    };
    stain(x0 + 1.0, z1 + 0.5, 1.6, 0.6);      // 箪笥
    stain(dx, zMid - 1.6, 1.0, 1.0);           // 卓袱台
    stain(x1 - 0.9, zMid - 2.4, 0.9, 0.5);
    // 人がひとり、ずっと座っていた形
    const sit = stain(x1 - 1.1, z1 + 1.1, 0.55, 0.75);
    sit.material = C.mats.stainDark;
    C.fx.push({ kind: "shape", mesh: sit, x: x1 - 1.1, z: z1 + 1.1 });
    C.detailAt = [x1 - 1.1, z1 + 1.75];
  },

  // ゴミ袋の山
  trash(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    for (let i = 0; i < 16; i++) {
      const px = x0 + 0.5 + Math.random() * (D.UNIT_W - 1.0);
      const pz = z1 + 0.4 + Math.random() * 2.4;
      const r = 0.24 + Math.random() * 0.16;
      garbageBag(C,r,px,pz,i*2.399);
      if (i % 3 === 0) C.blk(px - r, pz - r, px + r, pz + r);
    }
    garbageBag(C,.40,dx,z1+1.2,2.7);
    const top = garbageBag(C,.30,dx,z1+1.2,.6,.47);
    C.fx.push({ kind: "sink", mesh: top, y0: .47, x: dx, z: z1+1.2 });
    C.detailAt = [dx, z1 + 1.9];
  },

  // 水回り
  bath(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    // 洗濯機
    C.pb(0.62, 0.92, 0.62, mats.appliance, x0 + 0.6, 0.46, zMid - 0.6);
    C.pb(.54,.025,.39,mats.darksteel,x0+.6,.927,zMid-.56);
    C.pb(.48,.02,.34,mats.porcelain,x0+.6,.947,zMid-.56);
    C.pb(.53,.055,.09,mats.porcelain,x0+.6,.945,zMid-.84);
    for(let i=0;i<3;i++)C.pb(.035,.009,.022,mats.darksteel,x0+.47+i*.065,.978,zMid-.84);
    C.pb(.12,.01,.018,mats.steel,x0+.6,.962,zMid-.39);
    C.blk(x0 + 0.25, zMid - 0.95, x0 + 0.95, zMid - 0.25);
    // 洗面台と鏡
    cabinet(C,.8,.75,.45,x1-.6,zMid-.6);
    const basin=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.10,.006],[.17,.045],[.20,.10],[.23,.12],[.245,.10]].map(([r,y])=>new THREE.Vector2(r,y)),32),mats.porcelain);
    basin.scale.x=1.35;put(C.g,basin,x1-.6,.77,zMid-.6);
    C.pb(.025,.22,.025,mats.steel,x1-.6,.92,zMid-.78);
    C.pb(.025,.025,.09,mats.steel,x1-.6,1.02,zMid-.745);
    C.blk(x1 - 1.0, zMid - 0.85, x1 - 0.2, zMid - 0.35);
    const mir = C.wall(0.55, 0.7, mats.mirror, x1 - 0.05, 1.45, zMid - 0.6, -Math.PI / 2);
    addGhost(C, mir, x1 - 0.12, 1.35, zMid - 0.6, -Math.PI / 2, 0.5, 1.0);
    // 共通の浴室を使うため、この型は脱衣所の生活感だけを足す。
    C.fx.push({ kind: "water", x: dx, z: z1 + 0.8 });
    C.detailAt = [dx, z1 + 0.85];
  },

  // 姿見
  mirrors(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    const specs = [
      [x0 + 0.12, 1.15, z1 + 1.4, Math.PI / 2, 0.75, 1.75],
      [x1 - 0.12, 1.15, z1 + 2.1, -Math.PI / 2, 0.75, 1.75],
      [dx + 1.44, 1.1, z1 + 0.008, 0, 0.7, 1.6],
    ];
    specs.forEach(([px, py, pz, ry, w, h]) => {
      // 壁から手前へ出す向き
      const nx = ry === 0 ? 0 : (ry > 0 ? 1 : -1);
      const nz = ry === 0 ? 1 : 0;
      // 枠（少し厚みを持たせると鏡に見えます）
      const fr = box(ry === 0 ? w + 0.11 : 0.07, h + 0.11, ry === 0 ? 0.07 : w + 0.11, mats.frame);
      fr.position.set(px + nx * 0.035, py, pz + nz * 0.035);
      C.g.add(fr);
      const m = C.wall(w, h, mats.mirror, px + nx * 0.075, py, pz + nz * 0.075, ry);
      addGhost(C, m, px + nx * 0.09, py - 0.10, pz + nz * 0.09, ry, w * 0.66, h * 0.80);
      C.blk(px - (ry === 0 ? w / 2 : 0.1), pz - (ry === 0 ? 0.1 : w / 2), px + (ry === 0 ? w / 2 : 0.1), pz + (ry === 0 ? 0.1 : w / 2));
    });
    lowTable(C, dx - 0.6, zMid - 1.8);
    C.detailAt = [x0 + 0.95, z1 + 1.4];
  },

  // 万年床
  futon(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    C.pb(1.15, 0.09, 1.95, mats.futon, dx - 0.5, 0.05, z1 + 1.3);
    const kake = C.pb(1.17, 0.135, 1.51, mats.futon2, dx - 0.5, 0.161, z1 + 1.12);
    pillow(C.g,.62,dx-.5,.185,z1+2.1);
    C.blk(dx - 1.15, z1 + 0.3, dx + 0.15, z1 + 2.3);
    // ふくらみ
    const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), mats.futon2);
    bulge.scale.set(1.0, 0.42, 1.75);
    bulge.position.set(dx - 0.5, 0.16, z1 + 1.25);
    C.g.add(bulge);
    C.fx.push({ kind: "bulge", mesh: bulge, y0: 0.16 });
    // 小さなテレビと灰皿
    C.pb(0.5, 0.42, 0.42, mats.appliance, x1 - 0.5, 0.21, z1 + 0.4);
    C.pb(0.2, 0.05, 0.2, mats.porcelain, dx + 0.7, 0.03, z1 + 1.4);
    C.detailAt = [dx + 0.35, z1 + 1.3];
  },

  // 花
  flowers(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    // 棚
    for(const side of [-1,1])C.pb(.055,1.57,.35,mats.wood,dx+side*1.07,.785,z1+.2);
    C.pb(2.2, 0.06, 0.34, mats.wood, dx, 0.95, z1 + 0.2);
    C.pb(2.2, 0.06, 0.34, mats.wood, dx, 1.45, z1 + 0.2);
    C.blk(dx - 1.2, z1, dx + 1.2, z1 + 0.4);
    const vase = (px, py, pz, h, c) => {
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, h, 10), c);
      v.position.set(px, py + h / 2, pz);
      C.g.add(v);
      // 枯れた茎
      for (let k = 0; k < 3; k++) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.235, 6), mats.driedStem);
        s.position.set(px + (Math.random() - 0.5) * 0.07, py + h + 0.095, pz + (Math.random() - 0.5) * 0.05);
        s.rotation.z = (Math.random() - 0.5) * 0.5;
        C.g.add(s);
        const bud=new THREE.Mesh(new THREE.IcosahedronGeometry(.031,0),mats.driedStem);
        bud.position.copy(s.position);bud.position.x-=.115*Math.sin(s.rotation.z);bud.position.y+=.115*Math.cos(s.rotation.z);C.g.add(bud);
      }
    };
    for (let i = 0; i < 5; i++) vase(dx - 0.9 + i * 0.45, 0.98, z1 + 0.2, 0.2, mats.porcelain);
    for (let i = 0; i < 4; i++) vase(dx - 0.7 + i * 0.45, 1.48, z1 + 0.2, 0.18, mats.porcelain);
    // 床の供花
    for (let i = 0; i < 4; i++) vase(x0 + 0.6 + i * 0.42, 0.02, z1 + 1.3, 0.22, mats.porcelain);
    lowTable(C, dx + 0.5, zMid - 1.7);
    C.detailAt = [dx, z1 + 0.95];
  },

  // 物置（奥へは行けない）
  storage(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    // 積み上がった家財で、奥をふさぐ
    for (let i = 0; i < 9; i++) {
      const px = x0 + 1.07 + (i % 3) * 1.78;
      const py = .34 + Math.floor(i / 3) * .68;
      C.pb(1.5, 0.68, 0.55, i % 2 ? mats.wood : mats.cardboard, px, py, z1 + 1.05, (Math.random() - 0.5) * 0.12);
    }
    C.blk(x0, z1 + 0.6, x1, z1 + 1.5);
    // すきま
    const eyes = new THREE.Group();
    [-0.06, 0.06].forEach((o) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mats.eye);
      e.position.set(dx + o, 1.05, z1 + 0.72);
      eyes.add(e);
    });
    C.g.add(eyes);
    C.fx.push({ kind: "eyes", mesh: eyes, x: dx, z: z1 + 0.72 });
    lowTable(C, dx, zMid - 2.0);
    C.detailAt = [dx, z1 + 1.85];
  },

  // 管理人の詰所
  office(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    cabinet(C,1.9,1.85,.4,x0+1.1,z1+.25);
    C.blk(x0 + 0.15, z1, x0 + 2.05, z1 + 0.5);
    // スチール机と椅子
    const deskX=x1-.9,deskZ=z1+1.1;
    C.pb(1.3,.055,.65,mats.appliance,deskX,.72,deskZ);
    for(const xx of [-.56,.56])for(const zz of [-.24,.24])C.pb(.045,.69,.045,mats.darksteel,deskX+xx,.35,deskZ+zz);
    cabinet(C,.38,.50,.57,deskX+.39,deskZ,.18);
    C.blk(x1 - 1.6, z1 + 0.75, x1 - 0.2, z1 + 1.45);
    deskChair(C,deskX,z1+1.86);
    // 貼り紙
    C.wall(0.42, 0.52, mats.notice, x1 - 0.05, 1.6, z1 + 1.2, -Math.PI / 2);
    C.itemAt = [deskX-.31,deskZ+.14];
    lowTable(C, dx, zMid - 1.4);
    C.detailAt = [x0 + 1.1, z1 + 0.95];
  },

  // テレビがついている
  tv(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    cabinet(C,.9,.5,.42,dx,z1+.5);
    const body = C.pb(0.82, 0.68, 0.62, mats.appliance, dx, 0.84, z1 + 0.5);
    C.blk(dx - 0.5, z1 + 0.15, dx + 0.5, z1 + 0.85);
    C.pb(.78,.62,.036,mats.darksteel,dx,.84,z1+.822);
    const screen=C.wall(.60,.46,mats.tvScreen,dx-.06,.86,z1+.845);
    for(const y of [.76,.9,1.04]){
      const dial=new THREE.Mesh(new THREE.CylinderGeometry(.034,.034,.025,16),mats.kitchenSteel);
      dial.rotation.x=Math.PI/2;dial.position.set(dx+.316,y,z1+.855);C.g.add(dial);
    }
    const glow = new THREE.PointLight(0xaebfd0, 2.2, 4.5, 1.8);
    glow.position.set(dx, 0.95, z1 + 1.1);
    C.g.add(glow);
    C.fx.push({ kind: "static", mesh: screen, light: glow, x: dx, z: z1 + 1.0 });
    // 座布団と卓
    C.pb(0.6, 0.09, 0.6, mats.cushion, dx, 0.05, z1 + 2.0);
    lowTable(C, dx + 1.1, z1 + 2.0);
    C.detailAt = [dx, z1 + 1.5];
  },

  // ぬいぐるみ
  dolls(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    for(const side of [-1,1])C.pb(.055,1.42,.31,mats.wood,dx+side*1.12,.71,z1+.18);
    C.pb(2.3, 0.06, 0.3, mats.wood, dx, 0.85, z1 + 0.18);
    C.pb(2.3, 0.06, 0.3, mats.wood, dx, 1.32, z1 + 0.18);
    C.blk(dx - 1.2, z1, dx + 1.2, z1 + 0.35);
    const made = [];
    const doll = (px, py, facing) => {
      const grp = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mats.plush);
      b.scale.set(1, 1.15, 0.9); b.position.y = 0.1;
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.plush);
      h.position.y = 0.26;
      const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), mats.eye);
      e1.position.set(-0.028, 0.28, 0.068);
      const e2 = e1.clone(); e2.position.x = 0.028;
      grp.add(b, h, e1, e2);
      grp.position.set(px, py, z1 + 0.18);
      grp.rotation.y = facing ? 0 : Math.PI;   // ほとんどが壁を向いている
      C.g.add(grp);
      made.push(grp);
    };
    for (let i = 0; i < 5; i++) doll(dx - 0.9 + i * 0.45, 0.88, i === 3);
    for (let i = 0; i < 4; i++) doll(dx - 0.7 + i * 0.45, 1.35, false);
    C.fx.push({ kind: "turned", dolls: made, x: dx, z: z1 + 0.6 });
    // 学習机
    writingTable(C,1,.7,.55,x1-.7,zMid-.6);
    C.blk(x1 - 1.25, zMid - 0.9, x1 - 0.15, zMid - 0.3);
    C.detailAt = [dx, z1 + 1.0];
  },

  // 四〇四号室（母の手紙）
  letter(C) {
    const { mats, dx, x0, x1, z1, zMid } = C;
    // 文机の上に、封を切っていない手紙
    writingTable(C,.95,.32,.5,dx,zMid-1.4);
    C.blk(dx - 0.55, zMid - 1.7, dx + 0.55, zMid - 1.1);
    C.memoAt = [dx, zMid - 1.4];
    C.pb(0.6, 0.09, 0.6, mats.cushion, dx, 0.05, zMid - 2.1);
    // 布団のふくらみ
    C.pb(1.15, 0.09, 1.9, mats.futon, x1 - 1.1, 0.05, z1 + 1.2);
    const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), mats.futon2);
    bulge.scale.set(1.0, 0.4, 1.7);
    bulge.position.set(x1 - 1.1, 0.15, z1 + 1.15);
    C.g.add(bulge);
    C.blk(x1 - 1.7, z1 + 0.25, x1 - 0.5, z1 + 2.15);
    C.fx.push({ kind: "bulge", mesh: bulge, y0: 0.15 });
    buildDresser(C,1.64,C.H,.5,x0+1.1,z1+.26);
    C.blk(x0 + 0.28, z1, x0 + 1.92, z1 + 0.5);
    C.detailAt = [dx - 0.9, zMid - 1.6];
  },

  // 五〇四号室（自宅）
  home(C) {
    const { mats, dx, x0, x1, z1, zMid, H } = C;
    // 母の机（ノートが置いてある）
    writingTable(C,1,.7,.59,x0+1,z1+.8);
    C.blk(x0 + 0.4, z1 + 0.5, x0 + 1.6, z1 + 1.1);
    C.goalAt = [x0 + 1.0, z1 + 0.8];
    // 押し入れ・ちゃぶ台・座布団
    buildDresser(C,1.64,H,.5,x1-1.1,z1+.26);
    C.blk(x1 - 1.92, z1, x1 - 0.28, z1 + 0.5);
    lowTable(C, dx, zMid - 1.5);
    if(mats.style!=="japanese")C.pb(.55,.09,.55,mats.cushion,dx-.88,.05,zMid-1.5);
    // 灰皿の上の線香
    C.pb(.14,.028,.14,mats.porcelain,dx+.29,.404,zMid-1.34);
    C.detailAt = [dx + 0.55, zMid - 2.1];
  },
};

function writingTable(C,w,h,d,x,z) {
  C.pb(w,.045,d,C.mats.wood,x,h-.022,z);
  for(const xx of [-w/2+.05,w/2-.05])for(const zz of [-d/2+.05,d/2-.05])C.pb(.06,h-.045,.06,C.mats.darkwood,x+xx,(h-.045)/2,z+zz);
  C.pb(w-.12,.11,d-.06,C.mats.darkwood,x,h-.105,z);
  C.pb(w-.15,.075,.025,C.mats.wood,x,h-.10,z+d/2-.01);
  C.pb(.12,.016,.025,C.mats.steel,x,h-.10,z+d/2+.014);
}

function lowTable(C, px, pz) { styledTable(C, px, pz); }

// 鏡にうつるもの（ふだんは見えない）
function addGhost(C, mirror, px, py, pz, ry, w, h) {
  mirror.userData.mirrorSurface=true;
  const tall = mirror.geometry.parameters.height > 1.2;
  const height = tall ? mirror.geometry.parameters.height * .91 : mirror.geometry.parameters.height * .94;
  const width = tall ? height * (1.4 / 2.2) : height * 1.4;
  // Full-length figures fit inside a standing mirror; small mirrors crop the torso.
  const geometry = new THREE.PlaneGeometry(Math.min(width, mirror.geometry.parameters.width * .96), height);
  const uv=geometry.attributes.uv, cropY=tall?1:.45, cropX=(geometry.parameters.width/height)/(1.4/2.2)*cropY;
  for(let i=0;i<uv.count;i++){uv.setX(i,.5+(uv.getX(i)-.5)*cropX);if(!tall)uv.setY(i,.55+uv.getY(i)*cropY);}
  const mat = new THREE.MeshBasicMaterial({ transparent:true, opacity:0, depthWrite:false, toneMapped:false });
  const m = new THREE.Mesh(geometry,mat);m.userData.mirrorOverlay=true;
  m.position.copy(mirror.position); m.position.x+=Math.sin(ry)*.012; m.position.z+=Math.cos(ry)*.012;
  m.rotation.y=ry||0; C.g.add(m);
  const reflection = new THREE.Mesh(geometry.clone(),mat.clone()); reflection.visible=false;reflection.material.opacity=.82;reflection.userData.mirrorOverlay=true;
  reflection.position.copy(m.position); reflection.rotation.copy(m.rotation); C.g.add(reflection);
  const effect={kind:'mirror',mesh:m,reflection,mirror,x:px,z:pz,t:6+Math.random()*8};
  C.fx.push(effect);return effect;
}

/* ---------- 階段室 ---------- */

function ageConcrete(mesh,offset){
  const {width,height}=mesh.geometry.parameters;
  const left=mesh.geometry.attributes.uv.getX(0),right=mesh.geometry.attributes.uv.getX(1);
  shadePlane(mesh,Math.ceil(width*6),20,(u,v)=>{
    const x=u+offset,y=v+height/2;
    const damp=Math.exp(-y*3.7)*(.52+.21*Math.sin(7*x)+.1*Math.cos(x*16));
    const streak=Math.pow(Math.max(0,Math.cos(x*4.6)),8)*Math.exp(-(height-y)*2.8);
    const tone=1-damp-.24*streak;
    return [tone*(1-.07*damp),tone,tone*(1-.29*damp)];
  });
  const uv=mesh.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setX(i,left+(right-left)*uv.getX(i));
}

function buildStair(g, col, inter, floorDef, mats, canExit) {
  const { STAIR_X0: x0, STAIR_X1: x1, STAIR_Z0: z0, STAIR_Z1: z1 } = D;
  const H = 2.9;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  // Leave an actual opening for the descending flight.
  const landing=(a,b,c,d)=>{
    const tile=plane(b-a,d-c,mats.fstair);
    tile.rotation.x=-Math.PI/2;
    put(g,tile,(a+b)/2,.01,(c+d)/2);
  };
  // Fill the recess between the landing and the corridor, including the soffit.
  const depth=-x1, span=D.CORR_Z1;
  put(g,box(depth+.01,.08,span,mats.fstair),x1/2,-.03,span/2);
  put(g,box(depth+.01,H-D.CEIL,span,mats.wall),x1/2,(H+D.CEIL)/2,span/2);
  for(const z of [-.055,span+.055])put(g,box(depth+.01,H,.11,mats.wall),x1/2,H/2,z);
  for(const [a,b] of [[z0,0],[span,z1]])put(g,box(.08,H,b-a,mats.wall),x1,H/2,(a+b)/2);

  const cl = plane(x1 - x0, z1 - z0, mats.ceil);
  cl.rotation.x = Math.PI / 2;
  put(g, cl, cx, H, cz);

  const mk = (w, rotY, px, pz) => {
    const m = plane(w, H, mats.wall);
    ageConcrete(m,px+pz);
    m.rotation.y = rotY;
    put(g, m, px, H / 2, pz);
  };
  mk(z1 - z0, Math.PI / 2, x0, cz);
  mk(x1 - x0, 0, cx, z0);
  mk(x1 - x0, Math.PI, cx, z1);

  col.add(x0 - 0.2, z0 - 0.2, x0, z1 + 0.2, "stair");
  col.add(x0 - 0.2, z0 - 0.2, x1 + 0.2, z0, "stair");
  col.add(x0 - 0.2, z1, x1 + 0.2, z1 + 0.2, "stair");

  // 部屋の使いかた
  //   z が小さいほう … 上りの段
  //   まんなか　　　 … 踊り場（廊下への出入口はここ）
  //   z が大きいほう … 下りの段
  const SX0 = x0 + 0.7, SX1 = x1 - 1.25;     // 段の左右の端
  const rise = 0.185, run = 0.30;
  const upZ0 = z0 + 0.05, upZ1 = upZ0 + 1.25;
  const dnZ1 = z1 - 0.05, dnZ0 = dnZ1 - 1.25;

  if(floorDef.n>1){
    landing(x0,x1,z0,dnZ0);
    landing(x0,SX0,dnZ0,dnZ1);
    landing(SX1,x1,dnZ0,dnZ1);
    landing(x0,x1,dnZ1,z1);
  }else landing(x0,x1,z0,z1);
  const rail=(z,count,dir)=>{
    const length=count*run,height=count*rise;
    const bar=box(Math.hypot(length,height)+.04,.046,.046,mats.steel);
    bar.rotation.z=-dir*Math.atan2(rise,run);
    put(g,bar,SX1-length/2,.91+dir*height/2,z);
    for(let i=0;i<=count;i+=2){
      const y=dir*i*rise;
      put(g,box(.037,.92,.037,mats.steel),SX1-i*run,y+.46,z);
    }
  };

  // 上りの段（-x へ向かって上がる）
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const y = rise * (i + 1);
    const x = SX1 - 0.15 - i * run;
    put(g, box(run, 0.05, upZ1 - upZ0, mats.fstair), x, y - 0.025, (upZ0 + upZ1) / 2);
    put(g,box(run,y-.05,upZ1-upZ0,mats.wall),x,(y-.05)/2,(upZ0+upZ1)/2);
  }
  col.add(x0, upZ0 - 0.1, SX1, upZ1, "stair");
  // 段の脇の手すり
  rail(upZ1-.045,steps,1);
  const topX=SX1-steps*run;
  put(g,box(topX-x0,rise*steps,upZ1-upZ0,mats.wall),(topX+x0)/2,rise*steps/2,(upZ0+upZ1)/2);

  if (floorDef.n > 1) {
    // 二階以上だけに下降階段を作り、一階の下に存在しない空間を見せない。
    const width=dnZ1-dnZ0;
    const hole=plane(SX1-SX0,width);
    hole.rotation.x=-Math.PI/2;
    put(g,hole,(SX0+SX1)/2,-steps*rise-.02,(dnZ0+dnZ1)/2);
    for(const z of [dnZ0-.025,dnZ1+.025])
      put(g,box(SX1-SX0,1.6,.05,mats.wall),(SX0+SX1)/2,-.79,z);
    put(g,box(.05,1.6,width,mats.darksteel),SX0-.025,-.79,(dnZ0+dnZ1)/2);
    for(let i=0;i<steps;i++){
      const y=-rise*(i+1),x=SX1-(i+.5)*run;
      put(g,box(run,.05,width,mats.fstair),x,y-.025,(dnZ0+dnZ1)/2);
      put(g,box(.04,rise+.01,width,mats.wall),x+run/2,y+rise/2,(dnZ0+dnZ1)/2);
    }
    // Guard the open side at landing height all the way to the bottom step.
    put(g,box(SX1-SX0,.045,.045,mats.steel),(SX0+SX1)/2,.94,dnZ0-.024);
    for(let i=0;i<=4;i++)
      put(g,box(.035,.94,.035,mats.steel),SX0+(SX1-SX0)*i/4,.47,dnZ0-.024);
    col.add(SX0,dnZ0,SX1,dnZ1+.1,"stair");
  } else {
    // 一階の下降階段の代わりに外扉を置き、帰還の目的地を見た目でも分かるようにする。
    const exitDoor = box(0.09, 2.08, 1.08, mats.darksteel);
    put(g, exitDoor, x0 + 0.05, 1.04, (dnZ0 + dnZ1) / 2);
    put(g, box(0.05, 0.07, 0.07, mats.steel), x0 + 0.13, 1.02, (dnZ0 + dnZ1) / 2 - 0.34);
    inter.push({
      x: x0 + 0.82, y: 1.05, z: (dnZ0 + dnZ1) / 2, r: 1.35,
      kind: "exit", label: canExit ? "外へ出る" : "調べる",
    });
  }

  // 階数のプレート（廊下から入って、正面に見える位置）
  const pl = plane(0.5, 0.5, new THREE.MeshLambertMaterial({ map: TX.floorPlate(floorDef.n) }));
  pl.rotation.y = Math.PI / 2;
  put(g, pl, x0 + 0.04, 1.62, cz);

  // 裸電球
  const bulbOn = !floorDef.lightsOut && floorDef.stairTask !== "breaker";
  put(g, box(0.05, 0.22, 0.05, mats.steel), x1 - 1.5, H - 0.11, cz);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8),
    new THREE.MeshBasicMaterial({ color: bulbOn ? 0xffe6b0 : 0x1a1815 })
  );
  put(g, bulb, x1 - 1.5, H - 0.26, cz);
  const bulbLight = new THREE.PointLight(0xffd9a0, bulbOn ? 6 : 0, 8, 1.7);
  bulbLight.position.set(x1 - 1.5, H - 0.3, cz);
  g.add(bulbLight);

  // 上る／下りる
  inter.push({
    x: (SX0 + SX1) / 2 + 0.6, y: 1.0, z: upZ1 + 0.15, r: 1.7,
    kind: "up", label: "上る",
  });
  if (floorDef.n > 1) {
    inter.push({
      x: (SX0 + SX1) / 2 + 0.6, y: 1.0, z: dnZ0 - 0.15, r: 1.7,
      kind: "down", label: "下りる",
    });
  }

  // 廊下へ出る鉄扉。はじめは開いています（閉めると、向こうから入って来られません）
  const SD_SHUT = -Math.PI / 2;          // 出入口をふさぐ角度
  const SD_OPEN = -Math.PI / 2 - 1.5;    // 階段室の側へ開いた角度
  const dm = new THREE.MeshLambertMaterial({ color: 0x4a504c });
  const door = box(1.0, D.DOOR_H, 0.07, dm);
  const pivot = new THREE.Group();
  pivot.position.set(x1, 0, cz - 0.9);
  door.position.set(0.5, D.DOOR_H / 2, 0);
  pivot.add(door);
  pivot.rotation.y = SD_OPEN;
  g.add(pivot);

  const sdoor = { pivot, open: true, col: null, cz, shut: SD_SHUT, opened: SD_OPEN };
  inter.push({
    x: x1 - 0.5, y: 1.1, z: cz - 0.45, r: 1.3,
    kind: "sdoor", sdoor, label: "扉を閉める",
  });

  // 扉のわきの壁（出入口の分だけ穴をあける）
  const upperH = H - D.DOOR_H;
  const up = plane(z1 - z0, upperH, mats.wall);
  up.rotation.y = -Math.PI / 2;
  put(g, up, x1, D.DOOR_H + upperH / 2, cz);
  const seg1 = plane(Math.abs((cz - 0.9) - z0), D.DOOR_H, mats.wall);
  seg1.rotation.y = -Math.PI / 2;
  put(g, seg1, x1, D.DOOR_H / 2, (z0 + (cz - 0.9)) / 2);
  const seg2 = plane(Math.abs(z1 - (cz + 0.1)), D.DOOR_H, mats.wall);
  seg2.rotation.y = -Math.PI / 2;
  put(g, seg2, x1, D.DOOR_H / 2, ((cz + 0.1) + z1) / 2);
  col.add(x1 - 0.06, z0, x1 + 0.06, cz - 0.9, "stair");
  col.add(x1 - 0.06, cz + 0.1, x1 + 0.06, z1, "stair");

  return {
    sdoor, bulb, bulbLight, cx, cz,
    spawn: V(x1 - 1.1, 0, cz - 0.3),
  };
}

/* ---------- 一階ぶん ---------- */

export function buildFloor(scene, floorDef, opt) {
  const o = opt || {};
  const lap = o.lap || 0;
  const lapDef = (floorDef.laps && floorDef.laps[Math.min(lap, floorDef.laps.length - 1)]) || null;
  const LEN = lapDef && lapDef.short ? 18 : (floorDef.len || D.CORR_LEN);

  const g = new THREE.Group();
  scene.add(g);
  const col = new Colliders();
  const inter = [];
  const lights = [];
  const doors = [];
  const fx = [];        // 部屋のしかけ（鏡・砂嵐・ふくらみ など）

  /* --- 材料 --- */
  const mats = {
    wall: lam({ map: TX.wallConcrete(4, 1) }),
    corr: lam({ map: TX.wallConcrete(Math.round(LEN / 3), 1) }),
    floor: lam({ map: TX.floorCorridor(Math.round(LEN / 3), 1) }),
    fstair: lam({ map: TX.floorStair(2, 2) }),
    ceil: lam({ map: TX.ceilingPaint(Math.round(LEN / 4), 1) }),
    steel: lam({ map: TX.paintedSteel(), color: 0x9aa0a0 }),
    darksteel: lam({ color: 0x34383a }),
    // 写実素材は室内だけに使い、廊下の既存の読みやすさと軽さは保つ。
    paper: lam({ map: generatedWall, color: 0xc1b6a3 }),
    tatami: lam({ map: generatedTatami, color: 0xb3ad91 }),
    get tile(){const material=lam({ map: TX.tileWall(2, 2) });Object.defineProperty(this,"tile",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    wood: lam({ map: interiorTexture(2, 0), color: 0xb8a590 }),
    fusuma: lam({ map: generatedWall, color: 0xc1b6a3 }),
    notebook: lam({ color: 0x2e3d5c }),
    night: lam({ color: 0x0a1020 }),
    blackhole: new THREE.MeshBasicMaterial({ color: 0x000000 }),

    /* --- 部屋ごとの家財 --- */
    get wood_floor(){const material=lam({ map: TX.flooring(3, 3) });Object.defineProperty(this,"wood_floor",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    bare_floor: lam({ map: TX.floorStair(2, 2), color: 0x8a8a86 }),
    darkwood: lam({ map: interiorTexture(2, 0), color: 0x776655 }),
    gold: lam({ color: 0x6b5a2a }),
    butsudanWood: lam({ map: butsudanTexture(0, 0), color: 0x756353 }),
    butsudanGold: lam({ map: butsudanTexture(1, 0), color: 0x806c42 }),
    butsudanDoor: lam({ map: butsudanTexture(0, 0), color: 0x695749 }),
    ihai: lam({ map: butsudanTexture(0, 1), color: 0x82715b }),
    altarCloth: lam({ map: butsudanTexture(1, 1), color: 0x7c6258 }),
    altarLamp: new THREE.MeshBasicMaterial({ color: 0xb09a67 }),
    candleWax: lam({ color: 0xc8b895 }),
    candleFlame: new THREE.MeshBasicMaterial({ color: 0xb56d30 }),
    incense: lam({ color: 0x2d1b15 }),
    get portrait(){const material=lam({ map: TX.portrait() });Object.defineProperty(this,"portrait",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    cushion: lam({ color: 0x5a3f42 }),
    cardboard: lam({ map: interiorTexture(1, 1), color: 0xb39a78 }),
    appliance: lam({ map: interiorTexture(1, 0), color: 0xb3aea0 }),
    fridgeDoor: lam({ map: interiorTexture(1, 0), color: 0xc4ba9e }),
    fridgeInside: new THREE.MeshBasicMaterial({ color: 0xb8d4d0 }),
    satchel: lam({ color: 0x7a2028 }),
    scar: lam({ color: 0x2a2018 }),
    get scribble(){const material=lam({ map: TX.scribble(), transparent: true });Object.defineProperty(this,"scribble",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    stain: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.30, depthWrite: false }),
    stainDark: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }),
    bag: new THREE.MeshStandardMaterial({ color: 0x151a19, roughness: .48, metalness: 0, bumpMap:plasticGrain(), bumpScale:.0015 }),
    porcelain: ceramic(bathTexture()),
    kitchenSteel: lam({ map: interiorTexture(0, 1), color: 0xb2b0aa }),
    get mirror(){const material=new THREE.MeshBasicMaterial({ map: TX.mirrorGlass(), color: 0xa5b6bd });Object.defineProperty(this,"mirror",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    shade: lam({ color: 0xcdc6b2 }),
    cord: lam({ color: 0xb8b2a2 }),
    get calendar(){const material=lam({ map: TX.calendar() });Object.defineProperty(this,"calendar",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    plate: lam({ color: 0xd8d4c8 }),
    frame: lam({ color: 0x5a4530 }),
    generatedWindow: new THREE.MeshBasicMaterial({ map: generatedWindow }),
    // 写実素材を標準材質へ貼り、照明と視点に応じて明暗が変わる立体物として見せる。
    fridgeInterior: new THREE.MeshBasicMaterial({ map: fridgeInterior }),
    fridgeDoorInside: new THREE.MeshBasicMaterial({ map: fridgeDoorInside, side: THREE.FrontSide }),
    fridgeShelf: new THREE.MeshStandardMaterial({ color: 0x6d7777, transparent: true, opacity: 0.55, roughness: 0.28, metalness: 0.35 }),
    newspaper: lam({ color: 0xbdb49c }),
    frostglass: lam({ color: 0x8f9aa0 }),
    entryFloor: lam({ map: roomSurfaceTexture(0, 0), color: 0xaaa18b }),
    wetWall: new THREE.MeshStandardMaterial({ map: bathTexture(true), color:0xd2d3ce,roughness:.72 }),
    kitchenWall: lam({ map: roomSurfaceTexture(1, 0), color: 0x8f8978 }),
    wetToiletFloor: lam({ map: roomSurfaceTexture(0, 1), color: 0x928575 }),
    wetBathFloor: new THREE.MeshStandardMaterial({ map:bathTexture(true,true), color:0xb6babc,roughness:.64 }),
    wetDoor: lam({ map: wetAreaTexture(0, 1), color: 0xb0b3ad, transparent: true, opacity: 0.88 }),
    roomLight: new THREE.MeshBasicMaterial({ map: wetAreaTexture(1, 1), color: 0xc1b798 }),
    rustedSteel: lam({ color: 0x4d4b46 }),
    drain: lam({ color: 0x242729 }),
    get damp(){const material=new THREE.MeshBasicMaterial({ map: TX.dampStain(), transparent: true, opacity: 0.74, depthWrite: false });Object.defineProperty(this,"damp",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    driedStem: lam({ color: 0x4a4230 }),
    eye: new THREE.MeshBasicMaterial({ color: 0xd8dcc8 }),
    plush: lam({ color: 0x8d6f52 }),
    get tvScreen(){const material=new THREE.MeshBasicMaterial({ map: TX.tvStatic() });Object.defineProperty(this,"tvScreen",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    get notice(){const material=lam({ map: TX.poster(["住民各位", "夜間の物音について", "心当たりのある方は", "管理人室まで"]) });Object.defineProperty(this,"notice",{value:material,enumerable:true,configurable:true,writable:true});return material;},
    envelope: lam({ color: 0xd8d2c0 }),
    letterPaper: lam({ color: 0xe6dfcc }),
    ink: new THREE.MeshBasicMaterial({ color: 0x39352f }),
    key: lam({ color: 0xb89442 }),
    keyTag: lam({ color: 0x6a1820 }),
    lens: new THREE.MeshBasicMaterial({ color: 0xdbe8dc }),
    switchMat: lam({ color: 0x781d22 }),
    futon: lam({ color: 0xa8a196 }),
    futon2: lam({ color: 0x7d7a72 }),
    pillow: lam({ color: 0xbdb6a8 }),
  };

  /* --- 廊下の床・天井 --- */
  const fl = plane(LEN, D.CORR_Z1, mats.floor);
  fl.rotation.x = -Math.PI / 2;
  put(g, fl, LEN / 2, 0, D.CORR_Z1 / 2);

  const cl = plane(LEN, D.CORR_Z1 + 0.4, mats.ceil);
  cl.rotation.x = Math.PI / 2;
  put(g, cl, LEN / 2, D.CEIL, D.CORR_Z1 / 2);

  /* --- 住戸側の壁（扉のところだけ穴をあける） --- */
  const units = (floorDef.units || []).slice(0, lapDef && lapDef.short ? 2 : 5);
  const gap = LEN / (units.length + 1);
  const doorX = units.map((_, i) => gap * (i + 1));

  let cursor = 0;
  const wallSeg = (xa, xb) => {
    if (xb - xa < 0.02) return;
    const m = plane(xb - xa, D.CEIL, mats.corr);
    // Map each wall segment to its own length so concrete grain stays continuous.
    const uv=m.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setX(i,(xa+uv.getX(i)*(xb-xa))/LEN);
    ageConcrete(m,xa);
    put(g, m, (xa + xb) / 2, D.CEIL / 2, D.CORR_Z0);
    col.add(xa, D.CORR_Z0 - 0.12, xb, D.CORR_Z0 + 0.06, "wall");
  };
  doorX.forEach((dx) => {
    wallSeg(cursor, dx - D.DOOR_W / 2);
    // 扉の上の垂れ壁
    const lin = plane(D.DOOR_W, D.CEIL - D.DOOR_H, mats.corr);
    const uv=lin.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(dx+(uv.getX(i)-.5)*D.DOOR_W)/LEN,1-(1-uv.getY(i))*(D.CEIL-D.DOOR_H)/D.CEIL);
    put(g, lin, dx, D.DOOR_H + (D.CEIL - D.DOOR_H) / 2, D.CORR_Z0);
    cursor = dx + D.DOOR_W / 2;
  });
  wallSeg(cursor, LEN);

  /* --- 突き当りの壁 --- */
  const endW = plane(D.CORR_Z1, D.CEIL, mats.wall);
  endW.rotation.y = -Math.PI / 2;
  put(g, endW, LEN, D.CEIL / 2, D.CORR_Z1 / 2);
  const endBlock=col.add(LEN, -0.2, LEN + 0.2, D.CORR_Z1 + 0.2, "wall");

  /* --- 手すり側（腰壁＋鉄の手すり＋外の夜） --- */
  const par = box(LEN, D.PARAPET, 0.16, mats.wall);
  put(g, par, LEN / 2, D.PARAPET / 2, D.CORR_Z1);
  col.add(0, D.CORR_Z1 - 0.1, LEN, D.CORR_Z1 + 0.1, "wall");

  const railTop = box(LEN, 0.05, 0.05, mats.steel);
  put(g, railTop, LEN / 2, D.RAIL, D.CORR_Z1);
  for (let x = 0.6; x < LEN; x += 1.2) {
    put(g, box(0.04, D.RAIL - D.PARAPET, 0.04, mats.steel), x, (D.RAIL + D.PARAPET) / 2, D.CORR_Z1);
  }
  // 天井と腰壁のあいだ、外の闇
  const outer = plane(LEN, D.CEIL - D.PARAPET, new THREE.MeshBasicMaterial({ color: 0x04060c }));
  outer.rotation.y = Math.PI;
  put(g, outer, LEN / 2, (D.CEIL + D.PARAPET) / 2, D.CORR_Z1 + 12);

  // 向かいの棟の窓明かり（ごくわずか）
  if (!floorDef.lightsOut) {
    const winMat = new THREE.MeshBasicMaterial({ color: 0x1a1f14 });
    for (let i = 0; i < 7; i++) {
      if (Math.random() < 0.5) continue;
      const w = plane(0.7, 0.5, winMat);
      w.rotation.y = Math.PI;
      put(g, w, 3 + i * 4.6, 1.5 + (i % 3) * 0.9, D.CORR_Z1 + 11.6);
    }
  }

  /* --- 扉 --- */
  units.forEach((u, i) => {
    const dx = doorX[i];
    const shownNo = lapDef && lapDef.doors ? lapDef.doors : u.no;
    const dmat = lam({ map: TX.doorSteel(shownNo) });
    const mesh = box(D.DOOR_W, D.DOOR_H, 0.07, dmat);
    // 蝶番で開くように、入れ物ごと回す
    const pivot = new THREE.Group();
    pivot.position.set(dx - D.DOOR_W / 2, 0, D.CORR_Z0 - 0.04);
    mesh.position.set(D.DOOR_W / 2, D.DOOR_H / 2, 0);
    pivot.add(mesh);
    // The apartment number belongs only on the outside.
    const inner=plane(D.DOOR_W,D.DOOR_H,mats.steel);
    inner.rotation.y=Math.PI;inner.position.z=-.036;mesh.add(inner);
    const handle=box(.14,.032,.052,mats.darksteel);
    handle.position.set(.325,-.03,-.072);mesh.add(handle);
    const flap=box(.33,.11,.055,mats.darksteel);
    flap.position.set(0,-.39,-.06);mesh.add(flap);
    g.add(pivot);

    const dcol = col.add(dx - D.DOOR_W / 2, D.CORR_Z0 - 0.1, dx + D.DOOR_W / 2, D.CORR_Z0 + 0.06, "door");

    const forced = lapDef && lapDef.open404 && i === 0;
    const canEnter = Boolean(u.enter) || forced;

    const rec = {
      no: shownNo, realNo: u.no, dx, pivot, mesh, col: dcol,
      open: false, canEnter, unit: u, forced, built: false,
    };
    doors.push(rec);

    inter.push({
      x: dx, y: 1.1, z: D.CORR_Z0 + 0.5, r: 1.25,
      kind: "door", door: rec, label: canEnter ? "開ける" : "調べる",
    });

    // 階へ着いた瞬間は全戸を閉め、扉の変化は歩き始めてから怪異として見せる。

    if (canEnter) {
      // 近くの一戸を先に準備し、開扉時に登録する。
      const useUnit = forced ? { no: 404, enter: true, memo: "m5" } : u;
      const room = ROOMS[useUnit.no] || ROOMS[u.no] || { kind: "kitchen", floor: "tatami" };
      rec.room = room;
      // Geometry can be prepared before opening. Keep all gameplay state private until entry.
      let pending;
      rec.prepare=()=>{
        if(rec.built || pending)return;
        const interior=new THREE.Group(), walls=new Colliders(), actions=[], effects=[];
        const bounds=buildUnit(interior,walls,actions,useUnit,dx,mats,room,effects);
        for(const effect of effects)effect.unit=rec;
        pending={walls,actions,effects,bounds};
        interior.visible=false;
        rec.interior=interior;
        g.add(interior);
      };
      rec.build=()=>{
        if(rec.built)return;
        rec.prepare();
        col.list.push(...pending.walls.list);
        inter.push(...pending.actions);
        fx.push(...pending.effects);
        rec.unitBounds=pending.bounds;
        pending=null;
        rec.built=true;
        rec.interior.visible=true;
      };
    }
  });

  /* --- 照明器具 --- */
  const lightCount = Math.max(2, Math.round(LEN / 9));
  for (let i = 0; i < lightCount; i++) {
    const x = (LEN / lightCount) * (i + 0.5);
    const housing = box(1.15, 0.09, 0.22, new THREE.MeshBasicMaterial({ color: 0x0c0e0c }));
    put(g, housing, x, D.CEIL - 0.06, D.CORR_Z1 * 0.42);

    const dead = floorDef.lightsOut || (floorDef.flicker && i !== 1);
    const pl = new THREE.PointLight(0xbfd0c0, dead ? 0 : 11, 13, 1.6);
    pl.position.set(x, D.CEIL - 0.18, D.CORR_Z1 * 0.42);
    g.add(pl);

    const tube = plane(1.05, 0.16, new THREE.MeshBasicMaterial({ color: dead ? 0x121512 : 0xd8e6d8 }));
    tube.rotation.x = Math.PI / 2;
    put(g, tube, x, D.CEIL - 0.115, D.CORR_Z1 * 0.42);

    lights.push({ light: pl, tube, dead, base: 11, flicker: Boolean(floorDef.flicker) && i === 1, x });
  }

  /* --- 掲示板・郵便受け・落書き・分電盤 --- */
  if (floorDef.board) {
    const bd = plane(1.5, 1.1, new THREE.MeshLambertMaterial({ map: TX.noticeBoard(floorDef.board.lines) }));
    put(g, bd, 1.9, 1.45, D.CORR_Z0 + 0.05);
    put(g, box(1.62, 1.22, 0.07, mats.wood), 1.9, 1.45, D.CORR_Z0 + 0.01);
    inter.push({ x: 1.9, y: 1.45, z: D.CORR_Z0 + 0.6, r: 1.2, kind: "memo", id: floorDef.board.memo, label: "読む", once: true });
  }

  if (floorDef.post) {
    const bank = box(1.9, 0.95, 0.24, mats.steel);
    put(g, bank, 2.2, 1.25, D.CORR_Z0 + 0.14);
    col.add(1.25, D.CORR_Z0, 3.15, D.CORR_Z0 + 0.26, "prop");
    const slot = new THREE.MeshBasicMaterial({ color: 0x08090a });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 5; c++) {
        const s = plane(0.3, 0.34, slot);
        put(g, s, 2.2 - 0.76 + c * 0.38, 1.0 + r * 0.42, D.CORR_Z0 + 0.27);
      }
    }
    inter.push({ x: 2.2, y: 1.2, z: D.CORR_Z0 + 0.8, r: 1.2, kind: "memo", id: floorDef.post.memo, label: "覗く", once: true });
  }

  if (floorDef.graffiti && !(lapDef && lapDef.short)) {
    const gx = LEN * 0.55;
    const gm = plane(2.0, 1.0, new THREE.MeshLambertMaterial({
      map: TX.graffiti("４かいは かえれない"), transparent: true,
    }));
    put(g, gm, gx, 0.85, D.CORR_Z0 + 0.05);
    inter.push({ x: gx, y: 0.85, z: D.CORR_Z0 + 0.6, r: 1.2, kind: "memo", id: floorDef.graffiti.memo, label: "読む", once: true });
  }

  if (floorDef.stairTask === "breaker") {
    const bxm = box(0.5, 0.7, 0.22, mats.steel);
    put(g, bxm, LEN - 0.9, 1.35, D.CORR_Z0 + 0.13);
    col.add(LEN - 1.2, D.CORR_Z0, LEN - 0.6, D.CORR_Z0 + 0.25, "prop");
    inter.push({ x: LEN - 0.9, y: 1.35, z: D.CORR_Z0 + 0.7, r: 1.2, kind: "breaker", label: "開ける" });
  }

  /* --- 階段室 --- */
  const stair = buildStair(g, col, inter, floorDef, mats, Boolean(o.canExit));

  /* --- 空気（霧と弱い環境光） --- */
  return {
    group: g, col, inter, lights, doors, mats, stair, fx,
    len: LEN, lap, lapDef, endWall:endW, endBlock,
    spawn: stair.spawn.clone(),
  };
}

/* ---------- 追跡者 ---------- */

/* ---------- 引きずる裾 ---------- */
//  真円で床に接していると「置物」に見えるので、房ごとに長さと高さを変え、
//  さらに毎フレーム揺らして、進む向きの後ろへ流れるようにします。

const HEM_N = 26;

function buildHem(mat, r0, y0) {
  const base = [];
  for (let i = 0; i < HEM_N; i++) {
    base.push({
      r: 0.30 + Math.random() * 0.24,        // 広がりの深さ
      y: Math.random() * Math.random() * 0.11, // ほとんどは床すれすれ、たまに浮く
      ph: Math.random() * 6.283,             // 揺れの位相
      sp: 0.5 + Math.random() * 1.3,         // 揺れの速さ
    });
  }
  const pos = new Float32Array(HEM_N * 2 * 3);
  const idx = [];
  for (let i = 0; i < HEM_N; i++) {
    const j = (i + 1) % HEM_N;
    idx.push(i * 2, i * 2 + 1, j * 2 + 1, i * 2, j * 2 + 1, j * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mat);
  m.userData = { base, pos, geo, r0, y0 };
  animateHem(m, 0, 0);
  return m;
}

function animateHem(mesh, t, drag) {
  const u = mesh.userData, p = u.pos;
  for (let i = 0; i < HEM_N; i++) {
    const a = (i / HEM_N) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // 内側（腰のところ）は動かさない
    p[i * 6] = c * u.r0; p[i * 6 + 1] = u.y0; p[i * 6 + 2] = s * u.r0;
    // 外側（床のあたり）
    const b = u.base[i];
    const w = Math.sin(t * b.sp + b.ph);
    const front = s * drag;                    // 進む向き＝手前(+z)
    const r = Math.max(0.16, b.r + w * 0.038 - front * 0.09);
    const y = Math.max(0, b.y + w * 0.022 - front * 0.03);
    p[i * 6 + 3] = c * r; p[i * 6 + 4] = y; p[i * 6 + 5] = s * r;
  }
  u.geo.attributes.position.needsUpdate = true;
  u.geo.computeVertexNormals();
}

// 裾と同じ形の、平たい影
function buildBlob(mat, base, scale) {
  const pos = new Float32Array((HEM_N + 1) * 3);
  const idx = [];
  for (let i = 0; i < HEM_N; i++) {
    const a = (i / HEM_N) * Math.PI * 2;
    pos[(i + 1) * 3] = Math.cos(a) * base[i].r * scale;
    pos[(i + 1) * 3 + 2] = Math.sin(a) * base[i].r * scale;
    idx.push(0, i + 1, ((i + 1) % HEM_N) + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = 0;
  return m;
}

//  背が高く、細く、足が見えない。裾を引きずって滑るように寄ってくる。
//  顔はほとんど髪で隠れていて、光が当たったときだけ見える。
export function buildEntity() {
  const g = new THREE.Group();
  const H = 1.92;
  const rig = new THREE.Group();
  g.add(rig);

  // Generated face and woven crimson cloth share one atlas; geometry remains fully articulated.
  const atlas = entityAtlas;
  const fabric = atlasView(atlas);
  fabric.repeat.set(0.496, 0.412); fabric.offset.set(0.502, 0.586);
  const cloth = new THREE.MeshStandardMaterial({map:fabric, color:0xb86666, roughness:0.91, side:THREE.DoubleSide});
  const clothDark = new THREE.MeshStandardMaterial({color:0x360609, roughness:0.95});
  const skin = new THREE.MeshStandardMaterial({color:0x686964, roughness:0.82});
  const wetHair = new THREE.MeshStandardMaterial({color:0x100c0c, roughness:0.4});
  const prof = [[0.42,0.05],[0.39,0.2],[0.34,0.5],[0.27,0.8],[0.17,1.12],
    [0.155,1.23],[0.21,1.4],[0.235,1.49],[0.15,1.54],[0.085,1.57]].map(([r,y])=>new THREE.Vector2(r,y));
  const dressGeo = new THREE.LatheGeometry(prof,64);
  const dp=dressGeo.attributes.position;
  for(let i=0;i<dp.count;i++){
    const x=dp.getX(i),y=dp.getY(i),z=dp.getZ(i),angle=Math.atan2(x,z);
    const fold=1+Math.sin(angle*16+0.2)*0.055*Math.max(0,(1.25-y)/1.2);
    dp.setXYZ(i,x*fold,y,z*fold);
  }
  dressGeo.computeVertexNormals();
  const dressBase=Float32Array.from(dp.array);
  const body=new THREE.Mesh(dressGeo,cloth);body.scale.z=0.72;rig.add(body);
  const belt=new THREE.Mesh(new THREE.CylinderGeometry(0.159,0.17,0.065,40),clothDark);
  belt.scale.z=0.72;belt.position.y=1.19;rig.add(belt);
  const hem=buildHem(cloth,0.42,0.055);hem.scale.set(0.96,0.3,0.69);hem.visible=false;rig.add(hem);
  const shadow=buildBlob(new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:0.82}),hem.userData.base,0.94);
  shadow.position.y=0.011;g.add(shadow);

  const arms = [], hands = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.235, 1.47, 0.015);
    const sleeve=profile=>new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),16),cloth);
    const upper=sleeve([[0,-.265],[.049,-.25],[.057,-.21],[.054,-.2],[.065,.12],[.078,.2],[.065,.26],[.04,.29],[0,.30]]);
    upper.position.y = -0.25;
    const elbow = new THREE.Group(); elbow.position.y = -0.5;
    const fore=sleeve([[0,-.235],[.052,-.23],[.052,-.207],[.044,-.20],[.049,.13],[.056,.18],[.051,.19],[.052,.24],[0,.27]]);
    fore.position.y = -0.24;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), skin);
    hand.scale.set(0.72, 1.48, 0.52); hand.position.y = -0.51;
    elbow.add(fore, hand);
    // 指を一本ずつ作り、近接時に手が球へ見える弱点をなくす。
    const fingers = [];
    for (let j = 0; j < 5; j++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, [.053,.088,.104,.095,.072][j], 3, 6), skin);
      finger.position.set((j - 2) * 0.017, -0.59 - Math.abs(j - 2) * 0.007, 0.012);
      finger.rotation.z = (j - 2) * .065;
      if(j===0){finger.position.set(-side*.045,-.536,.018);finger.rotation.z=-side*.56}else finger.position.x=side*(j-2.5)*.018;
      elbow.add(finger); fingers.push(finger);
    }
    pivot.scale.y=.79;
    pivot.add(upper, elbow); rig.add(pivot);
    pivot.userData.elbow = elbow; pivot.userData.fingers = fingers;
    arms.push(pivot); hands.push(hand);
  });

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.16, 14), skin);
  neck.position.y = 1.66; rig.add(neck);
  const headPivot = new THREE.Group(); headPivot.position.y = 1.81; rig.add(headPivot);
  const skull=new THREE.Mesh(new THREE.SphereGeometry(0.166,32,24),wetHair);
  skull.scale.set(0.88,1.3,0.8);skull.position.z=-0.025;headPivot.add(skull);
  // Project the photographic skin onto a sculpted surface, including nose, cheeks and jaw.
  const faceGeo=new THREE.PlaneGeometry(0.35,0.445,40,48);
  const fp=faceGeo.attributes.position,uv=faceGeo.attributes.uv;
  const bell=(x,y,cx,cy,wx,wy)=>Math.exp(-(((x-cx)/wx)**2)-(((y-cy)/wy)**2));
  for(let i=0;i<fp.count;i++){
    const x=fp.getX(i),y=fp.getY(i);
    const round=Math.sqrt(Math.max(0.015,1-(y/0.225)**2));
    const dome=Math.sqrt(Math.max(0,1-(x/0.176)**2))*0.16*round;
    const nose=0.05*bell(x,y,0,-0.027,0.019,0.049);
    const cheek=0.014*(bell(x,y,-0.08,-0.018,0.04,0.045)+bell(x,y,0.08,-0.018,0.04,0.045));
    const socket=0.015*(bell(x,y,-0.067,0.045,0.035,0.03)+bell(x,y,0.067,0.045,0.035,0.03));
    const chin=0.022*bell(x,y,0,-0.16,0.061,0.043);
    fp.setXYZ(i,x*round,y,-0.019+dome+nose+cheek+chin-socket);
    uv.setXY(i,0.065+uv.getX(i)*0.37,0.588+uv.getY(i)*0.383);
  }
  faceGeo.computeVertexNormals();
  const face=new THREE.Mesh(faceGeo,new THREE.MeshStandardMaterial({map:atlas,roughness:0.86,side:THREE.DoubleSide}));
  headPivot.add(face);
  const faceBase=Float32Array.from(fp.array);
  // Keep a mouth anchor for the common pose rig; expression deforms the textured skin below.
  const mouth=new THREE.Object3D();headPivot.add(mouth);const teeth=[];
  const hairStrands=[];
  // The scalp follows the skull. Tapered irregular locks replace the large oval hair pieces.
  const backHair=new THREE.Mesh(new THREE.SphereGeometry(0.173,32,24,Math.PI,Math.PI,0,Math.PI),wetHair);
  backHair.scale.set(0.96,1.3,0.93);backHair.position.z=-0.029;headPivot.add(backHair);
  for(let i=0;i<68;i++){
    const angle=Math.PI*0.5+(i/67)*Math.PI, side=Math.cos(angle)>=0?1:-1;
    const startY=.085+.03*Math.sin(i*2.4), ring=Math.sqrt(1-(startY/.225)**2);
    const x=Math.sin(angle)*0.148*ring,z=Math.cos(angle)*0.13*ring-0.026;
    const strand=new THREE.Group();strand.position.set(x,startY,z);
    const length=0.40+0.17*(0.5+0.5*Math.sin(i*1.73));
    const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(x*0.07,-length*.3,0.016),
      new THREE.Vector3(x*.08+Math.sin(i)*.012,-length*.7,-.012),new THREE.Vector3(x*.15+Math.sin(i*2)*.013,-length,-.018)]);
    const geo=new THREE.TubeGeometry(curve,18,0.004+(i%4)*0.0014,5,false);
    const hp=geo.attributes.position;
    for(let j=0;j<hp.count;j++){const t=Math.floor(j/6)/18,c=curve.getPointAt(t),taper=1-t*.85;hp.setXYZ(j,c.x+(hp.getX(j)-c.x)*taper,c.y+(hp.getY(j)-c.y)*taper,c.z+(hp.getZ(j)-c.z)*taper);}
    geo.computeVertexNormals();strand.add(new THREE.Mesh(geo,wetHair));headPivot.add(strand);hairStrands.push(strand);
  }
  // Narrow temple locks preserve the profile while leaving the eye and hooked nose visible.
  [-1,1].forEach(side=>{for(let i=0;i<9;i++){
    const strand=new THREE.Group();strand.position.set(side*(.13+i*.0015),.09-i*.003,.025+i*.005);
    const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(side*.009,-.15,.004),new THREE.Vector3(side*.015,-.39-i*.012,-.01)]);
    strand.add(new THREE.Mesh(new THREE.TubeGeometry(curve,16,.0035,5,false),wetHair));headPivot.add(strand);hairStrands.push(strand);
  }});
  g.traverse((o) => { o.layers.set(1); if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = {
    rig, body, dressBase, hem, shadow, arms, hands, headPivot, skull, mouth, teeth, face, faceBase, expression: 0, expressionAge: 0, motion: 0,
    veil: backHair, hairStrands, pose: "stand", phase: Math.random() * 6,
    twitch: 2 + Math.random() * 4, tilt: 0, H, hemT: Math.random() * 10,
  };
  const realisticHead=cc0Head(true);realisticHead.scale.setScalar(1.4);realisticHead.position.set(0,-1.64*1.4,0);
  headPivot.add(realisticHead);g.userData.cc0Head=realisticHead;
  realisticHead.userData.ready.then(()=>{if(realisticHead.userData.error)return;face.visible=false;skull.visible=false;neck.visible=false;backHair.visible=false;hairStrands.forEach(h=>h.visible=false);realisticHead.traverse(o=>o.layers.set(1));});
  setEntityPose(g, "stand", true);
  return g;
}

// 画像を切り替えず、同じ3D骨格の重心・関節・高さを変えて各体勢を作る。
export function setEntityPose(ent, pose, force) {
  const u = ent && ent.userData;
  if (!u || !u.rig) return;
  const next = ["stand", "crouch", "crawl", "lean", "kneel"].includes(pose) ? pose : "stand";
  if (!force && u.pose === next) return;
  const previous={position:u.rig.position.clone(),rotation:u.rig.rotation.clone(),scale:u.rig.scale.clone(),head:u.headPivot.rotation.clone(),arms:u.arms.map(a=>({arm:a.rotation.clone(),elbow:a.userData.elbow.rotation.clone()}))};
  u.pose = next;
  u.rig.position.set(0, 0, 0); u.rig.rotation.set(0, 0, 0); u.rig.scale.set(1, 1, 1);
  // The face points along local +Z; counter-rotate the neck when the torso leans forward.
  u.headPivot.rotation.x = next === "crawl" ? -0.85 : 0;
  u.arms.forEach((arm, i) => { arm.rotation.set(0, 0, i ? 0.22 : -0.22); arm.userData.elbow.rotation.set(0, 0, 0); });
  if (next === "crouch") {
    u.rig.scale.set(1.1, 0.72, 1.08); u.rig.rotation.x = 0.12;
    u.arms.forEach((arm, i) => { arm.rotation.x = -0.55; arm.userData.elbow.rotation.x = -0.75; arm.rotation.z = i ? -0.28 : 0.28; });
  } else if (next === "crawl") {
    u.rig.position.set(0, 0.42, 0.18); u.rig.rotation.x = 1.05; u.rig.scale.set(1.05, 0.78, 1.05);
    u.arms.forEach((arm, i) => { arm.rotation.x = -1.15; arm.rotation.z = i ? -0.5 : 0.5; arm.userData.elbow.rotation.x = -0.8; });
  } else if (next === "lean") {
    u.rig.position.z = 0.13; u.rig.rotation.x = 0.34; u.rig.scale.set(1.03, 0.94, 1.08);
    u.arms.forEach((arm) => { arm.rotation.x = -0.3; });
  } else if (next === "kneel") {
    u.rig.scale.set(1.07, 0.76, 1.04); u.rig.position.y = 0.02;
    u.arms.forEach((arm, i) => { arm.rotation.x = -0.72; arm.rotation.z = i ? -0.2 : 0.2; });
  }
  u.poseTarget={position:u.rig.position.clone(),rotation:u.rig.rotation.clone(),scale:u.rig.scale.clone()};
  if(!force){u.rig.position.copy(previous.position);u.rig.rotation.copy(previous.rotation);u.rig.scale.copy(previous.scale);u.headPivot.rotation.copy(previous.head);u.arms.forEach((a,i)=>{a.rotation.copy(previous.arms[i].arm);a.userData.elbow.rotation.copy(previous.arms[i].elbow);});}

}

/* ---------- 友達（住人）の姿 ---------- */
//  暗い廊下でも、味方だと分かるように名札と懐中電灯の光を持たせます。

export { resident as buildSurvivor } from './versus-presentation.js';

export function animateEntity(ent, dt, moving) {
  const u = ent.userData;
  u.cc0Head?.userData.animate?.(u.phase||0,u.hunting?.8:.28);
  dt=Math.min(dt,0.1);
  const ease=1-Math.exp(-dt*4);
  u.motion+=((moving?1:0)-u.motion)*ease;
  u.phase += dt * (0.65+u.motion*2.6);
  if(u.poseTarget){u.rig.position.lerp(u.poseTarget.position,ease);u.rig.scale.lerp(u.poseTarget.scale,ease);
    for(const axis of ['x','y','z'])u.rig.rotation[axis]+=(u.poseTarget.rotation[axis]-u.rig.rotation[axis])*ease;}
  u.expressionAge += dt;
  const intensity=ent.userData.hunting ? 1 : moving ? 0.58 : 0.28;
  u.expression += (intensity-u.expression)*Math.min(1,dt*4);
  const jaw=(0.5+0.5*Math.sin(u.phase*0.83))*u.expression;
  const arrival=Math.exp(-u.expressionAge*1.7);
  const blink=Math.pow(Math.max(0,Math.sin(u.expressionAge*1.9)),24);
  if(u.face.visible){
  const vertices=u.face.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=u.faceBase[i*3],y=u.faceBase[i*3+1],z=u.faceBase[i*3+2];
    const lips=Math.exp(-((x/0.085)**2)-(((y+0.132)/0.044)**2));
    const eyes=Math.exp(-(((Math.abs(x)-0.065)/0.034)**2)-(((y-0.045)/0.04)**2));
    const brow=Math.exp(-(((Math.abs(x)-0.065)/0.044)**2)-(((y-0.087)/0.026)**2));
    vertices.setXYZ(i,x+Math.sign(x)*lips*jaw*0.005,
      y-lips*jaw*0.017-eyes*(y-0.045)*blink*0.65-brow*(u.expression+arrival)*0.006,z+lips*jaw*0.005);
  }
  vertices.needsUpdate=true;u.face.geometry.computeVertexNormals();
  }
  const s = Math.sin(u.phase), breathe = 1 + Math.sin(u.phase * 0.53) * 0.012;

  // 全身の立体部品を呼吸させ、写真面の拡縮に頼らず生体らしい微動を作る。
  // Keep root height under stair control; the torso carries restrained weight shifts.
  u.body.scale.x = breathe; u.body.scale.z = 0.72 * breathe;
  u.body.rotation.z = s * (0.004+u.motion*0.012);
  const clothPos=u.body.geometry.attributes.position;
  for(let i=0;i<clothPos.count;i++){const x=u.dressBase[i*3],y=u.dressBase[i*3+1],z=u.dressBase[i*3+2],weight=Math.max(0,1-y/1.15);
    clothPos.setXYZ(i,x+Math.sin(u.phase-1.5*y)*weight*u.motion*.013,y,z+Math.sin(u.phase+Math.atan2(x,z)*2-y)*weight*(.004+u.motion*.012));}
  clothPos.needsUpdate=true;u.body.geometry.computeVertexNormals();
  u.hemT += dt * (moving ? 2.4 : 0.9);
  if(u.hem.visible)animateHem(u.hem, u.hemT, moving ? 1 : 0.18);

  // 体勢ごとの基準角へ小さな関節運動だけを足し、走査ごとに姿勢が初期化されないようにする。
  const armLean = u.pose === "crawl" ? -1.15 : u.pose === "kneel" ? -0.72 : u.pose === "crouch" ? -0.55 : u.pose === "lean" ? -0.3 : 0;
  const armSpread = u.pose === "crawl" ? 0.5 : u.pose === "crouch" ? 0.28 : u.pose === "kneel" ? 0.2 : -0.22;
  u.arms[0].rotation.x += (armLean + s * (0.02+u.motion*0.19)-u.arms[0].rotation.x)*ease;
  u.arms[1].rotation.x += (armLean - Math.sin(u.phase+0.16) * (0.02+u.motion*0.19)-u.arms[1].rotation.x)*ease;
  u.arms[0].rotation.z += (armSpread + s * 0.018-u.arms[0].rotation.z)*ease;
  u.arms[1].rotation.z += (-armSpread - s * 0.018-u.arms[1].rotation.z)*ease;
  u.arms.forEach((arm, i) => {
    const elbowBase=u.pose==='crawl'?-.8:u.pose==='crouch'?-.75:u.pose==='stand'?-.12:0;
    arm.userData.elbow.rotation.x+=(elbowBase+Math.sin(u.phase+(i?Math.PI:0)-.5)*u.motion*.09-arm.userData.elbow.rotation.x)*ease;
    arm.userData.elbow.rotation.z = (i ? -1 : 1) * Math.sin(u.phase * 0.71) * (moving ? 0.07 : 0.025);
    arm.userData.fingers.forEach((finger, j) => { finger.rotation.x = -0.18 + Math.sin(u.phase * 0.8 + j * 0.7) * 0.055; });
  });

  u.twitch -= dt;
  if (u.twitch <= 0) {
    u.twitch = 3 + Math.random() * 7;
    u.tilt = (Math.random() - 0.5) * 0.35;
  }
  u.headPivot.rotation.z += (u.tilt - u.headPivot.rotation.z) * (1-Math.exp(-dt*2.5));
  const headTarget=(u.pose === "crawl" ? -0.85 : -0.035) + Math.sin(u.phase * 0.37) * 0.035;
  u.headPivot.rotation.x+=(headTarget-u.headPivot.rotation.x)*ease;
  // 口と髪を別々に動かすことで、近距離でも模型全体が一塊に揺れる印象を避ける。
  u.mouth.scale.y = 0.62 + Math.max(0, Math.sin(u.phase * 0.43)) * 0.1;
  if(u.veil.visible)u.hairStrands.forEach((strand, i) => {
    strand.rotation.z = -u.headPivot.rotation.z * 0.22 + Math.sin(u.phase * 0.62 + i * 0.8) * (moving ? 0.035 : 0.014);
    strand.rotation.x = Math.sin(u.phase * 0.48 + i) * 0.025;
  });
  u.veil.rotation.z = -u.headPivot.rotation.z * 0.22 + s * 0.018;
}

/* ---------- 片づけ ---------- */

export function disposeFloor(scene, floor) {
  if (!floor) return;
  for(const f of floor.fx||[])f.surface?.target.dispose();
  scene.remove(floor.group);
  floor.group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach((m) => m.dispose());
    }
  });
}
