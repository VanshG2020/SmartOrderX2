import {db} from './supabase.js';
// Same-origin FastAPI call. Every route except /chat carries the signed-in user's token.
export async function api(path,method='GET',body){
 const headers={'Content-Type':'application/json'};
 if(path!=='/chat'){
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(!data.session)throw Error('Please sign in again.');
  headers.Authorization='Bearer '+data.session.access_token;
 }
 const response=await fetch('/api'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 let data=null;
 try{data=await response.json()}catch{}
 if(!response.ok)throw Error(typeof data?.detail==='string'?data.detail:'Please check the order fields.');
 return data;
}
