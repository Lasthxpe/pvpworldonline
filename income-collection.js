import {firstCollectionBonus} from './economy-rules.js';

// All collection surfaces share the existing one-time bonus and marker.
export function awardFirstCollection(g,p,amount){
 if(!(amount>0)||p.firstCollect)return 0;
 g.earn(p,firstCollectionBonus);p.firstCollect=true;return firstCollectionBonus;
}
