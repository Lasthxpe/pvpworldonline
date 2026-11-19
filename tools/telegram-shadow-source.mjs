import * as THREE from '../assets/three/three.module.js';
// Original articulated interpretation of the supplied turnaround. All details
// are real geometry; one vertex-colour material per limb, no billboard body.
export function createShadowSource({low=false}={}){
 const root=new THREE.Group();root.name='TelegramShadow';root.rotation.z=Math.PI;
 const cloth='#151c25',vest='#28333e',plate='#424e59',edge='#687984',blue='#1873b3',cyan='#19b8ed',rubber='#d0d5d4',black='#0c1118';
 const material=new THREE.MeshStandardMaterial({name:'ShadowVertexColour',vertexColors:true,roughness:.82,metalness:.12}),glow=new THREE.MeshStandardMaterial({name:'ShadowEyes',vertexColors:true,roughness:.4,emissive:'#08b5e4',emissiveIntensity:.75});
 const parts=[],part=(name,parent,pos)=>{const group=new THREE.Group();group.name=name;group.position.set(...pos);parent.add(group);group.userData.pieces=[];parts.push(group);return group;};
 const put=(parent,geometry,color,pos=[0,0,0],rotation=[0,0,0],emissive=false)=>{const matrix=new THREE.Matrix4().compose(new THREE.Vector3(...pos),new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),new THREE.Vector3(1,1,1));geometry.applyMatrix4(matrix);const g=geometry.index?geometry.toNonIndexed():geometry,c=new THREE.Color(color),colors=[];for(let i=0;i<g.attributes.position.count;i++)colors.push(c.r,c.g,c.b);g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));parent.userData.pieces.push({g,emissive});};
 const rounded=(w,d,h,r=.012)=>{r=Math.min(r,w*.2,h*.2);const x=-w/2,y=-h/2,s=new THREE.Shape();s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);const g=new THREE.ExtrudeGeometry(s,{depth:d,steps:1,curveSegments:low?1:3,bevelEnabled:!low,bevelSegments:1,bevelSize:Math.min(r*.35,d*.15),bevelThickness:Math.min(r*.35,d*.15)});g.translate(0,0,-d/2);g.rotateX(Math.PI/2);return g;};
 const box=(p,w,d,h,color,pos,rot)=>put(p,rounded(w,d,h),color,pos,rot);
 const ellipsoid=(p,w,d,h,color,pos)=>{const g=new THREE.SphereGeometry(1,low?8:14,low?6:10);g.scale(w/2,d/2,h/2);put(p,g,color,pos);};
 const capsule=(p,w,d,h,color,pos,rot)=>{const g=new THREE.CapsuleGeometry(.5,1,low?2:4,low?6:10);g.rotateX(Math.PI/2);g.scale(w,d,h/2);put(p,g,color,pos,rot);};
 const line=(p,a,b,r,color)=>{const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),dir=bv.clone().sub(av),g=new THREE.CylinderGeometry(r,r,dir.length(),low?4:6);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()));put(p,g,color,av.add(bv).multiplyScalar(.5).toArray());};
 const face=(p,points,color,emissive=false)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));g.computeVertexNormals();put(p,g,color,[0,0,0],[0,0,0],emissive);};
 const hips=part('hips',root,[0,0,1.02]),torso=part('torso',hips,[0,0,.16]),head=part('head',torso,[0,0,.48]);
 box(hips,.37,.25,.21,cloth,[0,0,-.025]);box(hips,.405,.27,.055,blue,[0,-.005,.045]);box(hips,.07,.025,.055,edge,[0,-.15,.045]);box(hips,.04,.032,.029,black,[0,-.169,.045]);
 capsule(torso,.43,.285,.50,cloth,[0,0,.085]);box(torso,.395,.29,.38,vest,[0,-.015,.095]);box(torso,.042,.018,.38,black,[0,-.171,.08]);line(torso,[0,-.183,-.1],[0,-.183,.27],.003,edge);
 for(const side of [-1,1]){
  box(torso,.032,.03,.39,blue,[side*.155,-.183,.10],[0,side*.07,side*.12]);box(torso,.047,.042,.035,edge,[side*.16,-.203,.22]);
  for(let i=0;i<3;i++){box(torso,.109,.075,.085,vest,[side*.091,-.203,.205-i*.111],[0,0,side*.19]);box(torso,.11,.012,.022,blue,[side*.091,-.251,.205-i*.111],[0,0,side*.19]);box(torso,.045,.014,.02,black,[side*.091,-.26,.205-i*.111]);}
  box(torso,.055,.045,.085,plate,[side*.205,-.075,.21],[0,side*.14,0]);
 }
 for(let i=0;i<3;i++)box(torso,.33,.042,.082,vest,[0,.164,.205-i*.104]);
 for(const side of [-1,1]){box(torso,.027,.025,.37,blue,[side*.159,.184,.08]);box(torso,.052,.04,.031,edge,[side*.153,.2,-.02]);}
 box(torso,.38,.04,.031,blue,[0,.179,-.105]);capsule(torso,.26,.23,.15,cloth,[0,0,.345]);
 // Hood and faceted respirator/mask, with asymmetrical cyan face markings.
 ellipsoid(head,.436,.41,.53,cloth,[0,.016,.075]);const rim=new THREE.TorusGeometry(1,.115,low?4:6,low?16:32);rim.rotateX(Math.PI/2);rim.scale(.177,.16,.222);put(head,rim,'#202831',[0,-.174,.072]);
 const A=[-.129,-.206,.212],B=[.129,-.206,.212],C=[-.153,-.224,.064],D=[.153,-.224,.064],E=[-.092,-.235,-.102],F=[.092,-.235,-.102],N=[0,-.298,.048],U=[0,-.255,.191],K=[0,-.257,-.126];
 face(head,[A,C,U,C,N,U,U,N,B,B,N,D,C,E,N,N,E,K,N,K,F,D,N,F],'#303b46');face(head,[A,U,B,E,K,F],'#48535f');
 face(head,[[-.12,-.26,.112],[-.022,-.281,.091],[-.042,-.277,.073],[.12,-.26,.112],[.042,-.277,.073],[.022,-.281,.091]],cyan,true);
 line(head,[-.062,-.253,.217],[-.095,-.277,.13],.008,blue);line(head,[-.095,-.277,.13],[-.073,-.277,.025],.008,cyan);line(head,[-.073,-.277,.025],[-.114,-.251,-.069],.006,blue);
 line(head,[-.022,-.26,.231],[-.06,-.278,.146],.006,cyan);
 box(head,.14,.022,.10,black,[0,-.278,-.063],[.08,0,0]);for(const side of [-1,1])line(head,[side*.025,-.296,-.108],[side*.045,-.296,-.034],.003,plate);
 line(head,[0,.211,.27],[0,.223,-.075],.0025,'#3a444c');
 for(const side of [-1,1]){
  const shoulder=part(side<0?'armL':'armR',torso,[side*.29,0,.27]);capsule(shoulder,.165,.18,.315,cloth,[0,0,-.126]);ellipsoid(shoulder,.18,.19,.12,vest,[0,-.005,-.022]);
  box(shoulder,.042,.027,.16,blue,[side*.055,-.087,-.074],[0,side*.1,0]);box(shoulder,.103,.018,.137,black,[side*.008,-.098,-.135]);
  // Crown and V insignia on the shoulder patch are geometry, not an emoji.
  const y=-.111;face(shoulder,[[-.03,y,-.102],[-.036,y,-.078],[-.016,y,-.089],[-.016,y,-.089],[0,y,-.073],[.014,y,-.089],[.014,y,-.089],[.035,y,-.078],[.027,y,-.102],[-.03,y,-.102],[-.016,y,-.089],[.014,y,-.089],[-.03,y,-.102],[.014,y,-.089],[.027,y,-.102]],rubber);
  line(shoulder,[-.023,-.113,-.126],[0,-.113,-.175],.006,blue);line(shoulder,[0,-.113,-.175],[.027,-.113,-.126],.006,cyan);
  const elbow=part(side<0?'elbowL':'elbowR',shoulder,[0,0,-.271]);ellipsoid(elbow,.16,.17,.13,vest,[0,0,0]);capsule(elbow,.139,.15,.286,cloth,[0,0,-.131]);box(elbow,.104,.055,.16,plate,[0,-.068,-.125],[.08,0,0]);box(elbow,.035,.02,.15,blue,[side*.048,-.094,-.122]);
  for(let i=0;i<3;i++)box(elbow,.105,.024,.014,edge,[0,-.104,-.075-i*.037]);
  const hand=part(side<0?'handL':'handR',elbow,[0,0,-.272]);box(hand,.112,.115,.105,black,[0,-.005,-.025]);box(hand,.093,.025,.06,plate,[0,-.07,-.017]);
  for(let i=0;i<4;i++){capsule(hand,.021,.039,.075,cloth,[-.037+i*.025,-.012,-.105]);ellipsoid(hand,.02,.017,.023,edge,[-.037+i*.025,-.042,-.074]);}capsule(hand,.026,.04,.074,cloth,[-side*.068,-.01,-.057],[0,side*.35,0]);
  const leg=part(side<0?'legL':'legR',hips,[side*.117,0,-.035]);capsule(leg,.207,.23,.429,cloth,[0,0,-.163]);box(leg,.024,.018,.28,blue,[side*.078,-.091,-.17],[0,side*.055,0]);box(leg,.09,.025,.10,vest,[side*.054,-.092,-.068]);
  const knee=part(side<0?'kneeL':'kneeR',leg,[0,0,-.369]);ellipsoid(knee,.17,.162,.18,vest,[0,-.021,-.012]);box(knee,.125,.057,.14,black,[0,-.109,-.006]);box(knee,.088,.017,.092,plate,[0,-.144,-.006]);
  for(const x of [-.047,.047])for(const z of [-.045,.038])ellipsoid(knee,.011,.008,.011,edge,[x,-.154,z]);
  capsule(knee,.156,.18,.404,cloth,[0,.008,-.213]);box(knee,.02,.02,.25,blue,[side*.054,-.077,-.25]);
  const foot=part(side<0?'footL':'footR',knee,[0,0,-.437]);capsule(foot,.151,.17,.21,cloth,[0,.013,.015]);box(foot,.17,.306,.131,black,[0,-.055,-.072]);box(foot,.179,.317,.039,rubber,[0,-.058,-.137]);ellipsoid(foot,.168,.125,.098,rubber,[0,-.16,-.069]);
  box(foot,.018,.012,.154,blue,[side*.071,-.066,.015]);for(let i=0;i<6;i++){const z=.065-i*.027,yy=-.083-i*.006;line(foot,[-.045,yy,z],[.045,yy-.008,z-.022],.0034,rubber);line(foot,[.045,yy,z],[-.045,yy-.008,z-.022],.0034,rubber);}
  for(let i=0;i<9;i++)line(foot,[-.071+i*.018,-.217,-.147],[-.071+i*.018,-.217,-.126],.0015,plate);
 }
 // Small waist hardware and clipped radio complete the reference silhouette.
 for(let i=0;i<5;i++){const ring=new THREE.TorusGeometry(.018,.003,4,8);put(hips,ring,edge,[-.18,-.145,-.035-i*.025],[Math.PI/2,i%2*Math.PI/2,0]);}
 box(torso,.045,.047,.12,plate,[-.19,-.18,.255],[0,0,-.2]);line(torso,[-.20,-.18,.30],[-.23,-.18,.38],.005,blue);
 for(const p of parts){for(const emissive of [false,true]){const source=p.userData.pieces.filter(x=>x.emissive===emissive);if(!source.length)continue;const geometry=new THREE.BufferGeometry();for(const key of ['position','normal','color']){const size=source.reduce((n,{g})=>n+g.attributes[key].array.length,0),values=new Float32Array(size);let at=0;for(const {g}of source){values.set(g.attributes[key].array,at);at+=g.attributes[key].array.length;}geometry.setAttribute(key,new THREE.BufferAttribute(values,3));}geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,emissive?glow:material);mesh.name=p.name+(emissive?'_eyes':'_surface');p.add(mesh);}for(const {g}of p.userData.pieces)g.dispose();delete p.userData.pieces;}
 root.updateMatrixWorld(true);return root;
}
