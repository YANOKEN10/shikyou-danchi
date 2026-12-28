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
