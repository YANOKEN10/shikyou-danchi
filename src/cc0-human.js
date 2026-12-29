import * as THREE from '../lib/three.module.js';
const root=new URL('../assets/cc0/',import.meta.url);
const texLoader=new THREE.TextureLoader();
const texture=(name,color=true)=>{const t=texLoader.load(new URL(name,root).href);t.flipY=false;if(color)t.colorSpace=THREE.SRGBColorSpace;return t;};
const faceMap=texture('face.webp'),faceNormal=texture('face-normal.webp',false),bodyMap=texture('body.webp'),mouthMap=texture('mouth.webp');
let dataPromise;
function data(){return dataPromise ||= Promise.all([fetch(new URL('human.json',root)).then(r=>{if(!r.ok)throw Error('CC0 mesh metadata');return r.json()}),fetch(new URL('human.bin',root)).then(r=>{if(!r.ok)throw Error('CC0 mesh data');return r.arrayBuffer()})]);}
function geometry(d,bin){const array=a=>new ({Float32Array,Uint16Array,Uint32Array,Uint8Array}[a.type])(bin,a.offset,a.length).slice();const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(array(d.position),3));g.setAttribute('uv',new THREE.BufferAttribute(array(d.uv),2));g.setIndex(new THREE.BufferAttribute(array(d.index),1));const names=Object.keys(d.morphs);if(names.length){g.morphAttributes.position=names.map(n=>{const a=new THREE.BufferAttribute(array(d.morphs[n]),3);a.name=n;return a;});g.morphTargetsRelative=true;}g.computeVertexNormals();return g;}
// Curved locks share one draw call. Two relative shapes bend only the free ends.
function wetLocks(){
 let seed=2371;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const pos=[],colors=[],idx=[],sway=[],drift=[],V=THREE.Vector3;
 for(let i=0;i<284;i++){
  const fine=i>=124,side=i%2?1:-1;
  // Sweep the main locks behind the cheek; keep a few fine strands near the temples.
  const a=(fine&&i%7===0?.83:1.28)+1.87*(i%124)/123+(rnd()-.5)*.1;
  const fringe=i>=264;
  const theta=fringe?.25+rnd()*.50:a;
  const x=side*Math.sin(theta),z=Math.cos(theta);
  const r=.091+rnd()*.009, w=fine?.00035+.001*rnd():.004+rnd()*.007;
  const end=fringe?1.48+rnd()*.118:1.04+.21*rnd()+.055*z+.035*Math.sin(a*8);
  const offset=(rnd()-.5)*.036, phase=6*rnd();
  const path=new THREE.CatmullRomCurve3([
   new V(.009*x,1.741+rnd()*.006,-.023+.013*z),
   new V(x*.073,1.71+rnd()*.009,z*.093-.014+(fringe?0:.039*Math.max(0,z+.6))),
   new V(x*r,1.634,z*(r+.01)-.014),
   new V(x*.107+offset*.38,fringe?1.61:1.54,z*(fringe?.112:.121)-.013),
   new V(x*.13+offset,end,z*(fringe?.124:.168)+.019*Math.sin(phase)-.018)]);
  const level=.007+rnd()**3*.022,base=pos.length/3;
  for(let j=0;j<=18;j++){
   const t=j/18,p=path.getPoint(t),width=w*(1-t**2.3)*(.9+.11*Math.sin(phase+t*9));
   for(let k=-1;k<=1;k++){
    const curl=(.013*Math.sin(phase+t*11)+side*.009*Math.sin(t*8))*t*t;
    const ridge=k===0?w*.28:0;
    pos.push(p.x+curl+width*z*k+x*ridge,p.y,p.z-width*x*k+ridge*z);
    const shade=level*(k===0?1.18:.71)*(.83+.26*Math.sin(t*19+phase*.4)+.18*t);
    colors.push(shade,shade*.84,shade*.8);
    sway.push(.032*t*t,0,.011*t*t*Math.sin(phase));
    drift.push(.012*t*t*Math.cos(phase),0,.022*t*t);
    if(j&&k>-1){const b=base+j*3+k+1;idx.push(b-4,b-1,b,b-4,b,b-3)}
   }
  }
 }
 const geo=new THREE.BufferGeometry(),attr=a=>new THREE.Float32BufferAttribute(a,3);
 geo.setAttribute('position',attr(pos));geo.setAttribute('color',attr(colors));geo.setIndex(idx);
 geo.morphTargetsRelative=true;geo.morphAttributes.position=[attr(sway),attr(drift)];geo.computeVertexNormals();
 const hair=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.43}));
 hair.name='wet-locks';return hair;
}
export function cc0Head(haunted=false){const group=new THREE.Group();group.name=haunted?'cc0-ghost-head':'cc0-protagonist-head';group.userData.ready=data().then(([j,bin])=>{
 const faces=[];
 for(const d of j.head){const geo=geometry(d,bin),mouth=d.name==='VitMouth';const mat=new THREE.MeshStandardMaterial({map:mouth?mouthMap:faceMap,normalMap:mouth?null:faceNormal,normalScale:new THREE.Vector2(.4,.4),color:haunted?0xa6aba3:0xffffff,roughness:haunted?.72:.57});
 if(haunted&&!mouth){const p=geo.attributes.position,c=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),eye=Math.exp(-(((Math.abs(x)-.033)/.029)**2+((y-1.634)/.025)**2))*Math.max(0,Math.min(1,z/.035));const lip=Math.exp(-((x/.035)**2+((y-1.568)/.015)**2))*Math.max(0,Math.min(1,z/.05));c[i*3]=(1-eye*.82)*(1-lip*.65);c[i*3+1]=(1-eye*.9)*(1-lip*.85);c[i*3+2]=(1-eye*.88)*(1-lip*.8);}geo.setAttribute('color',new THREE.BufferAttribute(c,3));mat.vertexColors=true;}
 if(haunted&&!mouth)mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\n float pallor=dot(diffuseColor.rgb,vec3(.299,.587,.114)); diffuseColor.rgb=mix(vec3(pallor*1.55,pallor*1.62,pallor*1.57),diffuseColor.rgb,.08);");};
 const mesh=new THREE.Mesh(geo,mat);group.add(mesh);faces.push(mesh);
 if(!mouth){const hairGeo=geo.clone(),p=geo.attributes.position,ids=[];for(let i=0;i<geo.index.count;i+=3){const a=geo.index.getX(i),b=geo.index.getX(i+1),c=geo.index.getX(i+2),y=(p.getY(a)+p.getY(b)+p.getY(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;if(y>1.706||(y>1.655&&z<-.028)||(haunted&&y>1.59&&z<-.035))ids.push(a,b,c);}hairGeo.setIndex(ids);const hair=new THREE.Mesh(hairGeo,new THREE.MeshStandardMaterial({color:0x191516,roughness:.85}));hair.scale.set(1.012,1.003,1.012);group.add(hair);}
 }
 for(const x of [-.03347,.03347]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.0145,20,12),new THREE.MeshStandardMaterial({color:haunted?0xcac8ad:0xddd8ce,roughness:.25}));eye.position.set(x,1.6344,.04676);group.add(eye);const iris=new THREE.Mesh(new THREE.CircleGeometry(.0062,20),new THREE.MeshStandardMaterial({color:haunted?0x9daba4:0x4b3828,roughness:.32}));iris.position.set(x,1.6344,.0614);group.add(iris);const pupil=new THREE.Mesh(new THREE.CircleGeometry(haunted?.0018:.0031,16),new THREE.MeshBasicMaterial({color:0x060505}));pupil.position.set(x,1.6344,.0616);group.add(pupil);}
 const locks=haunted?wetLocks():null;if(locks)group.add(locks);
 group.userData.animate=(time,strength=0)=>{
 if(locks){locks.morphTargetInfluences[0]=Math.sin(time*.52)*(.24+strength*.6);locks.morphTargetInfluences[1]=Math.sin(time*.73)*(.18+strength*.44)}
 for(const mesh of faces){const d=mesh.morphTargetDictionary,v=mesh.morphTargetInfluences;const tension=strength*(.78+.22*Math.sin(time*1.65));
 v[d.Angry]=haunted?.47+strength*.34+.07*Math.sin(time*.93):0;
 v[d.Jaw_Lower]=haunted?.17+tension*.66:0;
 v[d.Mouth_Large_Opened]=haunted?tension*.48:0;v[d.Eyes_Closed_Max]=haunted?0:Math.pow(Math.max(0,Math.sin(time*.85)),40)*.9;}};
 group.userData.animate(0,haunted?.25:0);return group;
 }).catch(e=>{group.userData.error=e.message;console.warn(e);});return group;}
export function cc0Person(){const group=new THREE.Group();group.name='cc0-protagonist';const head=cc0Head();group.add(head);group.userData.head=head;
 group.userData.ready=Promise.all([head.userData.ready,data().then(([j,bin])=>{for(const d of j.body){const skin=d.name==='VitBody',color=skin?0xffffff:d.name==='VitShirt'?0x4b565e:d.name==='VitPants'?0x24272e:0x211d1b;group.add(new THREE.Mesh(geometry(d,bin),new THREE.MeshStandardMaterial({map:skin?bodyMap:null,color,roughness:.85})));}})]);return group;}
