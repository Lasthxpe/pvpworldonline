import sharp from 'sharp';import fs from 'node:fs/promises';
const dir=new URL('../assets/pwa/',import.meta.url),source=new URL('../assets/store/v2/premium.webp',import.meta.url);
await fs.mkdir(dir,{recursive:true});
// Trim empty source padding, then preserve the full crown on a dark square.
const {data,info}=await sharp(await fs.readFile(source)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
let left=info.width,top=info.height,right=0,bottom=0;
for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++)if(data[(y*info.width+x)*4+3]>8){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
const crop={left,top,width:right-left+1,height:bottom-top+1};
for(const size of [32,180,192,512]){
 const margin=Math.max(1,Math.round(size*.059)),inner=size-2*margin;
 const art=await sharp(await fs.readFile(source)).extract(crop).resize(inner,inner,{fit:'contain',background:'#00000000'}).png().toBuffer();
 const png=await sharp({create:{width:size,height:size,channels:4,background:'#102019'}}).composite([{input:art,gravity:'centre'}]).removeAlpha().png().toBuffer();
 await fs.writeFile(new URL('crown-v6-'+size+'.png',dir),png);
}
console.log('Full-size dark-background Premium crown icons exported.');
