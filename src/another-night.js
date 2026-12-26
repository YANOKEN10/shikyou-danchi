import * as T from '../lib/three.module.js';
import {ENDINGS,endingFor} from './story.js';
import {tr} from './i18n.js';

const letter={id:'letter',name:'宛先のない手紙',lines:[
'外に出ると、赤い封筒が鞄の中でかさりと鳴った。',
'白紙だった宛名に、幼い私の字で「おかあさんへ」とある。',
'封を切った。中には鍵が一本。母が帰るまで、首から下げていた鍵だ。',
'背後で、錠の外れる音がした。',
'——おかえり。',
'振り向いた先には、もう団地はなかった。']};
const midnight={id:'midnight',name:'六時の食卓',best:true,lines:[
'外に出たはずなのに、靴下の裏に畳の目が当たった。',
'六時。食卓には湯気の立つ茶碗がふたつ。',
'向かいの席で、母が私の帰りを待っている。',
'「遅かったね」',
'時計の針を戻したのは私だ。今度は、私がここに残る。',
'鏡の向こうで、母がひとり、朝の団地を出ていった。']};
const routes=[ENDINGS.escaped,ENDINGS.remember,letter,midnight];
export const unlocked=s=>routes.some(e=>s?.endings?.includes(e.id));
export function outcome(s){
 if(s.flags.rewound&&unlocked(s))return midnight;
 return s.flags.letter?letter:endingFor(s.memos.length);
}
export function archive(panel,s){
 panel.querySelector('.nightArchive')?.remove();
 if(!unlocked(s))return;
 const book=document.createElement('details');book.className='nightArchive';
 const add=(tag,text,parent=book)=>{const el=document.createElement(tag);el.textContent=text;parent.append(el);return el};
 add('summary',tr('結末の記録')+'　'+routes.filter(e=>s.endings.includes(e.id)).length+' / 4');
 add('p',tr('次の夜、二階の郵便受けを調べよう。隠し部屋の時計が動き出す。'));
 const hints=['手紙を持たずに脱出する','手紙を残し、メモを六枚以上集める','赤い封筒を持ち帰る','二度目の夜に時計を戻す'];
 routes.forEach((e,i)=>{
  if(!s.endings.includes(e.id)){add('p','◇　'+tr(hints[i]));return}
  const page=add('details','');add('summary','◆　'+tr(e.name),page);
  for(const line of e.lines)if(line)add('p',tr(line),page);
 });
 panel.append(book);
}
export function newNight(s,previous){
 const before=previous?.flags?.night;
 s.flags.night=Number.isInteger(before)?(before+1+Math.floor(Math.random()*2))%3:Math.floor(Math.random()*3);
 if(previous)s.endings=[...new Set(previous.endings||[])];
}
export function hauntFloor(game,dt){
 const {floor,state,player}=game;
 if(state.flags.hasNotebook||game.versus?.on)return;
 const type=(state.flags.night+state.floor-1)%3;
 if(game.wave!=null){
  game.wave+=dt;
  floor.lights.forEach((l,i)=>{
   if(l.dead||l.flicker)return;
   const dark=Math.abs(game.wave-.42*(floor.lights.length-i))<.36;
   l.light.intensity=dark?.12:l.base;l.tube.material.color.setHex(dark?0x151619:0xd8e6d8);
  });
  if(game.wave>floor.lights.length*.42+.5)game.wave=null;
 }
 if(game.eventsDone.has('night')||game.floorTime<10||player.inUnit||player.pos.x<0||game.appar.mesh.visible||!game.dread.pacing.canScare)return;
 if(game.stalkers.list.some(s=>s.state==='hunt'))return;
 if(type===0&&floor.lights.some(l=>!l.dead&&!l.flicker)){
  game.wave=0;game.snd.tubePop();game.ui.say('廊下の灯りが、こちらへ順に消えていく。');
 }else if(type===1){
  const door=floor.doors.filter(d=>!d.open).sort((a,b)=>Math.abs(a.dx-player.pos.x)-Math.abs(b.dx-player.pos.x))[0];
  if(!door)return;
  game.snd.sample('fridge-knocks',{vol:.45,pan:Math.sign(door.dx-player.pos.x)*.55});
  game.ui.say('誰もいない部屋から、三度、戸を叩く音がした。');
  door.echo=true;
 }else{
  const x=player.pos.x<floor.len/2?floor.len-2:2;
  if(!game._showApparition(x,1.2,3.2,{mode:'approach',speed:.42}))return;
  game.ui.say('廊下の向こうで、誰かが私と同じ歩幅で歩いている。');
 }
 game.eventsDone.add('night');
}

export function annex(game){
 const f=game.floor,s=game.state,m=f.mats,L=f.len;
 const root=new T.Group();root.position.set(L,0,0);f.group.add(root);
 function box(x,y,z,w,h,d,mat){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);root.add(mesh);return mesh;
 }
 const red=new T.MeshStandardMaterial({color:0x972d22,roughness:.7});
 const brass=new T.MeshStandardMaterial({color:0xae8450,metalness:.3});
 const glow=new T.MeshBasicMaterial({color:0xffce89});
 const block=(x,z,w,d)=>f.col.add(L+x-w/2,z-d/2,L+x+w/2,z+d/2,'wall');
 // The end wall stays solid until the mailbox is read and the seam is examined.
 const seam=box(-.015,1.1,1.27,.025,1.98,.018,red);
 const latch=box(-.04,1.01,1.26,.07,.08,.15,brass);
 const trigger={kind:'seam',x:L-.18,z:1.27,r:1.35,label:'壁の継ぎ目を調べる'};
 f.inter.push(trigger);
 function reveal(){
  if(trigger.done)return;
  trigger.done=true;seam.visible=latch.visible=f.endWall.visible=false;f.col.remove(f.endBlock);
  box(2,-.06,1.275,4.02,.12,2.56,m.tatami);box(2,2.48,1.275,4.02,.12,2.56,m.ceil);
  for(const z of [-.06,2.61]){
   box(2,1.21,z,4.1,2.42,.12,m.paper);block(2,z,4.1,.12);
   for(const y of [.07,2.29])box(2,y,z<0?.03:2.52,4,.12,.06,m.wood);
  }
  box(4.06,1.21,1.275,.12,2.42,2.58,m.paper);block(4.06,1.275,.12,2.58);
  for(const z of [.35,2.2]){box(.055,1.21,z,.12,2.42,.7,m.wood);block(.055,z,.12,.7)}
  box(.06,2.24,1.275,.13,.36,1.18,m.wood);
  for(const z of [.72,1.83])box(.04,1.03,z,.14,2.06,.065,m.darksteel);
  box(3.5,.72,1.27,.82,.09,2.04,m.wood);block(3.5,1.27,.82,2.04);
  for(const x of [3.19,3.81])for(const z of [.36,2.18])box(x,.34,z,.08,.68,.08,m.wood);
  for(let i=0;i<8;i++)box(3.58,.78+i*.024,2.02,.33,.023,.41,i%2?m.notebook:m.paper).rotation.y=Math.sin(i)*.09;
  const env=box(3.24,.78,1.32,.25,.022,.37,red);env.rotation.y=.17;env.visible=!s.flags.letter;
  for(const side of [-1,1]){const fold=box(0,0,0,.205,.004,.005,m.wood);env.add(fold);fold.position.set(.052,.012,side*.09);fold.rotation.y=-side*1.05}
  const seal=box(3.23,.795,1.32,.065,.008,.065,brass);seal.visible=env.visible;
  const light=new T.PointLight(0xffb261,3.5,4.6);light.position.set(2.96,1.6,.66);root.add(light);
  box(3.45,1.03,.52,.065,.56,.065,brass);box(3.45,1.32,.52,.33,.32,.33,glow);
  const rim=new T.Mesh(new T.CylinderGeometry(.335,.335,.065,48),m.wood);rim.rotation.z=Math.PI/2;rim.position.set(3.94,1.66,1.32);root.add(rim);
  const face=new T.Mesh(new T.CylinderGeometry(.3,.3,.08,48),new T.MeshStandardMaterial({color:0xf6e7cd}));face.rotation.z=Math.PI/2;face.position.set(3.91,1.66,1.32);root.add(face);
  for(let i=0;i<12;i++){const a=i*Math.PI/6;box(3.86,1.66+.25*Math.cos(a),1.32+.25*Math.sin(a),.02,.045,.015,m.darksteel).rotation.x=a}
  box(3.84,1.77,1.32,.02,.22,.018,m.darksteel);
  const hand=box(3.83,1.66,1.4,.02,.024,.17,red);
  const rewind=()=>{hand.rotation.x=Math.PI/2;hand.position.set(3.83,1.58,1.32);light.color.setHex(0x95bde9)};
  if(s.flags.rewound)rewind();
  const setAction=()=>{
   if(!s.flags.letter)f.inter.push({kind:'letter',x:L+3.22,z:1.32,r:1.32,label:'赤い封筒を取る',apply(){env.visible=seal.visible=false;s.flags.letter=true;setAction()}});
   else if(unlocked(s)&&!s.flags.rewound)f.inter.push({kind:'rewind',x:L+3.72,z:1.32,r:1.6,label:'時計を六時に戻す',apply(){s.flags.rewound=true;rewind()}});
  };setAction();
 }
 trigger.apply=reveal;
 if(s.flags.annex)reveal();
}
export function investigate(game,it){
 const s=game.state;
 if(it.kind==='seam'){
  if(!s.memos.includes('m2')){game.snd.locked();game.ui.sayNow('隙間から、郵便受けと同じ古い紙の匂いがする。');return}
  s.flags.annex=true;game.snd.doorOpen();game.ui.sayNow('壁の奥に、部屋がある。');
 }else{
  game.snd.paper();game.ui.sayNow(it.kind==='letter'?'封筒の裏に「六時に帰ってきて」とある。':'針を戻すと、台所から母の声がした。');
 }
 it.apply();it.done=true;game.save(true);
}
