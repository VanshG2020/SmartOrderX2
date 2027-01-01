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
async function load(){
 if(!guest)orders=check(await db.from('orders').select('*,quality_notes(note),status_history(new_status,changed_at)').order('created_at',{ascending:false}));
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
 else check(await db.from('orders').update({status}).eq('id',o.id).eq('status',o.status).select().single());
 say(o.order_number+' · '+status);await load();
}
async function command(msg){
 const ref=msg.match(/\bSOX-[a-z0-9-]+/i)?.[0].toUpperCase();
 if(/^(list|show)( my| all)? orders[.!]?$/i.test(msg)){await load();say(orders.map(o=>o.order_number+' · '+o.part_name+' · '+o.status).join('\n')||'No orders yet.');return}
 if(ref){
  const o=orders.find(x=>x.order_number===ref);
  if(!o)throw Error('Order not found in this workspace.');
  if(/\bnote\b/i.test(msg)){
   const note=msg.slice(msg.indexOf(':')+1).trim();
   if(!msg.includes(':')||!note)throw Error('Try “Log note for '+ref+': Quality passed”.');
   if(guest)o.quality_notes.push({note});else check(await db.from('quality_notes').insert({order_id:o.id,note}));
   say('Note saved for '+ref);return load();
  }
  if(/^cancel\b/i.test(msg))return change(o,'Cancelled');
  if(/^(set|update|mark|change|move)\b/i.test(msg)){
   const status=['In Review','Accepted','Received','Cancelled'].find(s=>msg.toLowerCase().endsWith(s.toLowerCase()));
   if(!status)throw Error('Choose Received, In Review, Accepted or Cancelled.');
   return change(o,status);
  }
  return say(ref+' · '+o.quantity+' × '+o.part_name+' · '+o.status);
 }
 const m=msg.match(/^(?:please )?(?:(?:create|add|place|make|new)(?: an?| the)?(?: new)? )?order(?: for| of)? (\d{1,7}) (.+)$/i);
 if(m&&+m[1]>0){
   const parts=m[2].match(/^(.*?)(?: made of (.*?))?(?: (?:by|due) (\d{4}-\d\d-\d\d))?$/i);
   const order={order_number:'SOX-'+crypto.randomUUID().slice(0,8).toUpperCase(),quantity:+m[1],part_name:parts[1],material:parts[2]||null,deadline:parts[3]||null,status:'Received'};
   if(guest)orders.unshift({...order,created_at:new Date().toISOString(),quality_notes:[],status_history:[]});
   else check(await db.from('orders').insert(order));
   say('Created '+order.order_number+' · '+order.part_name);return load();
 }
 say('Try “Create order for 20 bolts made of steel”, “List orders”, “Set SOX-DEMO-01 to Accepted” or “Log note for SOX-DEMO-01: Checked”.');
}
$('#chatForm').onsubmit=e=>{e.preventDefault();run(async()=>{
 const input=$('#chatInput'),msg=input.value.trim();if(!msg)return;
 input.value='';say(msg,'user');await command(msg);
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
