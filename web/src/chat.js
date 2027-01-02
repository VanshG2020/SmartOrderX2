import {api} from './api.js';
import {dashboard} from './dashboard.js';

export const chat={
 busy:false,

 appendMessage(text,sender){
  const container=document.getElementById('chatMessages');
  const div=document.createElement('div');
  div.className='message '+sender;
  div.textContent=text;
  container.appendChild(div);
  container.scrollTop=container.scrollHeight;
 },

 sendMessage(message){return api('/chat','POST',{message})},

 async findOrder(number){
  let order=dashboard.orders.find(x=>x.order_number===number);
  if(!order){await dashboard.loadOrders();order=dashboard.orders.find(x=>x.order_number===number)}
  if(!order)throw Error('Order not found.');
  return order;
 },

 async changeStatus(order,status){
  if(order.status==='Cancelled')throw Error('This order is closed.');
  if(status==='Cancelled'){
   if(order.status!=='Accepted')throw Error('Only accepted orders can be cancelled.');
   if(!confirm('Cancel '+order.order_number+'?'))return;
   await dashboard.cancel(order.id);
  }else await api('/orders/'+order.id+'/status','PATCH',{status,previous:order.status});
  this.appendMessage(order.order_number+' · '+status,'bot');
  await dashboard.loadOrders();
 },

 // The API only interprets the message. Changes are made with the signed-in user's own token.
 async handle(message){
  const {intent,order_id:ref,status,note,engine,source,confirm:ask,...fields}=await this.sendMessage(message);
  const label=document.getElementById('engine');
  if(label&&engine)label.textContent='● '+engine+' · '+source;
  if(ask&&intent==='create_order'&&!confirm('Create an order for '+fields.quantity+' × '+fields.part_name+'?'))return;
  if(ask&&intent==='add_quality_note'&&!confirm('Add note to '+ref+'? '+note))return;
  if(ask&&intent==='update_status'&&status!=='Cancelled'&&!confirm('Set '+ref+' to '+status+'?'))return;
  if(intent==='list_orders'){
   await dashboard.loadOrders();
   this.appendMessage(dashboard.orders.map(o=>o.order_number+' · '+o.part_name+' · '+o.status).join('\n')||'No orders yet.','bot');
   return;
  }
  if(ref){
   const order=await this.findOrder(ref);
   if(intent==='add_quality_note'){
    await api('/orders/'+order.id+'/quality','POST',{note});
    this.appendMessage('Note saved for '+ref,'bot');
    return dashboard.loadOrders();
   }
   if(intent==='update_status')return this.changeStatus(order,status);
   const current=await api('/orders/'+order.id);
   return this.appendMessage(ref+' · '+current.quantity+' × '+current.part_name+' · '+current.status,'bot');
  }
  if(intent==='create_order'){
   const order=await api('/orders','POST',fields);
   this.appendMessage('Created '+order.order_number+' · '+order.part_name,'bot');
   return dashboard.loadOrders();
  }
  this.appendMessage('Try “Create order for 20 bolts made of steel”, “List orders”, “Set SOX-123 to Accepted” or “Log note for SOX-123: Checked”.','bot');
 },

 async submit(event){
  event.preventDefault();
  if(this.busy)return;
  const input=document.getElementById('chatInput'),send=event.target.querySelector('button');
  const msg=input.value.trim();
  if(!msg)return;
  this.appendMessage(msg,'user');
  input.value='';
  this.busy=true;send.disabled=true;send.textContent='…';input.disabled=true;
  try{await this.handle(msg)}
  catch(err){this.appendMessage('Error: '+(err.message||'Could not reach the server.'),'bot')}
  finally{this.busy=false;send.disabled=false;send.textContent='Send';input.disabled=false;input.focus()}
 }
};
