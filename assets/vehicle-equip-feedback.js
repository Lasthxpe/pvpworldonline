let pending=false;
// Acknowledge the tap immediately; the equipped state changes only after a saved reply.
export async function equipVehicleFeedback(id,send,root=document){
 if(pending)return false;pending=true;
 const buttons=[...root.querySelectorAll('[data-action="vehicle"]')].map(button=>({button,disabled:button.disabled,text:button.textContent}));
 for(const {button}of buttons){button.disabled=true;if(button.dataset.id===id){button.textContent='Выбираем…';button.setAttribute('aria-busy','true');}}
 try{return await send();}finally{pending=false;for(const {button,disabled,text}of buttons)if(button.isConnected){button.disabled=disabled;button.textContent=text;button.removeAttribute('aria-busy');}}
}
