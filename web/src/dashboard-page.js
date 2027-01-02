import {auth} from './auth.js';
import {chat} from './chat.js';
import {dashboard} from './dashboard.js';

const user=await auth.getUser();
if(!user)location.replace('index.html');
else{
 const meta=user.user_metadata||{};
 document.getElementById('userGreeting').textContent='Welcome back, '+(meta.full_name||user.email);
 document.getElementById('logout').onclick=()=>auth.logout();
 document.getElementById('chatForm').onsubmit=e=>chat.submit(e);
 document.getElementById('chatInput').maxLength=350;

 const dateInput=document.getElementById('refDate');
 dateInput.value=dashboard.selectedRefDate;
 dateInput.onchange=e=>{dashboard.selectedRefDate=e.target.value;dashboard.renderOrders(dashboard.orders)};

 dashboard.loadOrders();
 // Auto-refresh every 10 seconds, as in the original
 setInterval(()=>{if(!document.hidden)dashboard.loadOrders()},10000);
}
