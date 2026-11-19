import * as THREE from './assets/three/three.module.js';

// One world-space center for the model's rotation axis, shadow and turntable.
export function createPreviewRig(model,{hover=true}={}){
 model.updateMatrixWorld(true);
 const box=new THREE.Box3().setFromObject(model,true),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 const radius=Math.max(1.4,Math.hypot(size.x,size.y)*.57),height=size.z;
 const rig=new THREE.Group(),spinner=new THREE.Group(),podium=new THREE.Group();
 const anchor=new THREE.Group();anchor.add(model);anchor.position.set(-center.x,-center.y,-box.min.z);
 anchor.position.z+=hover?Math.max(.25,Math.min(1,height*.12)):0;
 spinner.add(anchor);rig.add(spinner,podium);
 const thickness=radius*.045;
 const base=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,thickness,80),new THREE.MeshStandardMaterial({color:'#353e4b',roughness:.85,metalness:.15}));
 base.rotation.x=Math.PI/2;base.position.z=-thickness/2;podium.add(base);
 const rim=new THREE.Mesh(new THREE.TorusGeometry(radius,.025*radius,8,80),new THREE.MeshBasicMaterial({color:'#378bff'}));rim.position.z=-thickness*.2;podium.add(rim);
 const shadow=new THREE.Mesh(new THREE.CircleGeometry(radius*.72,64),new THREE.MeshBasicMaterial({color:'#111820',transparent:true,opacity:.25,depthWrite:false}));shadow.position.z=.015;podium.add(shadow);
 return {rig,spinner,podium,radius,height,target:new THREE.Vector3(0,0,height*.42),fitRadius:Math.hypot(radius,height*.58)};
}
