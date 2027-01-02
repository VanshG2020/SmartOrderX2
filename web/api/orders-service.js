/** Express order service. Access is limited by authenticated Supabase row-level security. */
const express = require('express');
const {randomUUID} = require('node:crypto');
const app = express();
const BASE = 'https://rgmrgecmrzszywmstqzw.supabase.co';
const PUBLIC_KEY = 'sb_publishable_mybVqLoBJIaEuFwIFw46ew_jEw2ndhc';
const statuses = new Set(['Received','In Review','Accepted','Cancelled']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code,detail)=>Object.assign(new Error(detail),{code});
const bounded=(value,max=350)=>typeof value==='string' && value.trim().length>0 && value.length<=max;
app.disable('x-powered-by');
app.use(express.json({limit:'16kb'}));
app.use((req,res,next)=>{res.set('Cache-Control','private, no-store');next()});

async function callDB(req, method, resource, query={}, body){
  const headers={apikey:PUBLIC_KEY, Authorization:req.userToken, Prefer:'return=representation','Content-Type':'application/json'};
  const path='/rest/v1/'+resource+(Object.keys(query).length?'?'+new URLSearchParams(query):'');
  let r;
  try{r=await fetch(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)})}
  catch{throw fail(503,'Supabase is unavailable. Try again later.')}
  if(!r.ok){if([401,403].includes(r.status))throw fail(403,'Check your login and order access.');throw fail(409,'The change was rejected. Check the fields and order status.')}
  return r.json();
}
async function authenticate(req){
  const token=req.get('authorization');
  if(typeof token!=='string'||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw fail(401,'Sign in first.');
  let r;
  try{r=await fetch(BASE+'/auth/v1/user',{headers:{apikey:PUBLIC_KEY,Authorization:token},signal:AbortSignal.timeout(10000)})}
  catch{throw fail(503,'Supabase is unavailable. Try again later.')}
  if(!r.ok||!(await r.json()).id)throw fail(401,'Please sign in again.');
  req.userToken=token;
}
function validDate(d){
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
  const v=new Date(d+'T00:00:00.000Z');
  return !Number.isNaN(v.valueOf())&&v.toISOString().slice(0,10)===d;
}
function id(value){if(!uuid.test(value))throw fail(422,'Invalid order ID.');return value}
async function patch(req,orderId,previous,status){
 const rows=await callDB(req,'PATCH','orders',{id:'eq.'+id(orderId),status:'eq.'+previous},{status});
 if(!rows.length)throw fail(409,'Order missing or changed. Refresh and retry.');
 return rows[0];
}
app.all(/.*/,async(req,res)=>{
  // Original paths are normally preserved by Vercel. Explicit rewrite parameters
  // also support runtimes which expose the destination path instead.
  let route=req.path;
  if(route==='/api/orders-service'||route==='/api/orders-service/') {
    if(req.query.target==='health')route='/api/orders-health';
    else if(req.query.target==='orders')route='/api/orders';
    else if(req.query.target==='order'&&typeof req.query.suffix==='string')route='/api/orders/'+req.query.suffix;
  }
  if(route==='/api/orders-health'&&req.method==='GET')return res.json({status:'ok',service:'Express order API'});
  if(!/^\/api\/orders(?:\/|$)/.test(route))throw fail(404,'Route not found.');
  const segments=route.replace(/^\/api\/orders\/?/,'').split('/').filter(Boolean);
  const op=segments[1];
  await authenticate(req);
  if(!segments.length&&req.method==='GET')return res.json(await callDB(req,'GET','orders',{order:'created_at.desc',select:'*,quality_notes(note),status_history(new_status,changed_at)'}));
  if(!segments.length&&req.method==='POST'){
    const {part_name,material=null,quantity,deadline=null}=req.body||{};
    if(!bounded(part_name)||!Number.isInteger(quantity)||quantity<1||quantity>9999999||material!==null&&!bounded(material)||deadline!==null&&!validDate(deadline))throw fail(422,'Please check the order fields.');
    const rows=await callDB(req,'POST','orders',{}, {part_name:part_name.trim(),material,quantity,deadline,order_number:'SOX-'+randomUUID().slice(0,8).toUpperCase()});
    return res.status(201).json(rows[0]);
  }
  if(segments.length===1&&req.method==='GET'){
    const rows=await callDB(req,'GET','orders',{id:'eq.'+id(segments[0])});
    if(!rows.length)throw fail(404,'Order not found.');
    return res.json(rows[0]);
  }
  if(segments.length===2&&op==='status'&&req.method==='PATCH'){
    const {previous,status}=req.body||{};
    if(!statuses.has(previous)||!statuses.has(status))throw fail(422,'Choose a valid status.');
    return res.json(await patch(req,segments[0],previous,status));
  }
  if(segments.length===2&&op==='cancel'&&req.method==='DELETE')return res.json(await patch(req,segments[0],'Accepted','Cancelled'));
  if(segments.length===2&&op==='quality'&&req.method==='POST'){
    const note=req.body?.note;
    if(!bounded(note))throw fail(422,'Provide a quality note.');
    const rows=await callDB(req,'POST','quality_notes',{}, {order_id:id(segments[0]),note:note.trim()});
    return res.status(201).json(rows[0]);
  }
  throw fail(404,'Route not found.');
});
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 const malformed=err.type==='entity.parse.failed'||err.type==='entity.too.large';
 res.status(malformed?400:Number.isInteger(err.code)?err.code:500).json({detail:malformed?'Invalid request body.':Number.isInteger(err.code)?err.message:'The server could not complete the request.'});
});
module.exports=app;
