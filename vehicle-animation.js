import * as THREE from './assets/three/three.module.js';

const TAU=Math.PI*2;
export function angleDelta(from,to){return Math.atan2(Math.sin(to-from),Math.cos(to-from))}
export function approach(value,target,dt,rate=8){return value+(target-value)*(1-Math.exp(-rate*Math.max(0,Math.min(.1,dt))))}
// The saved client explicitly selects rotor quaternions, not the model's demo
// camera/translation tracks. Reuse that selection so animation cannot move a player.
export function rotorClip(clips=[]){const tracks=clips.flatMap(c=>c.tracks.filter(t=>/fan|rotor|prop|blade/i.test(t.name)&&/\.quaternion$/.test(t.name)));return tracks.length?new THREE.AnimationClip('Original rotors',Math.max(...clips.map(c=>c.duration)),tracks.map(t=>t.clone())):null}

function floatGeometry(mesh){const old=mesh.geometry,g=new THREE.BufferGeometry();for(const [key,a] of Object.entries(old.attributes)){const values=new Float32Array(a.count*a.itemSize);for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)values[i*a.itemSize+k]=a.getComponent(i,k);g.setAttribute(key,new THREE.BufferAttribute(values,a.itemSize))}if(old.index)g.setIndex(Array.from(old.index.array));for(const group of old.groups)g.addGroup(group.start,group.count,group.materialIndex);return g}

export function isWheelMaterial(name=''){const words=name.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z]+/);return words.some(word=>/^(?:wheels?|rims?|tyres?|tires?|hub)$/.test(word))&&!/steer|calip/i.test(name);}

// Some source assets merge all four wheels into one mesh. Split only triangles
// from wheel/rim/tyre materials, around their own axles, leaving the body untouched.
export function rigWheels(root){
 root.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(root,true),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),v=new THREE.Vector3(),normalMatrix=new THREE.Matrix3(),invRoot=new THREE.Matrix4().copy(root.matrixWorld).invert();
 const candidates=[];root.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&!Array.isArray(o.material)&&isWheelMaterial(o.material.name))candidates.push(o)});
 const buckets=new Map(),sources=[];
 for(const mesh of candidates){const geo=floatGeometry(mesh),pos=geo.attributes.position,norm=geo.attributes.normal,uv=geo.attributes.uv,index=geo.index?.array||Array.from({length:pos.count},(_,i)=>i),keep=[];normalMatrix.getNormalMatrix(mesh.matrixWorld);const world=[];
  for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);world.push(v.clone())}
  for(let n=0;n<index.length;n+=3){const ids=[index[n],index[n+1],index[n+2]],c=ids.reduce((r,i)=>r.add(world[i]),new THREE.Vector3()).multiplyScalar(1/3);
   if(Math.abs(c.y-center.y)<size.y*.24){keep.push(...ids);continue}
   const key=(c.x>center.x?'front':'rear')+(c.y>center.y?'L':'R');if(!buckets.has(key))buckets.set(key,[]);
   let part=buckets.get(key).find(x=>x.source===mesh);if(!part){part={source:mesh,positions:[],normals:[],attributes:{},indices:[]};buckets.get(key).push(part)}
   part.indices.push(...ids);for(const i of ids){part.positions.push(...world[i].toArray());if(norm){v.fromBufferAttribute(norm,i).applyMatrix3(normalMatrix).normalize();part.normals.push(...v.toArray())}for(const [name,attribute]of Object.entries(geo.attributes)){if(name==='position'||name==='normal')continue;const target=part.attributes[name]??={itemSize:attribute.itemSize,values:[]};if(name==='tangent'){v.fromBufferAttribute(attribute,i).transformDirection(mesh.matrixWorld);target.values.push(v.x,v.y,v.z,attribute.getW(i));}else for(let k=0;k<attribute.itemSize;k++)target.values.push(attribute.getComponent(i,k));}}
  }
  sources.push({mesh,geo,keep});
 }
 const rigs=[];
 for(const [key,parts]of buckets){const b=new THREE.Box3();for(const part of parts)for(let i=0;i<part.positions.length;i+=3)b.expandByPoint(new THREE.Vector3(...part.positions.slice(i,i+3)));const c=b.getCenter(new THREE.Vector3()),sz=b.getSize(new THREE.Vector3());if(sz.x>size.x*.3||sz.z>size.z*.8||b.min.z>box.min.z+size.z*.22||sz.x<.05||sz.z<.05){for(const part of parts){const source=sources.find(s=>s.mesh===part.source);for(const i of part.indices)source.keep.push(i);}continue;}const steer=new THREE.Group(),spin=new THREE.Group();steer.name='wheel-steer-'+key;spin.name='wheel-spin-'+key;steer.position.copy(c);steer.add(spin);
  // Attach in normalized world coordinates below a compensating matrix.
  const holder=new THREE.Group();holder.matrixAutoUpdate=false;holder.matrix.copy(invRoot);root.add(holder);holder.add(steer);
  for(const part of parts){const g=new THREE.BufferGeometry();for(let i=0;i<part.positions.length;i+=3){part.positions[i]-=c.x;part.positions[i+1]-=c.y;part.positions[i+2]-=c.z}g.setAttribute('position',new THREE.Float32BufferAttribute(part.positions,3));if(part.normals.length)g.setAttribute('normal',new THREE.Float32BufferAttribute(part.normals,3));else g.computeVertexNormals();for(const [name,attribute]of Object.entries(part.attributes))g.setAttribute(name,new THREE.Float32BufferAttribute(attribute.values,attribute.itemSize));const m=new THREE.Mesh(g,part.source.material.clone());m.frustumCulled=false;spin.add(m)}
  rigs.push({steer,spin,front:key.startsWith('front'),radius:Math.max(.15,(sz.x+sz.z)/4)});
 }
 // A malformed wheel mesh must never disappear from an otherwise valid model.
 if(rigs.length){for(const {mesh,geo,keep}of sources){geo.setIndex(keep);mesh.geometry.dispose();mesh.geometry=geo;mesh.visible=geo.index.count>0}}else for(const {geo}of sources)geo.dispose();
 return rigs;
}

function makeExhaust(parent,box,rocket){const group=new THREE.Group();group.name='estimated-exhaust';const h=box.max.z-box.min.z,len=box.max.x-box.min.x;
 const outer=new THREE.Mesh(new THREE.ConeGeometry(rocket?h*.07:len*.025,rocket?h*.3:len*.17,10),new THREE.MeshBasicMaterial({color:rocket?0xff8139:0x78a9ff,transparent:true,opacity:.55,depthWrite:false,blending:THREE.AdditiveBlending}));
 const inner=new THREE.Mesh(outer.geometry.clone(),new THREE.MeshBasicMaterial({color:0xdbefff,transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending}));inner.scale.set(.48,.8,.48);group.add(outer,inner);
 if(rocket){outer.rotation.x=-Math.PI/2;inner.rotation.x=-Math.PI/2;outer.position.z=-h*.15;inner.position.z=-h*.12;group.position.set(0,0,box.min.z)}else{outer.rotation.z=Math.PI/2;inner.rotation.z=Math.PI/2;outer.position.x=-len*.08;inner.position.x=-len*.06;group.position.set(box.min.x,0,box.min.z+h*.45)}
 parent.add(group);group.visible=false;return group;
}

// Missing source clips use restrained local effects. They do not change roads,
// physics, altitude or capture positions; only the rendered miniature moves.
export function attachVehicleAnimation(model,root,raw,id,clips=[]){
 const clip=rotorClip(clips),mixer=clip?new THREE.AnimationMixer(raw):null;if(clip)mixer.clipAction(clip).play();
 const car=['prius','camry','tesla','g63','brabus','phantom','drodster','gt9rs'].includes(id),air=['heli','jet','rocket','drodster'].includes(id),rocket=id==='rocket';
 const wheels=car?rigWheels(root):[];root.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(root,true),effects=new THREE.Group();effects.matrixAutoUpdate=false;effects.matrix.copy(root.matrixWorld).invert();root.add(effects);
 const flame=['jet','rocket'].includes(id)?makeExhaust(effects,box,rocket):null;
 const base=root.position.clone(),baseRotation=root.rotation.clone();let phase=0,throttle=0,bank=0,elapsed=0,disposed=false;
 const controller={info:{id,sourceRotorTracks:clip?.tracks.length||0,wheels:wheels.length,estimated:!clip},
  update(dt,{moving=false,speed=0,turn=0,preview=false,reduced=false}={}){if(disposed)return false;dt=Math.max(0,Math.min(.1,dt));elapsed+=dt;throttle=approach(throttle,moving?1:0,dt,6);bank=approach(bank,Math.max(-1,Math.min(1,turn)),dt,6);
   // Imported helicopter rotations remain active during hovering.
   if(mixer&&!reduced)mixer.update(dt);
   const actualSpeed=preview?3.5*throttle:Math.max(0,speed)*throttle;phase=(phase+actualSpeed*dt)%10000;
   for(const w of wheels){w.spin.rotation.y=reduced?0:phase/w.radius%TAU;w.steer.rotation.z=reduced?0:w.front?-bank*.18:0}
   root.position.copy(base);root.rotation.copy(baseRotation);
   if(!reduced&&car&&!air){root.rotation.x=baseRotation.x+bank*.012*throttle;root.rotation.y=baseRotation.y+Math.sin(elapsed*3)*.002*throttle;}
   if(!reduced&&air){if(id==='heli'||id==='drodster')root.position.z+=Math.sin(elapsed*1.8)*.08;root.rotation.x=baseRotation.x+bank*(id==='jet'?.06:.025)*throttle;if(id==='heli')root.rotation.y=baseRotation.y+throttle*.025}
   if(flame){flame.visible=throttle>.015;const flicker=reduced?1:1+.12*Math.sin(elapsed*40)+.06*Math.sin(elapsed*33);flame.scale.set(1,1,1);if(rocket)flame.scale.z=(.25+.75*throttle)*flicker;else flame.scale.x=(.2+.8*throttle)*flicker}
   return !reduced&&(!!mixer||air||throttle>.001||Math.abs(bank)>.001);
  },dispose(){disposed=true;mixer?.stopAllAction();mixer?.uncacheRoot(raw)},get phase(){return phase},get throttle(){return throttle}};
 Object.defineProperty(model.userData,'animation',{value:controller,enumerable:false});return controller;
}

// Smooth visible turns without overshooting or changing the authoritative position.
export class Facing{constructor(heading=0){this.heading=heading}update(target,dt){const d=angleDelta(this.heading,target);this.heading+=d*(1-Math.exp(-12*Math.max(0,Math.min(.1,dt))));return {heading:this.heading,turn:Math.max(-1,Math.min(1,d*2))}}}
