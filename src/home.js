import {archive} from './another-night.js';
import {language,tr} from './i18n.js';
import {MEMO_ORDER,currentGoal} from './story.js';
const labels={
 ja:['ひとりで探索','手がかりを集め、団地から脱出する','続きから','友達と鬼ごっこ','2〜4人で遊ぶ　·　10分','ログイン・新規登録','戻る','音と操作','記録とアカウント','メモ','手がかり','アカウントを切り替える'],
 'ja-hira':['ひとりでたんさく','てがかりをあつめ、だんちからだっしゅつする','つづきから','ともだちとおにごっこ','2〜4にん　·　10ぷん','ろぐいん・しんきとうろく','もどる','おととそうさ','きろくとあかうんと','めも','てがかり','あかうんとをきりかえる'],
 en:['Explore alone','Find clues and escape the building','Continue','Tag with friends','2–4 players · 10 min','Sign in or register','Back','Sound and controls','Saves and account','Notes','Clue','Switch account'],
 es:['Explorar en solitario','Busca pistas y escapa del edificio','Continuar','Jugar a pillar','2–4 jugadores · 10 min','Entrar o registrarse','Volver','Sonido y controles','Partidas y cuenta','Notas','Pista','Cambiar cuenta'],
 'zh-CN':['单人探索','收集线索，逃离公寓','继续游戏','和朋友玩捉人游戏','2–4人 · 10分钟','登录或注册','返回','声音与操作','存档与账号','笔记','线索','切换账号'],
 'zh-TW':['單人探索','收集線索，逃離公寓','繼續遊戲','和朋友玩鬼抓人','2–4人 · 10分鐘','登入或註冊','返回','聲音與操作','存檔與帳號','筆記','線索','切換帳號'],
 ko:['혼자 탐색하기','단서를 모아 아파트에서 탈출하세요','이어하기','친구와 술래잡기','2–4명 · 10분','로그인 및 회원 가입','뒤로','소리와 조작','저장 및 계정','메모','단서','계정 전환'],
 pt:['Explorar sozinho','Encontre pistas e escape do prédio','Continuar','Pega-pega com amigos','2–4 jogadores · 10 min','Entrar ou criar conta','Voltar','Som e controles','Partidas e conta','Notas','Pista','Trocar conta'],
 bn:['একা খেলুন','সূত্র খুঁজে ভবন থেকে পালান','চালিয়ে যান','বন্ধুদের সঙ্গে ছোঁয়াছুঁয়ি','২–৪ জন · ১০ মিনিট','লগইন বা নিবন্ধন','ফিরুন','শব্দ ও নিয়ন্ত্রণ','সেভ ও অ্যাকাউন্ট','নোট','সূত্র','অ্যাকাউন্ট বদলান']
};
export const word=i=>(labels[language]||labels.ja)[i];
const byId=id=>document.getElementById(id);
export function home(cloud,backToPlay){
 const gate=byId('gate'),form=byId('form'),skip=byId('skip'),cont=byId('cont'),multi=byId('toVersus');
 const button=(id,fn)=>{const b=document.createElement('button');b.type='button';b.className='ghost';b.id=id;b.onclick=fn;return b};
 const back=button('homeBack',()=>{gate.classList.remove('account');if(!backToPlay())account.focus()});
 const account=button('homeAccount',()=>{gate.querySelector('[data-mode=login]').click();byId('who').focus()});
 back.textContent='‹  '+word(6);gate.querySelector('.tabs').before(back);
 form.after(account);gate.querySelector('.tabs').addEventListener('click',()=>gate.classList.add('account'));
 const tile=(el,title,detail)=>{el.replaceChildren();el.classList.add('modeTile');const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=title;small.textContent=detail;el.append(strong,small)};
 tile(multi,word(3),word(4));
 const refresh=remote=>{
  const signed=cloud.signedIn,save=(signed&&remote)||(cloud.canAdoptLocal()?cloud.readLocal():null);
  const valid=save&&save.floor>=1&&save.floor<=5;
  const primary=signed?cont:skip;
  primary.className='big';
  tile(primary,valid?word(2):word(0),valid?save.floor+'F  ·  '+word(9)+' '+(save.memos?.length||0)+' / '+MEMO_ORDER.length+'   —   '+tr(currentGoal(save).now):word(1));
  if(save?.flags?.cleared)tile(primary,tr("次の夜を始める"),tr("結末の記録を引き継ぎ、一階から探索する"));
  archive(gate.querySelector(".panel"),save);
  if(signed){const name=document.createElement('span');name.dataset.userContent='';name.textContent=cloud.display;primary.append(name)}
  cont.style.display=signed?'block':'none';skip.style.display=signed?'none':'block';
  account.textContent=word(signed?11:5);
 };
 refresh();return refresh;
}
export function group(body,title,...nodes){
 const section=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent=title;section.append(summary,...nodes);body.append(section);
}
export function trackGoal(game,dt){
 const state=game.state,goal=currentGoal(state),el=game.ui.el.objective;
 const key=state.floor+'|'+goal.now+'|'+state.memos.length;
 if(game.goalKey!==key){game.goalKey=key;game.goalAge=0;el.dataset.progress=state.floor+'F   ·   '+word(9)+' '+state.memos.length+'/'+MEMO_ORDER.length;el.classList.remove('goalChange');void el.offsetWidth;el.classList.add('goalChange')}
 game.goalAge+=dt;
 const hint=game.goalAge>=65&&!state.flags.hasNotebook&&goal.lines?.[game.goalAge>=120&&goal.lines.length>1?1:0];
 game.ui.setObjective(goal.now);
 if(game.activeClue!==hint){
  game.activeClue=hint;
  if(hint)el.dataset.clue=word(10)+"  ·  "+tr(hint)+(hint.endsWith("、") && goal.lines[2] ? " "+tr(goal.lines[2]) : "");
  else delete el.dataset.clue;
 }
}
