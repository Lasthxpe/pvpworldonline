import * as THREE from './assets/three/three.module.js';
import {skins} from './content.js';
// Original tabletop miniatures, shared between map rendering and future previews.
export function piece(p){
 const g=new THREE.Group(),paint=new THREE.MeshStandardMaterial({color:p.color||'#e6634c',roughness:.38,metalness:.2}),dark=new THREE.MeshStandardMaterial({color:'#20262e',roughness:.85}),chrome=new THREE.MeshStandardMaterial({color:'#c2cbd3',metalness:.65,roughness:.3}),glass=new THREE.MeshStandardMaterial({color:'#8db9cd',metalness:.4,roughness:.15}),skinMat=new THREE.MeshStandardMaterial({color:'#deb58f'});
 const add=(geometry,material,x,y,z,rotation)=>{const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);if(rotation)m.rotation.set(...rotation);g.add(m);return m};
 const box=(x,y,z,w,l,h,material=paint)=>add(new THREE.BoxGeometry(w,l,h),material,x,y,z);
 const sphere=(x,y,z,r,material)=>add(new THREE.SphereGeometry(r,12,8),material,x,y,z);
 const cylinder=(x,y,z,r,h,material=paint,rotation=[Math.PI/2,0,0],top=r)=>add(new THREE.CylinderGeometry(top,r,h,16),material,x,y,z,rotation);
 const wing=(coords,z,material=paint)=>{const shape=new THREE.Shape();coords.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();const mesh=add(new THREE.ExtrudeGeometry(shape,{depth:.18,bevelEnabled:false}),material,0,0,z);return mesh};
 if(p.vehicle==='foot'){
 const s=skins.find(s=>s.id===p.skin)||skins[0],shirt=new THREE.MeshStandardMaterial({color:s.color,roughness:.85}),robot=p.skin==='robot',block=p.skin==='block';
 box(0,0,2.35,1.05,.62,1.45,shirt);box(-.7,0,2.25,.32,.42,1.4,robot?chrome:shirt);box(.7,0,2.25,.32,.42,1.4,robot?chrome:shirt);
 if(robot||block)box(0,0,3.55,.85,.7,.8,robot?chrome:skinMat);else sphere(0,0,3.55,.47,skinMat);
 if(robot){box(0,.38,3.58,.62,.05,.2,glass);cylinder(0,0,4.15,.06,.45,chrome)}else{box(0,-.09,3.88,.8,.6,.2,dark);if(p.skin==='cap')box(0,.4,3.9,.8,.5,.12,chrome)}
 for(const x of [-.3,.3]){box(x,0,.99,.4,.5,1.3,robot?chrome:dark);box(x,.15,.29,.48,.85,.3,chrome)}
 if(p.skin==='suit'){box(0,.325,2.55,.21,.03,1.0,chrome);box(0,.35,2.55,.07,.03,.75,dark)}
 if(p.skin==='hawaiian')for(const x of [-.3,.3])for(const z of [2,2.5,2.9])box(x,.32,z,.15,.03,.12,chrome);
 g.scale.setScalar(p.skin==='giant'?3:2);g.userData.key=p.vehicle+':'+p.skin+':'+(p.upgrade||0);return glow(g,p.upgrade)
 }
 if(p.vehicle==='rocket'){
 cylinder(0,0,5,1,8,chrome);cylinder(0,0,10,1,2,paint,[Math.PI/2,0,0],0);sphere(0,1,7,.45,glass);for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5]){const f=box(Math.sin(a)*1.3,Math.cos(a)*1.3,2,.3,2.4,2.3);f.rotation.z=a}cylinder(0,0,.9,.65,.7,dark)
 }else if(p.vehicle==='heli'){
 sphere(0,1,2.3,1.6,paint).scale.set(1,1.5,.85);sphere(0,2,2.5,1.2,glass).scale.set(1,.75,.8);box(0,-3,2.2,.45,5,.45);box(0,-5.5,2.8,.16,1.1,1.8);box(0,0,4.2,.3,.3,1);box(0,0,4.8,10,.2,.1,dark);box(0,0,4.8,.2,10,.1,dark);box(0,-5.7,2.8,2.1,.12,.15,dark);for(const x of [-1.6,1.6]){box(x,0,.4,.14,5,.14,chrome);box(x,0,1,.13,.13,1.1,chrome)}
 }else if(p.vehicle==='jet'){
 cylinder(0,0,2.8,.8,10,paint,[0,0,0]);sphere(0,5,2.8,.8,paint).scale.set(1,1.8,1);sphere(0,3.6,3.4,.55,glass).scale.set(.8,1.7,.3);wing([[-.5,1],[-7,-2],[-7,-3],[-.4,-1]],2.6);wing([[.5,1],[7,-2],[7,-3],[.4,-1]],2.6);wing([[-.4,-3],[-3,-4.6],[-3,-5.2],[.4,-4.3],[3,-5.2],[3,-4.6],[.4,-3]],3);box(0,-4.2,3.9,.15,1.6,2);for(const x of [-2.2,2.2])cylinder(x,-1,2.1,.4,2,chrome,[0,0,0]);for(const x of [-.8,.8])for(let y=-2;y<3;y++)sphere(x,y,3,.12,glass)
 }else{
 const suv=['kubatura','brabus'].includes(p.vehicle),sports=['huesla','drodster'].includes(p.vehicle),luxury=p.vehicle==='royce',length=luxury?6.5:p.vehicle==='primus'?4.8:p.vehicle==='camry'?6:sports?5.5:5.7,width=suv?3:p.vehicle==='primus'?2.4:2.65,height=suv?1.8:p.vehicle==='primus'?1.4:1.25;
 box(0,0,1.15,width,length,height);box(0,-.35,2.05,width*.88,length*(p.vehicle==='primus'?.55:.48),suv?1.45:sports?.65:1,paint);box(0,length*.19,2.15,width*.75,.1,suv?1:.55,glass);box(0,-length*.29,2.1,width*.75,.1,suv?1:.5,glass);
 for(const x of [-width*.45,width*.45]){box(x,-.33,2.16,.03,length*.39,suv?.95:.5,glass);box(x,-.3,2.15,.06,.12,.8,paint);box(x*1.17,1,1.9,.3,.4,.2)}
 for(const x of [-width*.52,width*.52])for(const y of [-length*.32,length*.32]){cylinder(x,y,.75,suv?.68:.56,.38,dark,[0,0,Math.PI/2]);cylinder(x*1.02,y,.75,suv?.38:.32,.4,chrome,[0,0,Math.PI/2])}
 for(const x of [-width*.32,width*.32]){box(x,length/2+.02,1.3,.55,.05,.3,chrome);box(x,-length/2-.02,1.3,.5,.05,.22,new THREE.MeshStandardMaterial({color:'#ef3c39'}))}box(0,length/2+.02,.95,width*.45,.05,.35,dark);
 if(sports){box(0,-length*.45,2.02,width*1.1,.5,.12,dark);for(const x of [-.75,.75])box(x,-length*.45,1.8,.12,.1,.4,dark)}if(luxury){box(0,length/2+.05,1.32,.8,.1,.8,chrome);box(0,1.8,1.9,.12,.12,.35,chrome)}if(suv)box(0,-length/2-.15,1.6,1.25,.4,1.25,dark);if(p.vehicle==='kubatura'){for(const x of [-1.2,1.2])box(x,-.3,2.9,.12,3,.12,dark)}if(p.vehicle==='brabus'){box(0,length/2+.2,.9,width*.9,.25,.15,chrome);box(0,-.3,2.85,width*.7,1.7,.08,dark)}
 if(p.vehicle==='drodster')for(const x of [-2.2,2.2]){wing([[0,0],[x*2,-1],[x*2,-2],[0,-1]],1.3);cylinder(x,-.7,1.4,.5,1.3,chrome,[0,0,0])}
 }
 g.scale.setScalar(2);g.userData.key=p.vehicle+':'+p.skin+':'+(p.upgrade||0);return glow(g,p.upgrade)
}
function glow(g,n){if(n){const color=n>=10?'#ffce4b':n>=8?'#ff8c35':n>=6?'#f25659':n>=4?'#a767ef':'#4d97ff';const ring=new THREE.Mesh(new THREE.TorusGeometry(3.6,.06,6,40),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.85}));ring.position.z=.08;g.add(ring)}return g}
let previewRenderer,previewObject,previewScene,previewAngle=.6,previewKey='';
export function mountPreview(root,p){
 const stage=root.querySelector('.vehicle-stage')||root.querySelector('.skin-model');if(!stage)return;
 if(!previewRenderer){try{previewRenderer=new THREE.WebGLRenderer({antialias:true,alpha:true});previewRenderer.setPixelRatio(Math.min(devicePixelRatio,2));previewScene=new THREE.Scene();previewScene.add(new THREE.HemisphereLight(0xe7f0ff,0x40504a,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(8,5,18);previewScene.add(light)}catch{return}}
 if(previewObject){previewScene.remove(previewObject);previewObject.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}
 const character=stage.classList.contains('skin-model');previewObject=piece({...p,vehicle:character?'foot':stage.dataset.previewVehicle||p.vehicle,upgrade:character?0:p.armour?.[stage.dataset.previewVehicle||p.vehicle]||0});previewScene.add(previewObject);const nextKey=character?'skin:'+p.skin:stage.dataset.previewVehicle||p.vehicle;if(nextKey!==previewKey){previewAngle=.6;previewKey=nextKey}previewObject.rotation.z=previewAngle;
 const width=Math.max(100,stage.clientWidth),height=character?300:210;previewRenderer.setSize(width,height);const canvas=previewRenderer.domElement;canvas.className='piece-preview';canvas.setAttribute('aria-label',(character?'Character':'Vehicle')+' 3D preview; drag to rotate');stage.querySelector(':scope > .asset-art')?.remove();stage.prepend(canvas);
 const camera=new THREE.PerspectiveCamera(32,width/height,.1,300);camera.up.set(0,0,1);const bounds=new THREE.Box3().setFromObject(previewObject),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),dist=Math.max(size.x,size.y,size.z)*2.3;camera.position.set(dist*.7,dist,center.z+dist*.65);camera.lookAt(center);camera.zoom=character?1.2:1.3;camera.updateProjectionMatrix();const render=()=>previewRenderer.render(previewScene,camera);render();let x=null;canvas.onpointerdown=e=>{x=e.clientX;canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(x!==null){previewAngle+=(e.clientX-x)*.012;previewObject.rotation.z=previewAngle;x=e.clientX;render()}};canvas.onpointerup=()=>x=null;canvas.onpointercancel=()=>x=null;
}
