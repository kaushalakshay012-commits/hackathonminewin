'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=(a,s='',blank=false)=> (blank?'<option value="">Select…</option>':'')+a.map(v=>'<option value="'+esc(v)+'" '+(v===s?'selected':'')+'>'+esc(v)+'</option>').join('');
const date=v=>v?String(v).slice(0,10):'—';
const admin=()=>['Owner','Admin'].includes(project?.role);
const worker=t=>admin()||(project?.role==='Support'&&t.assignee===user?.id);
const editable=t=>worker(t)||(t.creator===user?.id&&['Open','Reopened'].includes(t.status));
let user,project,projects=[],tickets=[],view='day',edit=null,selected=null,epoch=0,loading=false,page=1,filter='',statusFilter='',areaFilter='',dayFilter='',sort='created',direction=-1,timer;
const message=s=>{$('authMessage').textContent=s};
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,6500)}
const fail=e=>toast(e?.message||'Request failed. Try again.');
async function rpc(name,args={}){if(!user)throw Error('Open your local profile first.');return user.guest?GuestWorkspace.call(user.id,name,args):LocalProfiles.call(user.id,name,args)}
function bind(id,event,fn){$(id).addEventListener(event,e=>{Promise.resolve().then(()=>fn(e)).catch(fail)})}
async function busy(fn){if(loading)return;loading=true;document.body.setAttribute('aria-busy','true');try{return await fn()}finally{loading=false;document.body.removeAttribute('aria-busy')}}
function clearWorkspace(){resetPlannerState();dayFilter='';project=null;tickets=[];selected=null;edit=null;for(const id of ['ticketDialog','detailDialog'])if($(id).open)$(id).close();$('formBody').replaceChildren();$('detailBody').replaceChildren();$('workspace').hidden=true;$('content').innerHTML='';$('projectName').textContent='';$('projectApp').textContent='';$('crumbProject').textContent='';}
function showLogin(){if(user?.guest)GuestWorkspace.end(user.id);clearWorkspace();projects=[];user=null;document.body.removeAttribute('data-session');$('guestBanner').hidden=true;epoch++;$('entry').hidden=false;$('entry').dataset.mode='landing';$('landingIntro').hidden=false;$('loginPanel').hidden=false;$('projectPanel').hidden=true;$('premiumStatus').hidden=true;$('account').hidden=true;$('account').textContent='';$('projectSwitch').hidden=true;$('signOut').hidden=true;$('projectList').innerHTML='';}
function showProjects(){clearWorkspace();$('entry').hidden=false;$('entry').dataset.mode='projects';$('landingIntro').hidden=true;$('loginPanel').hidden=true;$('projectPanel').hidden=false;$('account').hidden=false;displayProfile();$('projectSwitch').hidden=false;$('signOut').hidden=false;renderProjects();}
async function refreshProjects(){let e=epoch;const rows=await rpc('list_projects');if(e!==epoch||!user)return;projects=rows;renderProjects()}
function renderProjects(){let q=$('projectSearch').value.toLowerCase();let a=projects.filter(p=>p.name.toLowerCase().includes(q));$('projectList').innerHTML=a.length?a.map(p=>'<button class="project-item" data-project="'+esc(p.id)+'"><b>'+esc(p.name)+'</b><small>'+esc(p.app)+' · '+esc(user?.guest?'Guest':p.role)+'</small></button>').join(''):'<p class="muted">'+(user?.guest?'No matching projects. Create one.':'No matching projects. Create one or request access.')+'</p>';}
let entryMode='create',profileReady=false;
function selectMode(mode){
 entryMode=mode;
 const create=mode==='create';
 $('openMode').setAttribute('aria-pressed',String(!create));
 $('createMode').setAttribute('aria-pressed',String(create));
 $('primaryLabel').textContent=create?'Create profile':'Open profile';
 $('loginDescription').textContent=create?'Choose a username for this browser.':'Enter the details you used in this browser.';
 $('username').autocomplete=create?'off':'username';
 message('');
}
$('openMode').onclick=()=>selectMode('open');
$('createMode').onclick=()=>selectMode('create');
$('loginForm').oninput=()=>message('');
async function boot(){
 try{
  const used=await LocalProfiles.exists();
  selectMode(used?'open':'create');
  profileReady=true;for(const id of ['continueProfile','openMode','createMode'])$(id).disabled=false;
  const cloud=await Premium.sync();if(cloud.user&&cloud.user.role==='user'&&!user&&!loading){let c=cloud.user;try{let p;try{p=await LocalProfiles.enter('open',c.username,c.company,c.email)}catch{p=await LocalProfiles.enter('create',c.username,c.company,c.email)}if(!user&&!loading){user=p;epoch++;showProjects();await refreshProjects();let last=localStorage.getItem('mdpy-last-project:'+p.id);if(last&&projects.some(x=>x.id===last))await openProject(last)}}catch{message('Verified account signed in. Open your matching local profile, or use a different local username.')}}
  for(const id of ['continueProfile','openMode','createMode'])$(id).disabled=false;
 }catch(e){message(e.message)}
}
function displayProfile(){
 const guest=!!user.guest;document.body.dataset.session=guest?'guest':'profile';$('account').textContent=guest?'Guest':'@'+user.username;$('signOut').textContent=guest?'Close guest':'Close profile';$('projectStorageNote').textContent=guest?'Guest projects are temporary and separate from saved profiles.':'Projects and memberships stay in this browser.';$('guestBanner').hidden=!guest;
 document.querySelectorAll('[data-profile-only]').forEach(el=>el.hidden=guest);
 if(guest){$('profileSummary').textContent='';$('editCompany').value='';$('editEmail').value='';return}
 $('account').textContent='@'+user.username;
 $('profileSummary').textContent='@'+user.username+' · '+user.company;
 $('editCompany').value=user.company;
 $('editEmail').value=user.email;
}
$('guestMode').onclick=async()=>{
 if(loading)return;
 $('guestMode').disabled=true;
 try{await busy(async()=>{
  const g=GuestWorkspace.start();epoch++;user=g.user;
  $('loginForm').reset();message('');showProjects();await refreshProjects();await openProject(g.projectId);window.scrollTo(0,0);
 })}catch(err){showLogin();message(err.message||'Could not open a guest workspace.')}
 finally{$('guestMode').disabled=false}
};
// Browsers show their own warning if a changed guest session would be lost.
window.addEventListener('beforeunload',e=>{if(user?.guest&&GuestWorkspace.hasWork()){e.preventDefault();e.returnValue=''}});
$('loginForm').onsubmit=async e=>{
 e.preventDefault();
 if(!profileReady||loading)return;
 const saved=entryMode;
 const values=[$('username').value,$('company').value,$('email').value];
 for(const id of ['continueProfile','openMode','createMode'])$(id).disabled=true;
 try{
  await busy(async()=>{
   const p=await LocalProfiles.enter(saved,...values);
   const current=++epoch;user=p;
   $('loginForm').reset();message('');showProjects();await refreshProjects();
   let last;try{last=localStorage.getItem('mdpy-last-project:'+p.id)}catch{}
   if(current===epoch&&user&&last&&projects.some(x=>x.id===last)&&!project)await openProject(last);
   window.scrollTo(0,0);
  });
 }catch(err){
  if(user){fail(err);return}
  message(err.message||'Could not open this profile.');
  if(/username/i.test(err.message))$('username').focus();
 }finally{for(const id of ['continueProfile','openMode','createMode'])$(id).disabled=false}
};
$('profileForm').onsubmit=async e=>{
 e.preventDefault();
 if(!user||user.guest||loading)return;
 try{await busy(async()=>{
   user=await LocalProfiles.change(user.id,$('editCompany').value,$('editEmail').value);
   displayProfile();$('profileEdit').open=false;toast('Profile updated in this browser.');
 })}catch(e){fail(e)}
};
$('signOut').onclick=async()=>{
 if(loading)return;
 const guest=!!user?.guest;if(guest&&GuestWorkspace.hasWork()&&!confirm('Close this guest session? Temporary work will be lost. Export important tickets first.'))return;
 if(!guest&&Premium.state.user){try{await Premium.api('logout');await Premium.sync()}catch(e){toast('Could not close verified session. Try again.');return}}const previousMode=entryMode;showLogin();selectMode(guest?previousMode:'open');
 for(const form of ['profileForm','loginForm','createForm','joinForm','ticketForm'])$(form).reset();
 $('projectSearch').value='';$('profileSummary').textContent='';$('profileEdit').open=false;
 $('formBody').replaceChildren();$('detailBody').replaceChildren();
 $('toast').hidden=true;
 document.querySelectorAll('#projectPanel details').forEach(x=>x.open=false);
 window.scrollTo(0,0);
};
bind('projectSwitch','click',()=>busy(async()=>{if(user){epoch++;showProjects();await refreshProjects()}}));
bind('refreshProjects','click',()=>busy(refreshProjects));
bind('projectSearch','input',renderProjects);
$('planApp').innerHTML=opts(C.app,'',true);
bind('createForm','submit',async e=>{e.preventDefault();await busy(async()=>{let id=await rpc('create_project',{p_name:$('newProject').value.trim(),p_app:$('planApp').value});$('createForm').reset();await refreshProjects();await openProject(id)})});
bind('joinForm','submit',async e=>{e.preventDefault();await busy(async()=>{await rpc('request_access',{p_code:$('joinCode').value.trim(),p_role:$('requestRole').value});$('joinForm').reset();toast('Request saved. Have the project owner open their profile here to approve it.')})});
bind('projectList','click',e=>{let b=e.target.closest('[data-project]');if(b)return busy(()=>openProject(b.dataset.project))});
async function openProject(id){
 const e=++epoch,snapshot=await rpc('snapshot',{p_id:id});
 if(e!==epoch||!user)return;
 resetPlannerState();project=snapshot.project;tickets=snapshot.tickets;page=1;filter=statusFilter=areaFilter=dayFilter='';sort='created';direction=-1;
 if(!user.guest)try{localStorage.setItem('mdpy-last-project:'+user.id,id)}catch{}
 $('entry').hidden=true;$('workspace').hidden=false;updateHeader();go('day');await reloadCycle();
 if(snapshot.total>tickets.length)toast('Displaying the first 10,000 authorized tickets.');
}
function updateHeader(){$('projectName').textContent=project.name;$('projectApp').textContent=project.app;$('role').textContent=user?.guest?'Guest':project.role;$('roleLabel').textContent=user?.guest?'Workspace mode':'Your approved role';$('crumbProject').textContent=project.name;document.querySelectorAll('[data-admin]').forEach(b=>b.hidden=!admin())}
async function refresh(){
 if(!project)return;const id=project.id,e=epoch;
 try{const snap=await rpc('snapshot',{p_id:id});if(e!==epoch||project?.id!==id)return;project=snap.project;tickets=snap.tickets;updateHeader();go(view);if(view==='day')await reloadCycle();if(snap.total>tickets.length)toast('Displaying the first 10,000 authorized tickets.')}
 catch(err){if(e===epoch&&user&&/permission denied/i.test(err.message)){epoch++;showProjects();await refreshProjects()}throw err}
}
const head=(title,desc,actions='')=>'<div class="pagehead"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><div class="actions">'+actions+'</div></div>';
const btn=(label,action,kind='secondary',key='')=>'<button '+(key==='dashboard'?'data-premium="dashboard" ':'')+'type="button" class="'+kind+'" data-action="'+action+'" data-key="'+esc(key)+'">'+esc(label)+'</button>';
const stat=(name,n)=>'<div class="stat"><small>'+esc(name)+'</small><strong>'+esc(n)+'</strong></div>';
function go(v){if(!project)return;if((['users','settings'].includes(v)&&!admin())||(v==='users'&&user?.guest))v='tickets';view=v;document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('crumbPage').textContent={day:'My Day',tickets:'Service Desk',tools:'Forecast Doctor',dashboard:'Analytics',calendar:'Planning Hub',knowledge:'Knowledge Hub',users:'Members',settings:'Settings'}[v];({day:renderDay,tickets:renderTickets,tools:renderTools,dashboard:renderDashboard,calendar:renderCalendar,knowledge:renderKnowledgeV8,users:renderUsers,settings:renderSettings}[v])()}
bind('nav','click',e=>{let b=e.target.closest('[data-view]');if(b&&!loading){if(b.dataset.view==='tickets')dayFilter='';go(b.dataset.view)}});
function flat(t){return {...t.data,...t,creator:t.creatorName,assignee:t.assigneeName||'Unassigned',created:date(t.created),closedAt:t.closedAt?date(t.closedAt):''}}
const prioritySort={Critical:0,High:1,Medium:2,Low:3};
function ticketCompare(a,b){
 if(sort==='id')return (Number(a.id.slice(3))-Number(b.id.slice(3)))*direction;
 if(sort==='priority')return ((prioritySort[a.data.priority]??4)-(prioritySort[b.data.priority]??4))*direction;
 if(sort==='created')return a.created.localeCompare(b.created)*direction;
 return String(flat(a)[sort]||'').localeCompare(String(flat(b)[sort]||''),undefined,{numeric:true})*direction;
}
function filtered(){let q=filter.trim().toLowerCase();let subset=dayFilter?DP.day(tickets)[dayFilter]:tickets;return (subset||tickets).filter(t=>(!statusFilter||t.status===statusFilter)&&(!areaFilter||t.data.area===areaFilter)&&(!q||Object.values(flat(t)).some(v=>typeof v==='string'&&v.toLowerCase().includes(q)))).sort(ticketCompare)}
const columns=[['id','Ticket'],['title','Title'],['type','Type'],['area','Area'],['priority','Priority'],['status','Status'],['region','Region'],['sku','SKU'],['assignee','Assigned to'],['due','Due'],['created','Created']];
function renderTable(){let a=filtered(),pages=Math.max(1,Math.ceil(a.length/50));page=Math.min(page,pages);$('tableArea').innerHTML='<div class="table-wrap"><table><thead><tr>'+columns.map(([k,n])=>'<th><button class="sort" data-action="sort" data-key="'+k+'">'+esc(n)+(sort===k?(direction===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+a.slice((page-1)*50,page*50).map(t=>{let f=flat(t);return '<tr>'+columns.map(([k])=>'<td>'+(k==='id'?'<button class="linkbtn" data-action="detail" data-key="'+t.key+'">'+esc(f[k])+'</button>':esc(f[k]||'—'))+'</td>').join('')+'</tr>'}).join('')+'</tbody></table>'+(!a.length?'<p class="empty">No tickets match.</p>':'')+'</div><div class="pagination"><span>'+a.length+' tickets · Page '+page+' of '+pages+'</span>'+btn('Previous','prev')+btn('Next','next')+'</div>'}
function renderTickets(){$('content').innerHTML=head('Service Desk','Create, filter and track planning issues.',btn('New ticket','new','primary')+btn('Import CSV','import')+btn('Export CSV','export')+btn('CSV template','template')+btn('Refresh','refresh')+btn('Analytics','go','secondary','dashboard'))+'<div class="panel"><details class="bulk-tools"><summary>Bulk edit tickets in Excel</summary><p>Export up to 100 editable tickets, change planning fields, then import the updated CSV. Protected workflow fields cannot be edited here.</p><div class="actions">'+btn('Export update sheet','updateExport')+btn('Import updates','updateImport')+'</div></details>'+(dayFilter?'<div class="list-row"><span>My Day filter: '+esc({overdue:'Overdue',upcoming:'Due in 7 days',critical:'Critical',review:'Awaiting confirmation'}[dayFilter]||dayFilter)+'</span>'+btn('Clear filter','clearDayFilter')+'</div>':'')+'<div class="filters"><input id="filter" placeholder="Search tickets" value="'+esc(filter)+'"><select id="statusFilter"><option value="">All statuses</option>'+opts(C.status,statusFilter)+'</select><select id="areaFilter"><option value="">All areas</option>'+opts(C.area,areaFilter)+'</select></div><div id="tableArea"></div></div>';renderTable();$('filter').oninput=e=>{filter=e.target.value;page=1;renderTable()};$('statusFilter').onchange=e=>{statusFilter=e.target.value;page=1;renderTable()};$('areaFilter').onchange=e=>{areaFilter=e.target.value;page=1;renderTable()}}
function bars(key){let m=new Map();tickets.forEach(t=>{let k=flat(t)[key]||'Not specified';m.set(k,(m.get(k)||0)+1)});let a=[...m].sort((a,b)=>b[1]-a[1]);return '<div class="barlist">'+a.map(([k,n])=>'<div class="bar-row"><span>'+esc(k)+'</span><progress max="'+Math.max(1,...a.map(x=>x[1]))+'" value="'+n+'"></progress><b>'+n+'</b></div>').join('')+'</div>'}
async function renderDashboard(){let id=project.id,e=epoch;$('content').innerHTML=head('Advanced dashboard','Ticket analytics and business priorities.',btn('Return to My Day','go','secondary','day'))+'<section class="panel"><p>View ticket metrics by status, priority, functional area and root cause.</p><button class="primary" id="loadDashboard" data-premium="dashboard">Open advanced dashboard</button><div id="dashboardOutput"></div></section>';Premium.decorate();$('loadDashboard').onclick=async()=>{try{let rows=tickets.map(t=>({status:t.status,area:t.data.area,priority:t.data.priority,root:t.data.root,overdue:!!t.data.due&&t.data.due<DP.localDate()}));let r=await Premium.run('dashboard',{rows});if(!r||epoch!==e||project?.id!==id||view!=='dashboard'||!$('dashboardOutput'))return;$('dashboardOutput').innerHTML='<div class="stats">'+stat('Total',r.total)+stat('Active',r.active)+stat('Overdue',r.overdue)+stat('Closed',r.closed)+'</div>'+Object.entries(r.groups).map(([k,g])=>'<div class="panel"><h3>'+esc(k)+'</h3>'+Object.entries(g).map(([n,v])=>'<div class="list-row"><span>'+esc(n)+'</span><b>'+esc(v)+'</b></div>').join('')+'</div>').join('')}catch(e){fail(e)}}}
function renderCalendar(){
 let due=tickets.filter(t=>DP.active(t)&&t.data.due).sort((a,b)=>a.data.due.localeCompare(b.data.due));
 let lifecycle=tickets.filter(t=>DP.active(t)&&['NPI / launch','PIPO / discontinuation','Realignment & history transfer','Product substitution'].includes(t.data.area)).flatMap(t=>[['Launch',t.data.launchDate],['Phase-out',t.data.phaseoutDate]].filter(x=>x[1]).map(([kind,day])=>({kind,day,t}))).sort((a,b)=>a.day.localeCompare(b.day));
 $('content').innerHTML=head('Planning Hub','Project milestones and authorized ticket deadlines.',btn('My planning cycle','go','secondary','day'))+'<section class="panel"><button class="secondary" data-premium="calendar" id="advancedCalendar">Advanced planning calendar</button><div id="calendarOutput"></div></section>'+
 '<section class="panel"><h2>Planning milestones</h2>'+(admin()?'<form id="calendarForm" class="filters"><input name="title" required maxlength="180" placeholder="Milestone"><input name="due" type="date" required><button class="primary">Add milestone</button></form>':'')+(project.calendar.length?project.calendar.map(m=>'<div class="list-row"><b>'+esc(m.title)+'</b><span>'+esc(m.due)+'</span>'+(admin()?btn('Remove','removeMilestone','secondary',m.id):'')+'</div>').join(''):'<p>No milestones yet.</p>')+'</section>'+
 '<section class="panel"><h2>Ticket deadlines</h2>'+(due.length?due.map(t=>'<div class="list-row"><span>'+esc(t.data.due)+' · '+esc(t.data.title)+'</span>'+btn(t.id,'detail','secondary',t.key)+'</div>').join(''):'<p>No active ticket deadlines.</p>')+'</section>'+
 '<section class="panel"><h2>Product lifecycle dates</h2>'+(lifecycle.length?lifecycle.map(x=>'<div class="list-row"><span>'+esc(x.day+' · '+x.kind+' · '+x.t.data.title)+'</span>'+btn(x.t.id,'detail','secondary',x.t.key)+'</div>').join(''):'<p>No upcoming product lifecycle dates on active tickets.</p>')+'</section>';
 $('advancedCalendar').onclick=async()=>{try{let e=epoch,base=Date.parse(DP.localDate()),rows=[...due.map(t=>t.data.due),...project.calendar.map(m=>m.due)].map(d=>({days:Math.round((Date.parse(d)-base)/86400000)}));let r=await Premium.run('calendar',{rows});if(r&&e===epoch&&view==='calendar'&&$('calendarOutput'))$('calendarOutput').innerHTML='<div class="stats">'+stat('Overdue deadlines',r.overdue)+stat('Next 7 days',r.next7)+stat('Days 8–30',r.next30)+stat('Later',r.later)+'</div>'}catch(e){fail(e)}};Premium.decorate();
 if(admin())submit('calendarForm',async f=>{await rpc('milestone',{p_id:project.id,p_title:f.get('title'),p_due:f.get('due')});await refresh()})
}
function renderUsers(){let people=project.members,requests=project.requests;$('content').innerHTML=head('Project members','Approve requested access and manage roles.',btn('Refresh','refresh'))+'<div class="panel"><h2>Project access code</h2><p>Share privately with intended members. Membership requires approval.</p><code>'+esc(project.joinCode)+'</code> '+btn('Copy code','copy')+'</div><div class="panel"><h2>Pending requests</h2>'+(!requests.length?'<p>No requests.</p>':requests.map(m=>'<div class="list-row"><span>'+esc(m.name)+'</span><b>'+esc(m.role)+'</b>'+((m.role!=='Admin'||project.role==='Owner')?btn('Approve','approve','primary',m.id)+btn('Decline','decline','secondary',m.id):'<small>Owner approval required</small>')+'</div>').join(''))+'</div><div class="panel"><h2>Current members</h2>'+people.map(m=>'<div class="list-row"><span>'+esc(m.name)+'</span><b>'+esc(m.role)+'</b>'+((m.id!==user.id&&m.role!=='Owner'&&(project.role==='Owner'||m.role!=='Admin'))?'<select aria-label="New role" data-member="'+m.id+'">'+opts(project.role==='Owner'?['Planner','Support','Admin']:['Planner','Support'],m.role)+'</select>'+btn('Change','changeRole','secondary',m.id)+btn('Remove','removeMember','secondary',m.id):'')+'</div>').join('')+'</div>'}
function renderSettings(){$('content').innerHTML=head('Project settings','Manage your planning workspace.')+'<div class="panel"><form id="settingsForm" class="form-grid"><label>Project name<input name="name" required maxlength="100" value="'+esc(project.name)+'"></label><label>Planning system<select name="app">'+opts(C.app,project.app)+'</select></label>'+(user?.guest?'':'<label><input name="rotate" type="checkbox"> Rotate project access code</label>')+'<button class="primary">Save settings</button></form></div>';submit('settingsForm',async f=>{await rpc('settings',{p_id:project.id,p_name:f.get('name'),p_app:f.get('app'),p_rotate:f.has('rotate')});await refresh();toast('Settings saved.')})}
function submit(id,fn){$(id).onsubmit=e=>{e.preventDefault();busy(()=>fn(new FormData(e.target))).catch(fail)}}
function field(f,t){let [k,n,kind,req,cls]=f,v=t[k]||'',r=req?' required':'',limit=kind==='textarea'?4000:k==='title'?180:500;let input=kind==='select'?'<select name="'+k+'"'+r+'>'+opts(C[k],v,true)+'</select>':kind==='textarea'?'<textarea name="'+k+'" maxlength="'+limit+'"'+r+'>'+esc(v)+'</textarea>':'<input name="'+k+'" type="'+(kind==='date'?'date':'text')+'" maxlength="'+limit+'" value="'+esc(v)+'"'+r+'>';return '<label class="'+(cls||'')+'">'+esc(n)+(req?' *':'')+input+'</label>'}
function formTicket(t=null,prefill={},templateId=''){
 edit=t;const d=t?.data||{type:'Bug',environment:'Production',priority:'Medium',...prefill};
 $('formTitle').textContent=t?'Edit '+t.id:'New ticket';
 let required=FIELDS.filter(f=>f[3]).sort((a,b)=>['title','description','area','type','priority','environment'].indexOf(a[0])-['title','description','area','type','priority','environment'].indexOf(b[0])),optional=FIELDS.filter(f=>!f[3]);
 let lifecycle=['NPI / launch','PIPO / discontinuation','Realignment & history transfer','Product substitution'].includes(d.area);
 let lifeKeys=['sku','oldSku','newSku','launchDate','phaseoutDate','due'];
 $('formBody').innerHTML=(!t?'<label>Quick template<select id="ticketTemplate"><option value="">Custom ticket</option>'+DP.templates.filter(x=>!x.system||x.system===project?.app).map(x=>'<option value="'+x.id+'" '+(x.id===templateId?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>':'')+
 '<div class="form-grid">'+required.map(f=>field(f,d)).join('')+'</div><div id="relatedBox"></div>'+
 (lifecycle?'<h3 class="field-section">Product lifecycle details</h3><div class="form-grid">'+optional.filter(f=>lifeKeys.includes(f[0])).map(f=>field(f,d)).join('')+'</div>':'')+
 '<details class="create-project"><summary>Additional demand planning fields</summary><div class="form-grid details-inner">'+optional.filter(f=>!lifecycle||!lifeKeys.includes(f[0])).map(f=>field(f,d)).join('')+'</div></details>';
 if(!$('ticketDialog').open)$('ticketDialog').showModal();
 let f=$('ticketForm');for(let [k,n,kind] of FIELDS){if(kind==='select'&&f.elements[k])f.elements[k].value=d[k]||''}if(!t)$('ticketTemplate').value=templateId;let suggest=()=>relatedUI({title:f.elements.title.value,sku:f.elements.sku.value,area:f.elements.area.value},!!t);
 ['title','sku','area'].forEach(k=>f.elements[k].addEventListener('input',suggest));suggest();
 if(!t)$('ticketTemplate').onchange=e=>{let id=e.target.value,existing=Object.fromEntries(new FormData(f)),x=DP.templates.find(y=>y.id===id);formTicket(null,{...existing,...(x?{type:x.type,area:x.area,issue:x.issue||''}:{})},id)};
}
submit('ticketForm',async f=>{let d=Object.fromEntries(f);await rpc('save_ticket',{p_id:project.id,p_ticket:edit?.key||null,p_data:d,p_version:edit?.version||null});$('ticketDialog').close();if($('detailDialog').open)$('detailDialog').close();await refresh();toast('Ticket saved.')});
async function detail(key){let t=tickets.find(t=>t.key===key);if(!t)return;const e=epoch,events=await rpc('ticket_events',{p_id:project.id,p_ticket:key});if(e!==epoch)return;selected=t;
let work=worker(t),review=t.creator===user.id&&['Awaiting confirmation','Closed'].includes(t.status);
let actions=editable(t)?btn('Edit planning details','edit','secondary',key):'';
let assignees=admin()?'<label>Assigned to<select name="assignee"><option value="">Unassigned</option>'+project.members.filter(m=>['Owner','Admin','Support'].includes(m.role)).map(m=>'<option value="'+m.id+'" '+(m.id===t.assignee?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label>':'<p>Assigned to: '+esc(t.assigneeName||'Unassigned')+'</p>';
let workflow=work?'<form id="workflowForm" class="form-grid">'+assignees+'<label>Status<select name="status">'+opts(C.status,t.status)+'</select></label><label>Root cause<select name="root">'+opts(C.root,t.root)+'</select></label><label class="full">Resolution<textarea name="resolution" maxlength="4000">'+esc(t.resolution)+'</textarea></label>'+(admin()?'<label class="full"><input name="publish" type="checkbox" '+(t.published?'checked':'')+'> Publish closed resolution to project knowledge base</label>':'')+'<button class="primary">Update workflow</button></form>':review?'<p>'+btn('Reopen','reopen','secondary',key)+(t.status==='Awaiting confirmation'?btn('Confirm closure','closeTicket','primary',key):'')+'</p>':'';
$('detailBody').innerHTML='<div class="modal-head"><div><small>'+esc(t.id+' · '+t.status)+'</small><h2>'+esc(t.data.title)+'</h2><p>'+esc(t.creatorName)+' · '+esc(date(t.created))+'</p></div><button class="iconbtn" data-close="detailDialog" aria-label="Close">×</button></div><div class="modal-body"><p>'+actions+'</p><div class="detail-fields">'+FIELDS.filter(f=>t.data[f[0]]).map(([k,n])=>'<div><small>'+esc(n)+'</small><p>'+esc(t.data[k])+'</p></div>').join('')+'</div><h3>Resolution</h3><p>'+esc(t.resolution||'Not resolved')+'</p>'+workflow+'<h3>Activity</h3>'+events.map(x=>'<div class="history"><small>'+esc(x.kind+' · '+x.actor+' · '+date(x.date))+'</small><p>'+esc(x.body)+'</p></div>').join('')+'<form id="commentForm"><label>Comment<textarea name="body" required maxlength="4000"></textarea></label><button class="primary">Add comment</button></form></div>';
if(!$('detailDialog').open)$('detailDialog').showModal();
if(work)submit('workflowForm',async f=>{await workflowUpdate(t,f.get('status'),admin()?f.get('assignee')||null:t.assignee,f.get('root'),f.get('resolution'),admin()&&f.has('publish'))});
submit('commentForm',async f=>{await rpc('comment',{p_id:project.id,p_ticket:key,p_body:f.get('body')});await detail(key)})}
async function workflowUpdate(t,status,assignee,root,resolution,publish){await rpc('work_ticket',{p_id:project.id,p_ticket:t.key,p_version:t.version,p_status:status,p_assignee:assignee,p_root:root,p_resolution:resolution,p_publish:publish});await refresh();await detail(t.key);toast('Workflow updated.')}
function parseCSV(s){s=s.replace(/^\ufeff/,'');let rows=[],row=[],v='',state='start';
 const endCell=()=>{row.push(v);v='';state='start'};
 const endRow=()=>{endCell();rows.push(row);row=[]};
 for(let i=0;i<s.length;i++){const c=s[i];
  if(state==='quoted'){if(c==='"'){if(s[i+1]==='"'){v+='"';i++}else state='after'}else v+=c;continue}
  if(c===','){endCell();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;endRow();continue}
  if(state==='after')throw Error('Unexpected character after closing CSV quote.');
  if(c==='"'){if(state!=='start')throw Error('Unexpected quote in unquoted CSV field.');state='quoted'}else{v+=c;state='plain'}
 }
 if(state==='quoted')throw Error('Unclosed quote in CSV.');if(v||row.length||state==='after')endRow();return rows;
}
const headers=FIELDS.map(f=>f[0]);
function csv(rows,keys){let cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};return [keys,...rows.map(r=>keys.map(k=>r[k]??''))].map(r=>r.map(cell).join(',')).join('\r\n')}
function download(name,content){const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'}));a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
bind('csvFile','change',async e=>{let file=e.target.files[0],id=project?.id,ex=epoch;e.target.value='';if(!file||!id)return;if(file.size>2000000)throw Error('CSV must be under 2 MB.');await busy(async()=>{let rows=parseCSV(await file.text());if(epoch!==ex||project?.id!==id)return;let h=rows.shift()?.map(v=>v.trim());if(!h||new Set(h).size!==h.length||!h.every(k=>headers.includes(k)||['id','creator','created','closedAt','status','assignee','root','resolution'].includes(k)))throw Error('Use the CSV template or exported register.');let required=FIELDS.filter(f=>f[3]).map(f=>f[0]);if(!required.every(k=>h.includes(k)))throw Error('Missing required column.');let data=rows.filter(r=>r.some(v=>v.trim())).map((r,i)=>{if(r.length!==h.length)throw Error('Column mismatch on row '+(i+2));return Object.fromEntries(h.map((k,j)=>[k,r[j]]).filter(([k])=>headers.includes(k)))});if(!data.length||data.length>100)throw Error('Import 1–100 tickets per batch.');let n=await rpc('import',{p_id:id,p_rows:data});await refresh();toast(n+' tickets imported. Duplicate rows skipped.')})});
document.addEventListener('click',e=>{let close=e.target.closest('[data-close]');if(close){if(!loading)$(close.dataset.close).close();return}let b=e.target.closest('[data-action]');if(!b||!project)return;let a=b.dataset.action,k=b.dataset.key;let handlers={...plannerActions(k),
new:()=>formTicket(),refresh:refresh,detail:()=>detail(k),edit:()=>{let t=tickets.find(t=>t.key===k);if(t&&editable(t)){if($('detailDialog').open)$('detailDialog').close();formTicket(t)}},sort:()=>{direction=sort===k?-direction:1;sort=k;renderTable()},prev:()=>{page=Math.max(1,page-1);renderTable()},next:()=>{page++;renderTable()},export:()=>download('MyDPYojana-tickets.csv',csv(filtered().map(flat),['id','creator','created','closedAt',...headers,'status','assignee','root','resolution'])),template:()=>download('MyDPYojana-template.csv',csv([],headers)),import:()=>$('csvFile').click(),
copy:async()=>{try{await navigator.clipboard.writeText(project.joinCode);toast('Access code copied.')}catch{const code=$('content').querySelector('code');if(code){const range=document.createRange();range.selectNodeContents(code);const selection=getSelection();selection.removeAllRanges();selection.addRange(range)}toast('Select and copy the displayed access code.')}},approve:async()=>{await rpc('review_request',{p_id:project.id,p_user:k,p_approve:true});await refresh()},decline:async()=>{await rpc('review_request',{p_id:project.id,p_user:k,p_approve:false});await refresh()},changeRole:async()=>{let r=document.querySelector('[data-member="'+k+'"]').value;await rpc('member_change',{p_id:project.id,p_user:k,p_role:r});await refresh()},removeMember:async()=>{if(confirm('Remove this member from the project?')){await rpc('member_change',{p_id:project.id,p_user:k,p_role:null});await refresh()}},removeMilestone:async()=>{if(confirm('Remove milestone?')){await rpc('milestone',{p_id:project.id,p_title:null,p_due:null,p_remove:k});await refresh()}},reopen:()=>workflowUpdate(selected,'Reopened',selected.assignee,selected.root,selected.resolution,false),closeTicket:()=>workflowUpdate(selected,'Closed',selected.assignee,selected.root,selected.resolution,false)
};if(handlers[a])busy(handlers[a]).catch(fail)});
for(const id of ['ticketDialog','detailDialog'])$(id).addEventListener('cancel',e=>{if(loading)e.preventDefault()});
initPlannerUI();
boot();

new MutationObserver(()=>Premium.decorate()).observe(document.getElementById('content'),{childList:true,subtree:true}); window.addEventListener('focus',()=>Premium.refresh());
