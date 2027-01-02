import {api} from './api.js';
import {canCancel} from './rules.js';

// Build elements with textContent so order text is never parsed as HTML.
function h(tag,className,text){
 const node=document.createElement(tag);
 if(className)node.className=className;
 if(text!==undefined)node.textContent=text;
 return node;
}

export const dashboard={
 orders:[],
 selectedRefDate:new Date().toISOString().split('T')[0],

 async loadOrders(){
  try{this.orders=await api('/orders')}catch(err){console.error(err);return}
  this.renderOrders(this.orders);
 },

 renderOrders(orders){
  const container=document.getElementById('orderGrid');
  container.replaceChildren();
  if(!orders.length)container.append(h('p','text-dim','No orders found. Create one via chat!'));
  for(const order of orders){
   const card=h('div','order-card glass');
   const top=h('div');
   top.style.cssText='display:flex; justify-content:space-between; align-items:start';
   const title=h('h3','',order.order_number+' - '+order.part_name);
   title.style.color='var(--primary)';
   const badge=h('span','status-badge status-'+String(order.status).toLowerCase().replace(' ','-'),order.status);
   top.append(title,badge);

   const meta=h('div','order-meta');
   for(const [label,value] of [['Material:',order.material],['Quantity:',order.quantity],['Deadline:',order.deadline]]){
    const p=h('p');
    p.append(h('strong','',label),' '+(value||'N/A'));
    meta.append(p);
   }
   card.append(top,meta);

   const notes=(order.quality_notes||[]).slice().sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
   if(notes.length){
    const note=h('div','quality-note');
    note.append(h('strong','','Latest Note:'),' '+notes[notes.length-1].note);
    card.append(note);
   }

   const actions=h('div');
   actions.style.cssText='margin-top: 1rem; display: flex; justify-content: flex-end';
   const cancel=h('button','cancel-btn',order.status==='Cancelled'?'Cancelled':'Cancel Order');
   cancel.type='button';
   if(canCancel(order,this.selectedRefDate))cancel.onclick=()=>this.cancelOrder(order);
   else{cancel.disabled=true;cancel.style.cssText='opacity: 0.3; cursor: not-allowed'}
   actions.append(cancel);
   card.append(actions);
   container.append(card);
  }
 },

 // The API checks the same rule again, using the reference date.
 async cancel(orderId){
  const ref=this.selectedRefDate?'?ref_date='+encodeURIComponent(this.selectedRefDate):'';
  return api('/orders/'+orderId+'/cancel'+ref,'DELETE');
 },

 async cancelOrder(order){
  if(!confirm('Are you sure you want to cancel this order?'))return;
  try{
   await this.cancel(order.id);
   await this.loadOrders();
  }catch(err){alert(err.message||'Failed to cancel order')}
 }
};
