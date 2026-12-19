(()=>{
'use strict';
const mobile=matchMedia('(max-width: 740px)');
const workspace=document.getElementById('workspace'),content=document.getElementById('content'),nav=document.getElementById('nav');
const bar=document.createElement('div');bar.className='swipe-bar';bar.setAttribute('aria-label','Swipe navigation');
const prev=document.createElement('button'),next=document.createElement('button'),label=document.createElement('span');prev.type=next.type='button';prev.textContent='‹';next.textContent='›';prev.setAttribute('aria-label','Previous workspace');next.setAttribute('aria-label','Next workspace');label.setAttribute('aria-live','polite');bar.append(prev,label,next);content.before(bar);
const pages=()=>Array.from(nav.querySelectorAll('button[data-view]')).filter(b=>!b.closest('[hidden]'));
const current=()=>pages().findIndex(b=>b.classList.contains('active'));
function sync(){const p=pages(),i=current();label.textContent=i<0?'Workspace · swipe to navigate':`${p[i].textContent.trim()} · ${i+1} / ${p.length}`;prev.disabled=i<=0;next.disabled=i>=p.length-1;}
function move(delta){if(!mobile.matches||workspace.hidden||document.querySelector('dialog[open]'))return;const p=pages(),i=current(),j=i<0?(delta>0?0:p.length-1):i+delta;if(j<0||j>=p.length)return;p[j].click();if(!p[j].classList.contains('active'))return;content.scrollTop=0;sync();if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&content.animate)content.animate([{transform:`translateX(${delta*24}px)`,opacity:.65},{transform:'translateX(0)',opacity:1}],{duration:220,easing:'ease-out'});}
prev.onclick=()=>move(-1);next.onclick=()=>move(1);
let start=null;const excluded='input,textarea,select,button,a,summary,label,dialog,.table-wrap,.tool-tabs,[contenteditable],canvas';
content.addEventListener('touchstart',e=>{start=null;if(!mobile.matches||e.touches.length!==1||e.target.closest(excluded)||document.querySelector('dialog[open]'))return;const t=e.touches[0];start={x:t.clientX,y:t.clientY,time:performance.now()};},{passive:true});
content.addEventListener('touchcancel',()=>{start=null},{passive:true});
content.addEventListener('touchend',e=>{if(!start)return;const t=e.changedTouches[0],dx=t.clientX-start.x,dy=t.clientY-start.y,dt=performance.now()-start.time;start=null;if(Math.abs(dx)>=55&&Math.abs(dx)>Math.abs(dy)*1.5&&dt<900)move(dx<0?1:-1);},{passive:true});
new MutationObserver(sync).observe(nav,{subtree:true,attributes:true,attributeFilter:['class','hidden']});new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});sync();
})();
