import {OUTLINE_ZOOM} from './assets/building-lod.js';
import {Facing} from './vehicle-animation.js';
import {originalPiece as piece,disposeOriginal} from './original-models.js';
import * as THREE from './assets/three/three.module.js';
import {LineSegmentsGeometry} from './assets/three/lines/LineSegmentsGeometry.js';
import {LineMaterial} from './assets/three/lines/LineMaterial.js';
import {LineSegments2} from './assets/three/lines/LineSegments2.js';
export function createPlayers(map,getPlayers,getZone=()=>null){
 // Draw the ground zone in the same render pass and from the exact same position as its player.
 const zoneScene=new THREE.Scene(),zoneFill=new THREE.Mesh(new THREE.CircleGeometry(1,96),new THREE.MeshBasicMaterial({transparent:true,opacity:.13,depthWrite:false,depthTest:true,side:THREE.DoubleSide})),zoneEdge=new THREE.Mesh(new THREE.RingGeometry(.993,1,96),new THREE.MeshBasicMaterial({transparent:true,opacity:.85,depthWrite:false,depthTest:true,side:THREE.DoubleSide}));zoneScene.add(zoneFill,zoneEdge);
 // Soft concentric waves stay inside the true capture radius; only the light moves.
 const zoneWaves=Array.from({length:2},()=>{const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,side:THREE.DoubleSide,uniforms:{tint:{value:new THREE.Color()},radius:{value:0},alpha:{value:0}},vertexShader:'varying vec2 localPosition; void main(){localPosition=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec2 localPosition; uniform vec3 tint; uniform float radius; uniform float alpha; void main(){float d=length(localPosition);float band=1.0-smoothstep(0.0,0.045,abs(d-radius));gl_FragColor=vec4(tint,band*alpha);}' });const wave=new THREE.Mesh(new THREE.CircleGeometry(1,96),material);wave.visible=false;zoneScene.add(wave);return wave;});
 const scene=new THREE.Scene(),camera=new THREE.Camera(),groups=new Map();scene.add(new THREE.HemisphereLight(0xffffff,0x35432e,2));const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-30,-20,60);scene.add(light);let renderer,lastFrame=0;
 map.addLayer({id:'players-3d',type:'custom',renderingMode:'3d',onAdd(m,gl){renderer=new THREE.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false},render(gl,args){const now=performance.now(),dt=Math.min(.1,(now-lastFrame)/1000||0);lastFrame=now;let animated=false;const players=getPlayers(now),zone=getZone(),local=players.find(p=>p.id===zone?.id);if(local){const active=(local.jobs||[]).length>0,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,pulse=active&&!reduced?(Math.sin(now/420)+1)/2:0;zoneFill.material.color.set(local.color);zoneEdge.material.color.set(local.color);zoneFill.material.opacity=.13+pulse*.09;zoneEdge.material.opacity=.55+pulse*.45;for(let i=0;i<zoneWaves.length;i++){const wave=zoneWaves[i],phase=((now/2400+i/zoneWaves.length)%1);wave.visible=active&&!reduced;wave.material.uniforms.tint.value.set(local.color);wave.material.uniforms.radius.value=.08+phase*.92;wave.material.uniforms.alpha.value=Math.sin(phase*Math.PI)*.30;}const c=maplibregl.MercatorCoordinate.fromLngLat(local.pos,.15),scale=c.meterInMercatorCoordinateUnits()*zone.radius;camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(new THREE.Matrix4().makeTranslation(c.x,c.y,c.z).scale(new THREE.Vector3(scale,-scale,scale)));camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();renderer.resetState();renderer.render(zoneScene,camera);animated=active;}const origin=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),unit=origin.meterInMercatorCoordinateUnits();const live=new Set(players.map(p=>p.id));for(const [id,g]of groups)if(!live.has(id)){scene.remove(g);disposeOriginal(g);groups.delete(id)}for(const group of groups.values())group.visible=false;for(const p of players){if(p.id===zone?.id&&Array.isArray(globalThis.__RMR_MOTION_TRACE)){const trace=globalThis.__RMR_MOTION_TRACE;trace.push({at:now,pos:[...p.pos],moving:p.moving,speed:p.speed});if(trace.length>1200)trace.shift();}const screen=map.project(p.pos),canvas=map.getCanvas();if(screen.x<-100||screen.y<-100||screen.x>canvas.clientWidth+100||screen.y>canvas.clientHeight+100){if(p.id===zone?.id&&p.moving)animated=true;continue;}animated=p.moving||animated;let g=groups.get(p.id);if(!g||g.userData.key!==p.vehicle+':'+p.skin+':'+(p.upgrade||0)+':'+p.color){if(g){scene.remove(g);disposeOriginal(g)}g=piece(p);groups.set(p.id,g);scene.add(g);g.userData.ready?.then(()=>map.triggerRepaint())}g.visible=true;g.userData.facing??=new Facing(p.heading);const facing=g.userData.facing.update(p.heading,dt);g.rotation.z=-facing.heading;for(const child of g.children)if(child.userData.animation)animated=child.userData.animation.update(dt,{moving:p.moving,speed:p.speed||0,turn:facing.turn,reduced:document.documentElement.dataset.motion==='less'||matchMedia('(prefers-reduced-motion: reduce)').matches})||animated;const c=maplibregl.MercatorCoordinate.fromLngLat(p.pos,({jet:16,rocket:12,heli:14,drodster:5}[p.vehicle]||0));g.position.set((c.x-origin.x)/unit,-(c.y-origin.y)/unit,c.z/unit);g.scale.setScalar(c.meterInMercatorCoordinateUnits()/unit);}
 camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(new THREE.Matrix4().makeTranslation(origin.x,origin.y,0).scale(new THREE.Vector3(unit,-unit,unit)));camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();renderer.resetState();renderer.render(scene,camera);renderer.resetState();if(animated)map.triggerRepaint()},onRemove(){for(const g of groups.values())disposeOriginal(g);groups.clear();for(const mesh of [zoneFill,zoneEdge,...zoneWaves]){mesh.geometry.dispose();mesh.material.dispose()}renderer?.dispose()}})
}
export function createBuildingOutlines(map,buildings){
 const first=buildings.features[0]?.geometry;const anchor=first?(first.type==='MultiPolygon'?first.coordinates[0][0][0]:first.coordinates[0][0]):map.getCenter();
 const origin=maplibregl.MercatorCoordinate.fromLngLat(anchor),scale=origin.meterInMercatorCoordinateUnits(),positions=[];
 const point=(p,z)=>{const q=maplibregl.MercatorCoordinate.fromLngLat(p);return [(q.x-origin.x)/scale,-(q.y-origin.y)/scale,z]};
 const edge=(a,b)=>positions.push(...a,...b);
 for(const f of buildings.features){
   if(f.properties.hide_3d)continue;
   const h=Math.max(.5,Number(f.properties.h??9)),base=Math.max(0,Math.min(h,Number(f.properties.min_height)||0));
   const polygons=f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates];
   for(const polygon of polygons)for(const ring of polygon)for(let i=1;i<ring.length;i++){
     edge(point(ring[i-1],h+.06),point(ring[i],h+.06));
     // Only real corners need upright edges, not intermediate survey vertices.
     const a=point(ring[i-1],0),b=point(ring[i],0),c=point(ring[i%(ring.length-1)+1],0);
     const cross=Math.abs((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]));
     const lengths=Math.hypot(b[0]-a[0],b[1]-a[1])*Math.hypot(c[0]-b[0],c[1]-b[1]);
     if(lengths>0&&cross/lengths>.08)edge(point(ring[i],base+.04),point(ring[i],h+.06));
   }
 }
 const geometry=new LineSegmentsGeometry();geometry.setPositions(positions);const material=new LineMaterial({color:0x080808,linewidth:3.6,worldUnits:false,transparent:true,depthTest:true,depthWrite:false,depthFunc:THREE.LessEqualDepth,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,alphaToCoverage:true});
 const lines=new LineSegments2(geometry,material);lines.frustumCulled=false;
 const scene=new THREE.Scene();scene.add(lines);const camera=new THREE.Camera();let renderer;
 map.addLayer({id:'thick-building-outlines',type:'custom',renderingMode:'3d',onAdd(m,gl){renderer=new THREE.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;},render(gl,args){
   // Preserve strong close-up edges, progressively reduce their screen footprint
   // at city scale instead of covering tiny roofs with fixed-width black strokes.
   const detail=Math.max(0,Math.min(1,(map.getZoom()-OUTLINE_ZOOM)/1.5));
   material.linewidth=.42+3.18*detail;
   material.opacity=detail;
   if(detail===0||map.__worldStreaming?.detailReady===false)return;
   const local=new THREE.Matrix4().makeTranslation(origin.x,origin.y,0).scale(new THREE.Vector3(scale,-scale,scale));
   camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(local);camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
   material.resolution.set(map.getCanvas().width,map.getCanvas().height);renderer.resetState();renderer.render(scene,camera);renderer.resetState();
 },onRemove(){geometry.dispose();material.dispose();renderer?.dispose()}});
}
