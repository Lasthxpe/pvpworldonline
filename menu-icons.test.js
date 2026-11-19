import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {menuIconAtlas as atlas} from './assets/menu-icon-atlas.js';
import {menuIconArt} from './assets/menu-icon-render.js';
import {interfaceIcon} from './assets/interface-icons.js';
import {navigationMenu} from './assets/ui-navigation.js';
test('approved pack has 48 unique square frames and one bounded, content-addressed WebP',async()=>{
 const bytes=fs.readFileSync('.'+atlas.url),info=await sharp(bytes).metadata();
 assert.equal(bytes.length,atlas.bytes);assert.ok(bytes.length<=256000);assert.equal(info.width,atlas.width);assert.equal(info.height,atlas.height);assert.ok(info.hasAlpha);
 assert.ok(atlas.url.includes(createHash('sha256').update(bytes).digest('hex').slice(0,12)));
 const cells=Object.values(atlas.frames).map(({x,y})=>{assert.equal(x%atlas.cell,0);assert.equal(y%atlas.cell,0);assert.ok(x>=0&&x+atlas.cell<=atlas.width&&y>=0&&y+atlas.cell<=atlas.height);return x+','+y;});assert.equal(cells.length,48);assert.equal(new Set(cells).size,48);
 for(const key of Object.keys(atlas.frames)){assert.match(interfaceIcon(key),/role="img" aria-label="[^"]+"/);assert.match(menuIconArt(key),new RegExp('data-menu-icon="'+key+'"'));assert.doesNotMatch(menuIconArt(key),/<img|<svg|<image/);}
});
test('general navigation uses approved art while preserving labels and menu destinations',()=>{
 const html=navigationMenu({me:{},players:[]});assert.match(html,/data-menu="Business"[^]*?data-menu-icon="business"/);assert.match(html,/data-menu="Shop"[^]*?data-menu-icon="shop"/);assert.match(html,/data-menu="Campaign"[^]*?data-menu-icon="campaign"/);const buttons=[...html.matchAll(/<button\b[^]*?<\/button>/g)].map(m=>m[0]).join('');assert.doesNotMatch(buttons,/<svg|<img/);
});
