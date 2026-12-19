'use strict';
const Premium=(()=>{
 const features={dashboard:'Advanced dashboard',impact:'Business impact analytics',lifecycle:'NPI & PIPO tracker',scenario:'What-if simulator',fva:'Forecast value added',summary:'S&OP meeting summary',memory:'Resolution memory',calendar:'Advanced planning calendar'};
 let state={user:null,policy:Object.fromEntries(Object.keys(features).map(k=>[k,true])),request:null},online=false;
 async function api(action,args={}){let r=await fetch('/.netlify/functions/account',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({action,...args}),cache:'no-store',signal:AbortSignal.timeout(8000)});let data;try{data=await r.json()}catch{throw Error('Account service not available.')}if(!r.ok)throw Error(data.error||'Request failed.');return data}
 async function sync(){try{state=await api('status');online=true}catch{online=false;state={user:null,policy:Object.fromEntries(Object.keys(features).map(k=>[k,true])),request:null}}return state}
 const matching=()=>!!user&&!user.guest&&state.user?.email===user.email?.toLowerCase()&&state.user?.username===user.username;
 const allowed=f=>online&&(!state.policy[f]||matching()&&(state.user.role==='owner'||state.user.premiumUntil>Date.now()));
 const title=f=>features[f]||f;
 function decorate(){const badge=document.getElementById('premiumStatus');if(badge){badge.hidden=!user||user.guest;badge.textContent=matching()?(state.user.premiumUntil>Date.now()?'Premium':state.request?.status==='pending'?'Approval pending':'Standard'):'Local profile';}document.querySelectorAll('[data-premium]').forEach(b=>{let f=b.dataset.premium;b.classList.toggle('locked-feature',!allowed(f));b.setAttribute('aria-label',title(f)+(allowed(f)?'':' — locked'));b.dataset.locked=String(!allowed(f))})}
 async function refresh(){await sync();decorate()}
 async function ask(f){await refresh();if(allowed(f))return true;
  if(!confirm(title(f)+' requires premium access. Would you like to request access from the administrator?'))return false;
  if(!user||user.guest||!matching()){if(confirm('First sign in to a verified account to request premium access. Open account login?')){if(user?.guest&&GuestWorkspace.hasWork()&&!confirm('Guest work is temporary. Leave and discard it?'))return false;location.href='account.html'}return false}
  if(!online){toast('Account service unavailable. Essential tools remain available.');return false}
  try{let r=await api('request',{feature:f});toast(r.message);await refresh()}catch(e){toast(e.message)}return false
 }
 async function run(f,input){if(!await ask(f))return null;if(!confirm('Run '+title(f)+'? Only the required calculation inputs will be sent to the server. Avoid confidential data.'))return null;try{let r=await api('premium',{feature:f,input});return r.result}catch(e){await refresh();throw e}}
 function mark(b,f){b.dataset.premium=f;decorate()}
 return {api,sync,refresh,ask,run,decorate,allowed,mark,title,get state(){return state},get online(){return online}}
})();
if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.filter(r=>r.active?.scriptURL.endsWith('/sw.js')).map(r=>r.update()))).catch(()=>{});
