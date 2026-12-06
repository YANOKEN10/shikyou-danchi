import {language} from './i18n.js';
export const controls={ja:{bAct:'調べる',bRun:'走る',bCrouch:'しゃがむ',bLight:'ライト',bBook:'手帳',bPause:'休止'},en:{bAct:'Interact',bRun:'Run',bCrouch:'Crouch',bLight:'Light',bBook:'Notes',bPause:'Pause'},es:{bAct:'Examinar',bRun:'Correr',bCrouch:'Agacharse',bLight:'Luz',bBook:'Notas',bPause:'Pausa'}};
Object.assign(controls,{
'zh-CN':{bAct:'调查',bRun:'奔跑',bCrouch:'蹲下',bLight:'手电',bBook:'笔记',bPause:'暂停'},
'zh-TW':{bAct:'調查',bRun:'奔跑',bCrouch:'蹲下',bLight:'手電',bBook:'筆記',bPause:'暫停'},
ko:{bAct:'조사',bRun:'달리기',bCrouch:'앉기',bLight:'손전등',bBook:'수첩',bPause:'일시정지'},
pt:{bAct:'Examinar',bRun:'Correr',bCrouch:'Agachar',bLight:'Lanterna',bBook:'Notas',bPause:'Pausa'},
bn:{bAct:'দেখুন',bRun:'দৌড়',bCrouch:'ঝুঁকুন',bLight:'টর্চ',bBook:'নোট',bPause:'বিরতি'},
'ja-hira':{bAct:'しらべる',bRun:'はしる',bCrouch:'しゃがむ',bLight:'らいと',bBook:'てちょう',bPause:'きゅうし'}
});controls['ja-ruby']=controls.ja;
export function labelControls(){for(const [id,text]of Object.entries(controls[language]||controls.ja)){const b=document.getElementById(id);if(!b)continue;b.dataset.noTranslate='';b.textContent=text;b.setAttribute('aria-label',text);b.title=text;}}
labelControls();
