import {decorateInterfaceIcons} from './interface-icons.js';
// Preserve interactive elements while live HUD values change.
// This is deliberately limited to display-only HUD markup, never editable forms.
export function patchMarkup(root,html){
 const template=document.createElement('template');template.innerHTML=html;decorateInterfaceIcons(template.content);
 function key(node){return node.nodeType===1?(node.getAttribute('data-menu')||node.getAttribute('data-collect-income')||''):'';}
 function update(parent,next){
  const nodes=[...next.childNodes];
  for(let i=0;i<nodes.length;i++){
   const incoming=nodes[i],current=parent.childNodes[i];
   if(!current){parent.append(incoming.cloneNode(true));continue;}
   if(current.nodeType!==incoming.nodeType||current.nodeName!==incoming.nodeName||key(current)!==key(incoming)){current.replaceWith(incoming.cloneNode(true));continue;}
   if(current.nodeType===3){if(current.nodeValue!==incoming.nodeValue)current.nodeValue=incoming.nodeValue;continue;}
   if(current.nodeType!==1)continue;
   // Guidance decorates live HUD controls after rendering. Keep its decoration
   // on the same keyed node until the guide explicitly moves or dismisses it.
   const guided=current.classList.contains('tutorial-target');
   for(const attr of [...current.attributes])if(!incoming.hasAttribute(attr.name))current.removeAttribute(attr.name);
   for(const attr of incoming.attributes)if(current.getAttribute(attr.name)!==attr.value)current.setAttribute(attr.name,attr.value);
   if(guided)current.classList.add('tutorial-target');
   update(current,incoming);
  }
  while(parent.childNodes.length>nodes.length)parent.lastChild.remove();
 }
 update(root,template.content);
}
