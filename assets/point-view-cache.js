// Polling may return a newer timestamp with exactly the same visible house.
// Preserve its controls, pressed/focus state and open sections in that case.
export class PointViewCache{
 shouldRender(panel,id,html){
  if(panel!=='Point'){this.id=null;this.html=null;return true;}
  if(this.id===id&&this.html===html)return false;
  this.id=id;this.html=html;return true;
 }
}
