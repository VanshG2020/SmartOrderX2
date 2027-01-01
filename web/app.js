import {createClient} from '@supabase/supabase-js';
const db=createClient('https://rgmrgecmrzszywmstqzw.supabase.co','sb_publishable_mybVqLoBJIaEuFwIFw46ew_jEw2ndhc');
const $=selector=>document.querySelector(selector);
const el=(tag,txt,cls='')=>{const node=document.createElement(tag);node.textContent=txt;node.className=cls;return node};
function check({data,error}){if(error)throw error;return data}
let guest=false,orders=[],busy=false;
function say(text,role='bot'){
  const box=$('#chatMessages');
  box.append(el('div',text,'message '+role));box.scrollTop=box.scrollHeight;
}
async function run(fn){
 if(busy)return;
 busy=true;
 try{await fn()}catch(err){say(err.message);$('#status').textContent=err.message}
 finally{busy=false}
}
function render(){
 const grid=$('#orderGrid');grid.replaceChildren();
 $('#status').textContent=orders.length?orders.length+' orders · Select an order number to use it in chat.':'No orders yet. Load samples or create an order in chat.';
 for(const o of orders){
   const card=el('article','','order-card glass');
   const code=el('button',o.order_number);
   code.onclick=()=>{const input=$('#chatInput');input.value+=(' '+o.order_number+' ');input.focus()};
   card.append(el('span',o.status,'status-badge status-'+o.status.toLowerCase().replace(' ','-')),el('h3',o.quantity+' × '+o.part_name),el('p',[o.material,o.deadline&&'Due '+o.deadline].filter(Boolean).join(' · ')),code);
   for(const q of o.quality_notes||[])card.append(el('p','Note · '+q.note,'quality-note'));
   const events=(o.status_history||[]).slice().sort((a,b)=>a.changed_at.localeCompare(b.changed_at));
   if(events.length)card.append(el('p',events.map(e=>e.new_status).join(' → ')));
   if(o.status==='Accepted'&&Date.now()-Date.parse(o.created_at)<31*86400000){
     const cancel=el('button','Cancel order','cancel-btn');
     cancel.onclick=()=>run(()=>change(o,'Cancelled'));card.append(cancel);
   }
   grid.append(card);
 }
}

async function api(path, method='GET', body){
 const headers={'Content-Type':'application/json'};
 if(path!=='/chat'){
   const session=check(await db.auth.getSession()).session;
   if(!session)throw Error('Please sign in again.');
   headers.Authorization='Bearer '+session.access_token;
 }
 const response=await fetch('/api'+path,{method,headers,body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Please check the order fields.');
 return data;
}
async function load(){
 if(!guest)orders=await api('/orders');
 render();
}
async function seed(){
 if(guest){
  ['Spur gear','Mounting bracket','Bearing sleeve'].forEach((name,i)=>{
   const order_number='SOX-DEMO-0'+(i+1);
   if(!orders.some(o=>o.order_number===order_number))orders.push({order_number,part_name:name,quantity:[100,24,50][i],status:['Received','In Review','Accepted'][i],created_at:new Date().toISOString(),quality_notes:[],status_history:[]});
  })
 }else check(await db.rpc('load_sample_orders'));
 await load();
}
async function change(o,status){
 if(o.status==='Cancelled')throw Error('This order is closed.');
 if(status==='Cancelled'){
  if(o.status!=='Accepted')throw Error('Only accepted orders can be cancelled.');
  if(!confirm('Cancel '+o.order_number+'?'))return;
 }
 if(guest){o.status=status;o.status_history.push({new_status:status,changed_at:new Date().toISOString()})}
 else if(status==='Cancelled')await api('/orders/'+o.id+'/cancel','DELETE');
 else await api('/orders/'+o.id+'/status','PATCH',{status,previous:o.status});
 say(o.order_number+' · '+status);await load();
}
async function command(msg){

 const {intent,order_id:ref,status,note,engine,source,confirm:ask,...fields}=await api('/chat','POST',{message:msg});
 $('#engine').textContent=engine+' · '+source;
 if(ask&&intent==='create_order'&&!confirm('Create an order for '+fields.quantity+' × '+fields.part_name+'?'))return;
 if(ask&&intent==='add_quality_note'&&!confirm('Add note to '+ref+'? '+note))return;
 if(ask&&intent==='update_status'&&status!=='Cancelled'&&!confirm('Set '+ref+' to '+status+'?'))return;
 if(intent==='list_orders'){
   await load();say(orders.map(o=>o.order_number+' · '+o.part_name+' · '+o.status).join('\n')||'No orders yet.');return;
 }
 if(ref){
   const o=orders.find(x=>x.order_number===ref);
   if(!o)throw Error('Order not found in this workspace.');
   if(intent==='add_quality_note'){
     if(guest)o.quality_notes.push({note});
     else await api('/orders/'+o.id+'/quality','POST',{note});
     say('Note saved for '+ref);return load();
   }
   if(intent==='update_status')return change(o,status);
   const current=guest?o:await api('/orders/'+o.id);
   return say(ref+' · '+current.quantity+' × '+current.part_name+' · '+current.status);
 }
 if(intent==='create_order'){
   const order=guest?{...fields,order_number:'SOX-'+crypto.randomUUID().slice(0,8).toUpperCase(),status:'Received'}:await api('/orders','POST',fields);
   if(guest)orders.unshift({...order,created_at:new Date().toISOString(),quality_notes:[],status_history:[]});
   say('Created '+order.order_number+' · '+order.part_name);return load();
 }
 say('Try “Create order for 20 bolts made of steel”, “List orders”, “Set SOX-DEMO-01 to Accepted” or “Log note for SOX-DEMO-01: Checked”.');
}
$('#chatForm').onsubmit=e=>{e.preventDefault();run(async()=>{
 const input=$('#chatInput'),msg=input.value.trim();if(!msg)return;
 input.value='';say(msg,'user');
 const send=$('#chatForm button');
 send.disabled=true;send.textContent='…';input.disabled=true;
 try{await command(msg)}finally{send.disabled=false;send.textContent='Send';input.disabled=false;input.focus()}
})};
$('#chatInput').maxLength=350;
$('#seed').onclick=()=>run(seed);
$('#logout').onclick=async()=>{if(!guest)await db.auth.signOut({scope:'local'});location.replace('/')};
function enter(user){
 guest=!user;
 $('.auth-container').classList.add('hidden');$('footer').classList.add('hidden');
 $('.dashboard-layout').classList.remove('hidden');
 $('#userGreeting').textContent=guest?'Sample workspace · Changes clear on reload':user.email;
 run(guest?seed:load);
}
$('#guest').onclick=()=>enter(null);
document.querySelectorAll('.toggle').forEach(link=>link.onclick=e=>{e.preventDefault();for(const card of ['#loginCard','#signupCard'])$(card).classList.toggle('hidden')});
for(const kind of ['signup','login']){
 const form=$('#'+kind+'Form');
 form.onsubmit=async e=>{
  e.preventDefault();const btn=form.querySelector('button'),notice=form.nextElementSibling;
  btn.disabled=true;notice.textContent='Connecting…';
  try{
   const credentials={email:$('#'+kind+'Email').value.trim(),password:$('#'+kind+'Password').value};
   const data=check(kind==='signup'?await db.auth.signUp({...credentials,options:{data:{full_name:$('#signupName').value}}}):await db.auth.signInWithPassword(credentials));
   form.reset();
   if(data.session)location.replace('/');
   else notice.textContent='Check your email to confirm your account, then return here to sign in.';
  }catch(error){notice.textContent=error.message}finally{btn.disabled=false}
 };
}
db.auth.getSession().then(({data})=>{if(data.session&&!guest)enter(data.session.user)});
