import {db} from './supabase.js';
export const auth={
 async signup(email,password,fullName){
  const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:fullName}}});
  if(error)throw error;
  return data;
 },
 async login(email,password){
  const {data,error}=await db.auth.signInWithPassword({email,password});
  if(error)throw error;
  return data;
 },
 async logout(){
  await db.auth.signOut({scope:'local'});
  location.replace('index.html');
 },
 async getUser(){
  const {data}=await db.auth.getSession();
  return data.session?data.session.user:null;
 },
 async isAuthenticated(){return !!(await this.getUser())}
};
