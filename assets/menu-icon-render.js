import {menuIconAtlas} from './menu-icon-atlas.js';
const aliases={gear:'equipment',person:'profile',car:'garage',sport:'garage',suv:'garage',taxi:'garage',house:'home',city:'empire',briefcase:'business',gift:'referrals',flag:'cartel',shield:'cartel',combat:'arena',chat:'chats',info:'help',target:'goals',spark:'specializations',mine:'mining',money:'collect',trophy:'ranking',diamond:'diamonds',bag:'storage',receipt:'accounting',bell:'notifications',crown:'premium',mail:'chats'};
export const menuIconName=name=>Object.hasOwn(menuIconAtlas.frames,name)?name:aliases[name];
export const hasMenuIcon=name=>!!menuIconName(name);
export function menuIconArt(name,extra=''){
 const key=menuIconName(name),frame=menuIconAtlas.frames[key];if(!frame)throw Error('Unknown menu icon: '+name);
 const x=frame.x/menuIconAtlas.cell/(menuIconAtlas.width/menuIconAtlas.cell-1)*100,y=frame.y/menuIconAtlas.cell/(menuIconAtlas.height/menuIconAtlas.cell-1)*100;
 return `<span class="menu-art-glyph ${extra}" data-menu-icon="${key}" style="background-position:${x.toFixed(7)}% ${y.toFixed(7)}%" aria-hidden="true"></span>`;
}
