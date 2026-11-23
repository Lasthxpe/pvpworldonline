import {Engine} from '../../engine.js';
import {Runtime} from '../runtime.js';
import {WorldStream} from '../world-stream.js';
import {RoadRouter,distance} from '../../navigation.js';
import {ByteLRU,longitudeMetres} from '../../assets/world-stream.js';
export function movementWorld(store,state){
 const origin=[37.635035,55.761989],sx=longitudeMetres(origin[1]);
 const ll=(x,y=0)=>[origin[0]+x/sx,origin[1]+y/111320];
 const router=new RoadRouter({nodes:[[0,0],[100,0],[100,100],[0,100]],edges:[[0,1,true,true],[1,2,true,true],[2,3,true,true]],projection:{origin,scaleX:sx,scaleY:111320}});
 const game=new Engine([],router,state),p=state?game.state.players.synthetic:game.join('synthetic','Synthetic');
 if(!state){p.pos=ll(25);p.vehicle='primus';p.garage.push('primus');p.homePoint=null;p.firstVehicle={status:'completed'};}
 const world=Object.create(WorldStream.prototype);Object.assign(world,{game,routes:new ByteLRU(4*1024*1024,128),pendingRoutes:new Map(),ensure:async()=>{},isUS:()=>true,shouldRoute:()=>true,calls:[]});
 world.call=async(type,{from,to,mode})=>{world.calls.push({from:[...from],to:[...to],mode});const r=router.route(from,to,mode);if(!r||distance(r.points[0],from)>150||distance(r.points.at(-1),to)>150)throw Error('No connected road');return r;};
 game.world=world;game.online=new Set([p.id]);game.activePlayers=game.online;
 const runtime=new Runtime(game,store||{revision:0,async commit(){this.revision++;},async receipt(){return null;}});
 return {game,p,world,runtime,ll,router};
}
