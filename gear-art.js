import {interfaceIcon} from './assets/interface-icons.js';
// Generated empty-slot artwork, measured for consistent centering.
const emptyGearBounds={"weapon":[42,93,319,230],"helmet":[447,52,309,297],"armor":[846,44,296,308],"gloves":[1227,88,317,228],"boots":[1609,102,352,199],"backpack":[47,432,309,324],"ring":[455,474,290,257],"chain":[841,434,284,312],"watch":[1266,432,244,323],"gadget":[1683,417,183,338]};
// Visible artwork bounds, excluding transparent atlas padding.
const gearArtBounds={
  "armor": {
    "common": [
      54,
      22,
      270,
      329
    ],
    "uncommon": [
      403,
      19,
      288,
      329
    ],
    "rare": [
      769,
      16,
      288,
      334
    ],
    "epic": [
      1121,
      14,
      314,
      336
    ]
  },
  "gloves": {
    "common": [
      24,
      398,
      312,
      305
    ],
    "uncommon": [
      382,
      398,
      310,
      310
    ],
    "rare": [
      743,
      396,
      321,
      311
    ],
    "epic": [
      1104,
      395,
      328,
      315
    ]
  },
  "helmet": {
    "common": [
      32,
      745,
      307,
      326
    ],
    "uncommon": [
      392,
      739,
      313,
      333
    ],
    "rare": [
      744,
      737,
      325,
      335
    ],
    "epic": [
      1107,
      733,
      325,
      340
    ]
  },
  "boots": {
    "common": [
      19,
      40,
      335,
      285
    ],
    "uncommon": [
      379,
      32,
      335,
      293
    ],
    "rare": [
      739,
      31,
      337,
      295
    ],
    "epic": [
      1100,
      28,
      337,
      298
    ]
  },
  "backpack": {
    "common": [
      32,
      372,
      309,
      333
    ],
    "uncommon": [
      398,
      372,
      307,
      333
    ],
    "rare": [
      761,
      368,
      305,
      339
    ],
    "epic": [
      1122,
      368,
      309,
      340
    ]
  },
  "gadget": {
    "common": [
      87,
      737,
      195,
      329
    ],
    "uncommon": [
      446,
      736,
      203,
      330
    ],
    "rare": [
      806,
      736,
      208,
      330
    ],
    "epic": [
      1162,
      735,
      212,
      333
    ]
  },
  "ring": {
    "common": [
      47,
      42,
      278,
      267
    ],
    "uncommon": [
      408,
      44,
      288,
      268
    ],
    "rare": [
      765,
      37,
      291,
      273
    ],
    "epic": [
      1127,
      35,
      291,
      278
    ]
  },
  "watch": {
    "common": [
      56,
      345,
      260,
      379
    ],
    "uncommon": [
      417,
      344,
      261,
      381
    ],
    "rare": [
      776,
      346,
      270,
      381
    ],
    "epic": [
      1134,
      343,
      280,
      382
    ]
  },
  "chain": {
    "common": [
      83,
      743,
      201,
      321
    ],
    "uncommon": [
      442,
      743,
      201,
      318
    ],
    "rare": [
      795,
      743,
      212,
      320
    ],
    "epic": [
      1158,
      743,
      215,
      318
    ]
  },
  "weapon": {
    "common": [
      63,
      60,
      514,
      521
    ],
    "uncommon": [
      684,
      58,
      519,
      525
    ],
    "rare": [
      56,
      683,
      524,
      529
    ],
    "epic": [
      675,
      681,
      535,
      528
    ]
  }
};

// Standalone PNGs avoid nested SVG image decoding/compositing races on first display.
export function gearIllustration(id,rarity){
 const category=Object.hasOwn(emptyGearBounds,id)?id:'gadget';
 const quality=['common','uncommon','rare','epic'].includes(rarity)?rarity:'empty';
 return `<img class="g-art g-raster-art${category==='weapon'?' g-weapon-art':''}${quality==='empty'?' g-empty-art':''}" src="${category==='weapon'&&quality!=='empty'?'/assets/gear/weapons-v5/'+quality+'.png':'/assets/gear/icons-v4/'+category+'-'+quality+'.png'}" width="256" height="256" alt="" ${quality==='empty'?`data-empty-gear="${category}"`:`data-gear-category="${category}" data-gear-rarity="${quality}"`}>`;
}

const icons={plus:'M12 5v14M5 12h14',close:'m6 6 12 12M18 6 6 18',arrow:'M5 12h14m-5-5 5 5-5 5',back:'M19 12H5m5-5-5 5 5 5',chevron:'m9 5 7 7-7 7',lock:'M5 10h14v11H5V10Zm3 0V7a4 4 0 0 1 8 0v3m-4 4v3',unlock:'M5 10h14v11H5V10Zm3 0V7a4 4 0 0 1 7-2m-3 9v3',more:'M5 12h.1M12 12h.1M19 12h.1',check:'m5 12 4 4L19 6',up:'m6 12 6-6 6 6m-6-6v13',bag:'M7 7V6a5 5 0 0 1 10 0v1M5 7h14l1 14H4L5 7Z',spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z',sort:'M4 5h16M4 12h10M4 19h5m9-10v11m-3-3 3 3 3-3',info:'M12 11v6m0-10v.1',shop:'M3 9h18l-2-6H5L3 9Zm2 3v9h14v-9M9 21v-7h6v7',trade:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',combat:'m4 3 16 17m-4-1 4-4M20 3 4 20m0-5 5 5M4 3v5m16-5v5',target:'M12 1v3m0 16v3M1 12h3m16 0h3'};
export function gearIcon(name){const artKey=({close:'close',back:'back',more:'more',bag:'inventory',sort:'sort',shop:'market',trade:'trade',combat:'arena',target:'goals'})[name];if(artKey)return interfaceIcon(artKey).replace('class="interface-icon ', 'class="g-icon interface-icon ');return `<svg class="g-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='more'?3:1.6}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${['info','target'].includes(name)?'<circle cx="12" cy="12" r="8"/>':''}<path d="${icons[name]||icons.spark}"/></svg>`;}

