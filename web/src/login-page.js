import {auth} from './auth.js';

auth.isAuthenticated().then(ok=>{if(ok)location.replace('dashboard.html')});

function toggleAuth(){
 document.getElementById('loginCard').classList.toggle('hidden');
 document.getElementById('signupCard').classList.toggle('hidden');
}
document.querySelectorAll('.toggle').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();toggleAuth()}));

document.getElementById('loginForm').onsubmit=async e=>{
 e.preventDefault();
 const btn=document.getElementById('loginBtn');
 btn.disabled=true;btn.textContent='Logging in...';
 try{
  await auth.login(document.getElementById('loginEmail').value.trim(),document.getElementById('loginPassword').value);
  location.replace('dashboard.html');
 }catch(err){alert(err.message)}
 finally{btn.disabled=false;btn.textContent='Login'}
};

document.getElementById('signupForm').onsubmit=async e=>{
 e.preventDefault();
 const btn=document.getElementById('signupBtn');
 btn.disabled=true;btn.textContent='Creating...';
 try{
  const data=await auth.signup(document.getElementById('signupEmail').value.trim(),document.getElementById('signupPassword').value,document.getElementById('signupName').value);
  if(data.session){location.replace('dashboard.html');return}
  alert('Success! Check your email to confirm your account, then login.');
  toggleAuth();
 }catch(err){alert(err.message)}
 finally{btn.disabled=false;btn.textContent='Sign Up'}
};
