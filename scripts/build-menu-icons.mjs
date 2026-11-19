// Offline asset compilation only. This is never imported by the game server.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const groups=[
 ['main',['profile','shop','equipment','crew','garage','home','appearance','campaign','goals','specializations','energy','empire','business','bank','market','referrals','cartel','plantation','arena','chats','settings','help','headquarters','mining']],
 ['controls',['collect','ranking','online','diamonds','storage','inventory','workshop','accounting','notifications','premium','map','locate','world','layers','sound','more','menu','back','close','search','filter','sort','friends','trade']]
];
const cell=160,columns=8,rows=6,frames={},composites=[],report=[];
let index=0;
for(const [sheet,names]of groups){
 const {data,info}=await sharp(`design/icon-pack-v2-production/sources/${sheet}.png`).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 if(info.width!==1536||info.height!==1024)throw Error('Unexpected sheet dimensions');
 const bands=[125,345,566,783,979];
 for(let n=0;n<names.length;n++,index++){
  const sx=(n%6)*256,sy=bands[Math.floor(n/6)],sh=bands[Math.floor(n/6)+1]-sy;
  let x0=256,y0=sh,x1=-1,y1=-1;
  // Measure the icon's existing opaque body, not the generated sheet's faint haze.
  for(let y=0;y<sh;y++)for(let x=0;x<256;x++)if(data[((sy+y)*info.width+sx+x)*4+3]>=220){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  if(x1<0)throw Error(`No icon body: ${names[n]}`);
  x0=Math.max(0,x0-2);y0=Math.max(0,y0-2);x1=Math.min(255,x1+2);y1=Math.min(sh-1,y1+2);
  const width=x1-x0+1,height=y1-y0+1,pixels=Buffer.alloc(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const source=((sy+y0+y)*info.width+sx+x0+x)*4,target=(y*width+x)*4;
   pixels[target]=data[source];pixels[target+1]=data[source+1];pixels[target+2]=data[source+2];
   const alpha=data[source+3];pixels[target+3]=alpha<=180?0:Math.min(255,Math.round((alpha-180)*255/56));
  }
  const name=names[n],maxSize=['garage','crew','collect','more'].includes(name)?144:136;
  const scale=maxSize/Math.max(width,height),w=Math.round(width*scale),h=Math.round(height*scale);
  const buffer=await sharp(pixels,{raw:{width,height,channels:4}}).resize(w,h,{kernel:'lanczos3'}).png().toBuffer();
  const x=(index%columns)*cell,y=Math.floor(index/columns)*cell;
  composites.push({input:buffer,left:x+Math.round((cell-w)/2),top:y+Math.round((cell-h)/2)});
  frames[name]={x,y};report.push({name,source:{x:sx+x0,y:sy+y0,width,height},content:{width:w,height:h},cell:index});
 }
}
const image=sharp({create:{width:columns*cell,height:rows*cell,channels:4,background:'#00000000'}}).composite(composites);
const webp=await image.clone().webp({quality:80,alphaQuality:100,effort:6}).toBuffer();
if(webp.length>256000)throw Error(`Icon atlas exceeds 256KB budget: ${webp.length}`);
const digest=createHash('sha256').update(webp).digest('hex').slice(0,12),url=`/assets/ui-icons/menu-v2-${digest}.webp`;
await fs.writeFile('.'+url,webp);
await image.clone().png().toFile('design/icon-pack-v2-production/atlas.png');
const manifest={url,width:columns*cell,height:rows*cell,cell,bytes:webp.length,frames};
await fs.writeFile('assets/menu-icon-atlas.css',`/* Generated cached atlas; 48 optical frames, one decoded image. */\n.menu-art-glyph{background-image:url('${url}');background-size:800% 600%;background-repeat:no-repeat}\n`);
await fs.writeFile('assets/menu-icon-atlas.js','// Generated offline by scripts/build-menu-icons.mjs.\nexport const menuIconAtlas='+JSON.stringify(manifest)+';\n');
await fs.writeFile('design/icon-pack-v2-production/manifest.json',JSON.stringify({manifest,icons:report},null,2));
console.log(JSON.stringify({icons:index,bytes:webp.length,decodedBytes:columns*cell*rows*cell*4,url}));

