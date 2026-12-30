// The people of the 3D office: rigged humans, motion-captured moves, steering, shadows.
// Avatars and moves: Microsoft Rocketbox (MIT licence, see assets/people/LICENSE-Rocketbox.txt).
import * as T from 'three';
import {GLTFLoader} from './lib/loaders/GLTFLoader.js';
import {clone} from './lib/utils/SkeletonUtils.js';

const VER=new URL(import.meta.url).search;      // the page stamps its version here, so new files are never mixed with old ones
const SIZE=1.22, FEMALE=new Set(['maya','elena','priya','nina']), PACE={m:1.402,f:1.295};      // metres a second in the recorded walks
const FADE=.25, RADIUS=.24, UP=new T.Vector3(0,1,0);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), smooth=k=>k*k*(3-2*k), rand=(a,b)=>a+Math.random()*(b-a);
const turnStep=(d,k,dt)=>clamp(d*k,-3.6*dt,3.6*dt);                                                    // nobody spins on the spot
const turnTo=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

const Q=new T.Quaternion(),P1=new T.Quaternion(),P2=new T.Quaternion(),[A,B,C,E1,E2,N,G]=Array.from({length:7},()=>new T.Vector3());

export class Crew{
 /* opt: canvas, blocks [[x0,z0,x1,z1]], route(ax,az,bx,bz)->[{x,z}], still (reduced motion) */
 constructor(opt){Object.assign(this,opt);this.men=new Map();this.ready=false;
  const R=this.R=new T.WebGLRenderer({canvas:this.canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  R.shadowMap.enabled=true;R.shadowMap.autoUpdate=false;R.shadowMap.type=T.PCFSoftShadowMap;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.3;
  const S=this.S=new T.Scene();S.matrixWorldAutoUpdate=false;const az=0,el=54*Math.PI/180,D=360.5,c=new T.Vector3(15.5,0,7.4);
  const cam=this.cam=new T.PerspectiveCamera(3,16/9,320,400);cam.position.set(c.x+D*Math.cos(el)*Math.sin(az),D*Math.sin(el),c.z+D*Math.cos(el)*Math.cos(az));cam.lookAt(c);
  S.add(new T.HemisphereLight(0xe8f0ff,0x8a7a68,1.9));
  const sun=new T.DirectionalLight(0xfff0dc,2.3);sun.position.set(7,26,-4);sun.target.position.set(15.5,0,8);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-18,right:18,top:12,bottom:-12,near:5,far:60});sun.shadow.radius=4;sun.shadow.bias=-.0008;sun.shadow.normalBias=.045;S.add(sun,sun.target);
  for(const[x,y,z,col,i,d]of[[3.6,2.6,4.4,0xffc27a,7,7],[28,2.6,3.4,0xffb868,7,7]]){const p=new T.PointLight(col,i,d);p.position.set(x,y,z);S.add(p)}
  const k=document.createElement('canvas');k.width=k.height=64;const g=k.getContext('2d'),q=g.createRadialGradient(32,32,3,32,32,31);q.addColorStop(0,'rgba(0,0,0,.62)');q.addColorStop(.5,'rgba(0,0,0,.28)');q.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=q;g.fillRect(0,0,64,64);
  this.spotGeo=new T.PlaneGeometry(1.15,1.15).rotateX(-Math.PI/2);this.spotMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(k),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 }
 async load(ids){
  const L=new GLTFLoader(),get=u=>L.loadAsync(u+VER).catch(e=>{console.warn('3D file missing:',u,e.message||e);return null});
  // the furniture is already in the photo: here it only hides people who stand behind it, and catches their shadows
  const f=await fetch('assets/furniture.bin'+VER).then(r=>r.ok?r.arrayBuffer():Promise.reject(new Error('furniture.bin '+r.status)));
  const pos=Float32Array.from(new Int16Array(f),v=>v/1000),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.computeVertexNormals();
  const hide=new T.Mesh(geo,new T.MeshBasicMaterial({colorWrite:false}));hide.renderOrder=-2;const catcher=new T.Mesh(geo,new T.ShadowMaterial({opacity:.26,depthWrite:false}));catcher.receiveShadow=true;catcher.renderOrder=1;this.S.add(hide,catcher);this.S.updateMatrixWorld(true);
  const[m,w,...av]=await Promise.all([get('assets/people/moves_m.glb'),get('assets/people/moves_f.glb'),...ids.map(i=>get(`assets/people/${i}.glb`))]);
  const spare=av.find(Boolean)||await get('assets/human_agent.glb');if(!spare||!(m||w))throw new Error('no 3D people could be loaded');
  this.moves={m:(m||w).animations,f:(w||m).animations};this.models=new Map(ids.map((id,i)=>[id,av[i]||spare]));this.spare=spare;
  for(const a of new Set([...av.filter(Boolean),spare]))a.scene.traverse(o=>{if(!o.isMesh)return;o.frustumCulled=false;o.receiveShadow=o.name!=='shade';o.castShadow=true;
   if(o.name==='shade'){o.material=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,side:T.DoubleSide});return}   // light twin of the body: it only throws the shadow
   if(a.scene.getObjectByName('shade'))o.castShadow=false;
   for(const x of[].concat(o.material)){x.roughness=.78;x.metalness=.05;if(x.map)x.map.anisotropy=4}});
  this.ready=true;
 }
 man(a){
  let h=this.men.get(a.id);if(h)return h;
  const sex=FEMALE.has(a.id)?'f':'m',body=clone((this.models.get(a.id)||this.spare).scene),root=new T.Group();   // own skeleton for everyone
  body.scale.multiplyScalar(SIZE*.01);root.add(body);const blob=new T.Mesh(this.spotGeo,this.spotMat);blob.renderOrder=2;this.S.add(root,blob);const sk=body.getObjectByProperty('isSkinnedMesh',true)?.skeleton;body.traverse(o=>{if(o.isSkinnedMesh&&sk&&o.skeleton!==sk&&o.skeleton.bones.length===sk.bones.length)o.skeleton=sk});
  const mixer=new T.AnimationMixer(body),acts={};for(const c of this.moves[sex])acts[c.name]=mixer.clipAction(c);
  const b={};body.traverse(o=>{if(o.isBone)b[o.name]=o});
  h={root,body,blob,mixer,acts,b,sex,cur:null,pace:PACE[sex]*SIZE,ik:0,base:new Map(),mats:null,top:PACE[sex]*SIZE*rand(.8,.95),speed:0,real:0,yaw:rand(-1,1),aim:null,mode:'stand',tr:null,y:0,next:0,seed:Math.random()*100,stuck:0,head:new T.Vector3()};
  this.men.set(a.id,h);this.play(h,'idle',0);return h;
 }
 play(h,name,fade=FADE){
  const n=h.acts[name]||h.acts.idle;if(h.cur===n)return;
  n.reset();n.time=Math.random()*n.getClip().duration;n.setEffectiveTimeScale(name==='walk'?.6:rand(.92,1.06)).setEffectiveWeight(1);   // random start: nobody moves in step
  if(h.cur){n.fadeIn(fade);h.cur.fadeOut(fade)}n.play();h.cur=n;h.name=name;
 }
 /* ---- orders ---- */
 go(a,s,instant){const h=this.man(a);a.spot=s;
  if(instant){Object.assign(h,{mode:s.sit?'seated':'stand',tr:null,yaw:s.rot,aim:null,speed:0,y:s.sit?s.dy:0,next:0});a.x=s.x;a.z=s.z;a.path=[];a.seated=!!s.sit;this.play(h,s.sit?(s.lounge?'sit':'type'):'idle',0);return}
  if(h.mode==='seated'||h.mode==='sitting'){const o=h.seat||s;h.mode='rise';h.tr={t:0,x:a.x,z:a.z,y:h.y,tx:o.ax??a.x,tz:o.az??a.z,yaw:h.yaw};a.seated=false;a.path=[];this.play(h,'idle');return}
  if(h.mode!=='rise')this.plan(a,h)}
 plan(a,h){const s=a.spot,tx=s.sit?s.ax:s.x,tz=s.sit?s.az:s.z,r=this.route(a.x,a.z,tx,tz);a.path=r&&r.length?r:[{x:tx,z:tz}];h.mode='walk';h.stuck=0;h.ghost=!r;a.seated=false}
 /* ---- one step in time ---- */
 update(dt,t,agents){
  for(const a of agents){const h=this.man(a);a.moving=h.mode==='walk';
   if(h.mode==='walk')this.walk(a,h,dt,agents);
   else if(h.mode==='sitting'||h.mode==='rise')this.shift(a,h,dt);
   else{h.speed=h.real=0;this.act(a,h,t,agents)}
   if(h.aim!=null)h.yaw+=turnStep(turnTo(h.yaw,h.aim),1-Math.exp(-5*dt),dt);
   Q.setFromAxisAngle(UP,h.yaw);h.root.quaternion.slerp(Q,1-Math.exp(-14*dt));
   h.root.position.set(a.x,h.y,a.z);h.blob.position.set(a.x,.03,a.z);if(a.hi&&!h.ring){h.ring=new T.Mesh(this.ringGeo??=new T.RingGeometry(.5,.6,40).rotateX(-Math.PI/2),this.ringMat??=new T.MeshBasicMaterial({color:0x68ccd1,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}));h.ring.renderOrder=3;this.S.add(h.ring)}if(h.ring){h.ring.visible=!!a.hi;h.ring.position.set(a.x,.05,a.z)}
   if(h.name==='walk')h.cur.setEffectiveTimeScale(clamp(h.real/h.pace,.12,1.4));      // steps match the ground speed: no sliding
   for(const[b,q]of h.base)b.quaternion.copy(q);h.base.clear();                                             // undo last frame's hand work, then play the recorded move
   if(!this.still)h.mixer.update(dt);else if(!h.posed||h.posed!==h.name){h.posed=h.name;h.mixer.update(FADE+.05)}
   const typing=a.state==='working'&&h.mode==='seated'&&a.spot.zone==='desk'&&h.name==='type';h.ik+=((typing?1:0)-h.ik)*(1-Math.exp(-6*dt));if(h.ik>.01){h.root.updateMatrixWorld(true);this.type(a,h,t)}
   if(h.dim!==!!a.dim){h.dim=!!a.dim;if(!h.mats){h.mats=[];h.body.traverse(o=>{if(!o.isMesh||o.name==='shade')return;const own=[].concat(o.material).map(m=>m.clone());h.mats.push(...own);o.material=own.length>1?own:own[0]})}for(const m of h.mats)m.color.setScalar(h.dim?.45:1)}
   h.blob.updateMatrixWorld();h.ring?.updateMatrixWorld();h.root.updateMatrixWorld(true);(h.b.Bip01_Head||h.root).getWorldPosition(h.head);
  }
 }
 walk(a,h,dt,agents){
  const P=a.path;while(P.length>1&&Math.hypot(P[0].x-a.x,P[0].z-a.z)<.32)P.shift();
  if(!P.length)return this.arrive(a,h);
  let dx=P[0].x-a.x,dz=P[0].z-a.z,d=Math.hypot(dx,dz),left=d;for(let i=1;i<P.length;i++)left+=Math.hypot(P[i].x-P[i-1].x,P[i].z-P[i-1].z);
  if(left<.07||(left<.3&&h.stuck>.8))return this.arrive(a,h);
  const want=Math.atan2(dx,dz),off=Math.abs(turnTo(h.yaw,want));h.aim=null;h.yaw+=turnStep(turnTo(h.yaw,want),1-Math.exp(-6.5*dt),dt);
  const goal=Math.min(h.top,Math.sqrt(2*1.5*left)+.06)*clamp(1.15-off*.75,.08,1);                       // ease out near the end, slow down in turns
  h.speed+=clamp(goal-h.speed,-3.2*dt,1.9*dt);                                                            // ease in
  const near=clamp(d/.8,0,1)*.4;let vx=dx/d*(1-near)+Math.sin(h.yaw)*near,vz=dz/d*(1-near)+Math.cos(h.yaw)*near;const n=Math.hypot(vx,vz)||1;vx=vx/n*h.speed;vz=vz/n*h.speed;
  if(h.stuck<2.5)for(const o of agents){if(o===a||o.x==null)continue;const ex=a.x-o.x,ez=a.z-o.z,e=Math.hypot(ex,ez);if(e>.75||e<.001)continue;const k=(.75-e)*2.2,side=(ex*dz-ez*dx)>=0?1:-1;vx+=ex/e*k*.6+dz/d*k*side*.8;vz+=ez/e*k*.6-dx/d*k*side*.8}
  const x0=a.x,z0=a.z;a.x+=vx*dt;a.z+=vz*dt;if(!h.ghost)this.clear(a);
  const moved=Math.hypot(a.x-x0,a.z-z0)/dt;h.real+=(moved-h.real)*(1-Math.exp(-12*dt));h.stuck=moved<.12&&h.speed>.2?h.stuck+dt:Math.max(0,h.stuck-dt);
  if(h.stuck>4){this.plan(a,h);h.ghost=true}
  this.play(h,'walk');h.y=0;
 }
 clear(a){for(const[x0,z0,x1,z1]of this.blocks){const cx=clamp(a.x,x0,x1),cz=clamp(a.z,z0,z1),dx=a.x-cx,dz=a.z-cz,d=Math.hypot(dx,dz);if(d>=RADIUS)continue;
   if(d>1e-4){a.x=cx+dx/d*RADIUS;a.z=cz+dz/d*RADIUS}else{const s=[[a.x-x0,-1,0],[x1-a.x,1,0],[a.z-z0,0,-1],[z1-a.z,0,1]].sort((p,q)=>p[0]-q[0])[0];a.x+=s[1]*(s[0]+RADIUS);a.z+=s[2]*(s[0]+RADIUS)}}}
 arrive(a,h){const s=a.spot;a.path=[];h.speed=h.real=0;h.next=0;
  if(s.sit){h.mode='sitting';h.seat=s;h.tr={t:0,x:a.x,z:a.z,y:0,tx:s.x,tz:s.z,yaw:h.yaw};this.play(h,'idle')}else{h.mode='stand';h.aim=s.rot;this.play(h,'idle')}}
 shift(a,h,dt){const r=h.tr,s=h.seat||a.spot;r.t+=dt;
  if(h.mode==='sitting'){                                                                                 // turn first, then lower into the chair
   h.yaw=r.yaw+turnTo(r.yaw,s.rot)*smooth(clamp(r.t/.75,0,1));if(r.t>.45)this.play(h,s.lounge?'sit':'type');const k=smooth(clamp((r.t-.3)/.85,0,1));a.x=r.x+(r.tx-r.x)*k;a.z=r.z+(r.tz-r.z)*k;h.y=s.dy*k;
   if(r.t>1.2){h.mode='seated';h.aim=null;h.yaw=s.rot;a.seated=true;h.next=0}
  }else{const k=smooth(clamp(r.t/.8,0,1));a.x=r.x+(r.tx-r.x)*k;a.z=r.z+(r.tz-r.z)*k;h.y=r.y*(1-k);if(r.t>.85){h.y=0;this.plan(a,h)}}}
 /* ---- what to do when standing or seated ---- */
 act(a,h,t,agents){const s=a.spot;if(!s)return;const now=t/1000;
  if(h.mode==='seated'&&s.zone==='desk'){h.aim=null;const w=a.state==='blocked'?'think':a.state==='working'?'type':'typelook';if(h.name!==w)this.play(h,w);return}
  let mate=null,best=3.2;if(s.zone!=='walk'&&s.zone!=='desk')for(const o of agents){if(o===a||!o.spot||o.spot.zone!==s.zone)continue;const g=this.men.get(o.id);if(!g||(g.mode!=='stand'&&g.mode!=='seated'))continue;const d=Math.hypot(o.x-a.x,o.z-a.z);if(d<best){best=d;mate=o}}
  if(h.mode==='stand')h.aim=mate?Math.atan2(mate.x-a.x,mate.z-a.z):s.rot;
  const turn=Math.floor(now/6),k=mate?[a.id,mate.id].sort():null,talks=k&&k[turn%2]===a.id;
  if(h.mode==='seated'){const w=s.lounge?'sit':talks?'think':'typelook';if(h.name!==w)this.play(h,w);return}
  if(mate){const w=talks?(turn%4<2?'talk':'talk2'):'listen';if(h.name!==w&&(talks?!/^talk/.test(h.name):true))this.play(h,w);return}
  if(now>h.next){h.next=now+rand(6,12);this.play(h,['idle','stand','look'][Math.random()*3|0])}}
 /* hands on the keyboard: two-bone reach for each arm, then moving wrists and fingers */
 keep(h,b){if(!h.base.has(b))h.base.set(b,b.quaternion.clone())}
 swing(b,axis,ang){Q.setFromAxisAngle(axis,ang);b.parent.getWorldQuaternion(P1);P2.copy(P1).invert().multiply(Q).multiply(P1);b.quaternion.premultiply(P2);b.updateMatrixWorld(true)}
 reach(h,S,to){const b=h.b,u=b[`Bip01_${S}_UpperArm`],f=b[`Bip01_${S}_Forearm`],hd=b[`Bip01_${S}_Hand`];if(!u||!f||!hd)return;for(const x of[u,f,hd])this.keep(h,x);const start=[u.quaternion.clone(),f.quaternion.clone()];
  const s=u.getWorldPosition(A),e=f.getWorldPosition(B),w=hd.getWorldPosition(C),l1=s.distanceTo(e),l2=e.distanceTo(w),d=clamp(s.distanceTo(to),Math.abs(l1-l2)+.02,(l1+l2)*.985);
  E1.copy(s).sub(e).normalize();E2.copy(w).sub(e).normalize();N.crossVectors(E1,E2);if(N.lengthSq()<1e-6)N.set(1,0,0);N.normalize();
  this.swing(f,N,Math.acos(clamp((l1*l1+l2*l2-d*d)/(2*l1*l2),-1,1))-Math.acos(clamp(E1.dot(E2),-1,1)));
  hd.getWorldPosition(C);E1.copy(C).sub(s).normalize();E2.copy(to).sub(s).normalize();N.crossVectors(E1,E2);if(N.lengthSq()>1e-8)this.swing(u,N.normalize(),Math.acos(clamp(E1.dot(E2),-1,1)));
  // let the elbow hang down and slightly out
  f.getWorldPosition(B);E1.copy(B).sub(s).projectOnPlane(E2).normalize();N.set(S==='R'?.45:-.45,-1,0).applyQuaternion(h.root.quaternion);N.x*=-1;N.z*=-1;N.projectOnPlane(E2).normalize();const an=Math.atan2(E2.dot(C.crossVectors(E1,N)),E1.dot(N));this.swing(u,E2,an);
  // palm down, fingers forward
  const f1=b[`Bip01_${S}_Finger1`],f2=b[`Bip01_${S}_Finger2`],f4=b[`Bip01_${S}_Finger4`];if(f1&&f2&&f4){const h0=hd.quaternion.clone();
   E2.set(Math.sin(h.yaw),-.22,Math.cos(h.yaw)).normalize();E1.copy(f2.getWorldPosition(A)).sub(hd.getWorldPosition(B)).normalize();N.crossVectors(E1,E2);if(N.lengthSq()>1e-8)this.swing(hd,N.normalize(),Math.acos(clamp(E1.dot(E2),-1,1)));
   E1.copy(f4.getWorldPosition(A)).sub(f1.getWorldPosition(B)).projectOnPlane(E2).normalize();const sd=S==='R'?-1:1;N.set(Math.cos(h.yaw)*sd,0,-Math.sin(h.yaw)*sd).projectOnPlane(E2).normalize();this.swing(hd,E2,Math.atan2(E2.dot(C.crossVectors(E1,N)),E1.dot(N)));
   hd.quaternion.copy(h0.slerp(hd.quaternion,h.ik))}
  u.quaternion.copy(start[0].slerp(u.quaternion,h.ik));f.quaternion.copy(start[1].slerp(f.quaternion,h.ik));u.updateMatrixWorld(true)}
 type(a,h,t){const b=h.b,s=t/1000+h.seed,burst=Math.sin(s*.9)>-.55?1:.12,k=a.spot.keys;
  for(const[S,o]of[['L',0],['R',1.7]]){if(k)this.reach(h,S,G.set(k.x+(S==='L'?-.15:.15)+Math.sin(s*2.3+o)*.035*burst,k.y+.075+Math.max(0,Math.sin(s*9+o))*.018*burst,k.z+.1));
   for(let i=1;i<5;i++){const f=b[`Bip01_${S}_Finger${i}`];if(f){this.keep(h,f);f.rotateZ(Math.max(0,Math.sin(s*(11+i)+i*2.1+o))*-.38*burst)}}}
  const hd=b.Bip01_Head;if(hd){this.keep(h,hd);hd.rotateX(Math.sin(s*.45)*.07)}}
 /* ---- picture ---- */
 view(fullW,fullH,x,y,w,h){const dpr=Math.min(devicePixelRatio||1,Math.sqrt(2.6e6/Math.max(1,w*h)));if(this._w!==w||this._h!==h||this._d!==dpr){this.R.setPixelRatio(dpr);this.R.setSize(w,h);this._w=w;this._h=h;this._d=dpr}
  this.cam.aspect=fullW/fullH;this.cam.setViewOffset(fullW,fullH,x,y,w,h)}
 render(){this.R.shadowMap.needsUpdate=!(this.n=((this.n||0)+1)%2);this.R.render(this.S,this.cam)}
}
