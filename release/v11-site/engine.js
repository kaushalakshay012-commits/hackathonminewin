'use strict';
// In-memory planning operations for a single local database. The caller handles
// storage and sessions. Roles restrict app views, not access to browser storage.
(function () {
 const selectableRoles = ['Planner','Admin','Support'];
 const adminRoles = ['Owner','Admin'];
 const workers = [...adminRoles,'Support'];
 const taskKeys = ['history','master','forecast','exceptions','events','consensus','publish','archive'];
 const assignedStates = ['Assigned','In progress','Awaiting confirmation'];
 const record = x => x!==null && typeof x==='object' && !Array.isArray(x);
 const copy = x => JSON.parse(JSON.stringify(x));
 const assert = (ok,message) => { if(!ok) throw Error(message); };
 const fresh = () => crypto.randomUUID();
 const today = () => new Date().toISOString();
 const str = s => typeof s==='string' ? s.trim() : '';
 const bytes = o => new TextEncoder().encode(JSON.stringify(o)).length;
 function validDate(x){
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||x.startsWith('0000'))return false;
  const d=new Date(x+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===x;
 }
 function validate(data,cat) {
  assert(record(data)&&bytes(data)<=60000,'Invalid ticket data');
  const fields = typeof FIELDS!=='undefined' ? FIELDS : [["type","Ticket type","select",true],["area","Functional area","select",true],["title","Short title","text",true,"full"],["description","Describe the issue / request","textarea",true,"full"],["expected","Expected result / business benefit","textarea",false,"full"],["environment","Environment","select",true],["priority","Business priority","select",true],["impact","Scope of impact","select"],["frequency","Frequency","select"],["region","Region","select"],["market","Market","select"],["channel","Channel","select"],["hierarchy","Planning level","select"],["sku","SKU / item code","text"],["location","Location / site","text"],["customer","Customer / account","text"],["brand","Brand / product family","text"],["cycle","Planning cycle stage","select"],["bucket","Time bucket","select"],["period","Affected period / range","text"],["measure","Affected measure","select"],["unit","Unit of measure","select"],["model","Forecast model","select"],["issue","Issue symptom","select"],["actual","Observed value","text"],["expectedValue","Expected value","text"],["scenario","Scenario / version","text"],["screen","Workbook / worksheet / screen","text"],["job","Batch / integration job name","text"],["integration","Integration direction","select"],["promo","Promotion / event ID","text"],["oldSku","Old SKU / predecessor","text"],["newSku","New SKU / successor","text"],["launchDate","Launch / phase-in date","date"],["phaseoutDate","Discontinuation date","date"],["due","Requested resolution date","date"],["references","Screenshot reference / notes","textarea",false,"full"]];
  const keys=new Set(fields.map(f=>f[0]));
  for(const k of Object.keys(data))assert(keys.has(k),'Unknown ticket field: '+k);
  const out={};
  for(const [k,title,kind,required] of fields){
   const value=Object.hasOwn(data,k)?data[k]:'';
   assert(typeof value==='string','Invalid field: '+k);
   const v=value.trim();
   assert(!required||v,'Required: '+title);
   assert(v.length<=(kind==='textarea'?4000:k==='title'?180:500),'Field too long: '+title);
   if(v&&kind==='select')assert(cat[k].includes(v),'Invalid selection: '+title);
   if(v&&kind==='date')assert(validDate(v),'Invalid date: '+title);
   out[k]=v;
  }
  return out;
 }
 globalThis.plannerRPC=function(db,uid,name,args={},cat){
  assert(db&&Array.isArray(db.projects)&&Array.isArray(db.users),'No local workspace');
  const users=new Map(db.users.map(u=>[u.id,u]));
  assert(typeof uid==='string'&&uid&&users.has(uid),'Sign in first');
  const a=args||{}, projects=db.projects;
  const display=id=>{const u=users.get(id);return u?u.username+' · '+u.company:'Former member'};
  const membership=p=>p.members.find(m=>m.id===uid)?.role;
  const summary=p=>({id:p.id,name:p.name,app:p.app,role:membership(p)});
  const byName=(a,b)=>a.name.localeCompare(b.name);
  const newCode=()=>{let c; do{c=fresh().replace(/-/g,'')}while(projects.some(p=>p.joinCode===c));return c};
  function projectInfo(){
   const name=str(a.p_name),app=a.p_app;
   assert(name&&name.length<=100&&cat.app.includes(app),'Invalid project');
   return {name,app};
  }
  if(name==='list_projects')return projects.filter(membership).map(summary).sort(byName);
  if(name==='create_project'){
   assert(projects.filter(p=>membership(p)==='Owner').length<20,'Project limit reached');
   const p={...projectInfo(),id:fresh(),joinCode:newCode(),seq:1000,members:[{id:uid,role:'Owner'}],requests:[],tickets:[],calendar:[],cycles:[]};
   projects.push(p);
   return p.id;
  }
  if(name==='request_access'){
   assert(selectableRoles.includes(a.p_role),'Invalid role');
   const p=projects.find(p=>p.joinCode===str(a.p_code).toLowerCase());
   assert(p,'Invalid project access code');
   assert(!membership(p),'Already a member');
   const pending=p.requests.find(x=>x.id===uid);
   if(pending)pending.role=a.p_role;
   else{
    assert(projects.filter(p=>p.requests.some(x=>x.id===uid)).length<30,'Too many pending requests');
    p.requests.push({id:uid,role:a.p_role});
   }
   return null;
  }
  const p=projects.find(p=>p.id===a.p_id),role=p&&membership(p);
  assert(p&&[...selectableRoles,'Owner'].includes(role),'Project permission denied');
  const admin=adminRoles.includes(role);
  const asAdmin=()=>assert(admin,'Project permission denied');
  const member=x=>({id:x.id,role:x.role,name:display(x.id)});
  const worker=t=>admin||(role==='Support'&&t.assignee===uid);
  const visible=t=>worker(t)||t.creator===uid;
  const dto=t=>{
   const {events,...fields}=t;
   return {...copy(fields),creatorName:display(t.creator),assigneeName:t.assignee?display(t.assignee):null};
  };
  const history=(ticket,body,kind='History')=>ticket.events.push({actor:uid,body,kind,date:today()});
  const byKey=k=>p.tickets.find(t=>t.key===k);
  function readTicket(){
   const t=byKey(a.p_ticket);
   assert(t&&visible(t),'Ticket permission denied');
   return t;
  }
  function editable(t,version){
   assert(t&&(worker(t)||(t.creator===uid&&['Open','Reopened'].includes(t.status))),'Ticket edit denied');
   assert(t.version===version,'Ticket changed. Refresh and retry.');
  }
  function makeTicket(data,message){
   const time=today();
   const t={key:fresh(),id:'DP-'+(++p.seq),data,status:'Open',root:'Not assessed',resolution:'',published:false,
    version:1,creator:uid,assignee:null,created:time,updated:time,closedAt:null,events:[]};
   history(t,message);
   p.tickets.push(t);
   return t;
  }
  function editData(t,data){
   Object.assign(t,{data,version:t.version+1,published:false,updated:today()});
   history(t,'Planning details updated');
  }
  function batch(){
   const rows=a.p_rows;
   assert(Array.isArray(rows)&&rows.length>0&&rows.length<=100&&bytes(rows)<=2000000,'Use 1–100 rows per batch');
   return rows;
  }
  const info=()=>({...summary(p),joinCode:admin?p.joinCode:null,
    members:admin?p.members.map(member).sort(byName):[],requests:admin?p.requests.map(member):[],
    calendar:copy(p.calendar).sort((a,b)=>a.due.localeCompare(b.due)),
    knowledge:p.tickets.filter(t=>t.published&&t.status==='Closed').map(t=>({id:t.id,title:t.data.title,area:t.data.area,resolution:t.resolution}))});
  switch(name){
   case 'project':return info();
   // Read project metadata and authorized tickets from the same IndexedDB
   // transaction. Other tabs may add tickets between independent paged reads.
   case 'snapshot':{
    const all=p.tickets.filter(visible).reverse();
    return {project:info(),tickets:all.slice(0,10000).map(dto),total:all.length};
   }
   case 'review_request':{
    asAdmin();
    const q=p.requests.find(x=>x.id===a.p_user);
    assert(q&&users.has(q.id),'Request not found');
    assert(q.role!=='Admin'||role==='Owner','Owner approval required');
    assert(typeof a.p_approve==='boolean','Invalid decision');
    if(a.p_approve&&!p.members.some(x=>x.id===q.id))p.members.push({id:q.id,role:q.role});
    p.requests=p.requests.filter(x=>x!==q);
    return null;
   }
   case 'member_change':{
    asAdmin();
    const target=p.members.find(m=>m.id===a.p_user),next=a.p_role;
    assert(target&&target.id!==uid&&target.role!=='Owner'&&(role==='Owner'||(target.role!=='Admin'&&next!=='Admin')),'Role change denied');
    assert(next===null||selectableRoles.includes(next),'Invalid role');
    if(!next||next==='Planner')for(const t of p.tickets){
     if(t.assignee!==target.id)continue;
     t.assignee=null;
     if(assignedStates.includes(t.status))t.status='Open';
     t.updated=today();t.version++;
     history(t,'Assignment removed after membership change');
    }
    if(next===null){
     p.members=p.members.filter(x=>x!==target);
     p.cycles=p.cycles.filter(x=>x.user!==target.id);
    }else target.role=next;
    return null;
   }
   case 'settings':{
    asAdmin(); const info=projectInfo();
    if(a.p_rotate===true)info.joinCode=newCode();
    Object.assign(p,info);return null;
   }
   case 'milestone':{
    asAdmin();
    if(a.p_remove!=null)p.calendar=p.calendar.filter(m=>m.id!==a.p_remove);
    else{
     const title=str(a.p_title);
     assert(title&&title.length<=180&&validDate(a.p_due),'Invalid milestone');
     p.calendar.push({id:fresh(),title,due:a.p_due});
    }
    return null;
   }
   case 'cycle':
   case 'cycle_toggle':{
    const month=a.p_month,task=a.p_task;
    assert(validDate(month)&&month.endsWith('-01')&&month>='2000-01-01'&&month<='2100-12-01','Invalid cycle month');
    const match=x=>x.user===uid&&x.month===month;
    const rows=p.cycles.filter(match);
    if(name==='cycle')return rows.map(row=>row.task).sort();
    assert(taskKeys.includes(task)&&typeof a.p_done==='boolean','Invalid cycle task');
    if(!a.p_done)p.cycles=p.cycles.filter(x=>!(match(x)&&x.task===task));
    else if(!rows.some(x=>x.task===task))p.cycles.push({user:uid,month,task});
    return null;
   }
   case 'tickets':{
    const {p_offset:offset=0,p_limit:limit=100}=a;
    assert(Number.isInteger(offset)&&offset>=0&&Number.isInteger(limit)&&limit>0&&limit<=200,'Invalid pagination');
    return p.tickets.filter(visible).reverse().slice(offset,offset+limit).map(dto);
   }
   case 'ticket_events':return readTicket().events.map(e=>({...e,actor:display(e.actor)}));
   case 'comment':{
    const t=readTicket(),body=str(a.p_body);
    assert(body&&body.length<=4000,'Invalid comment');history(t,body,'Comment');return null;
   }
   case 'save_ticket':{
    const data=validate(a.p_data,cat);
    if(a.p_ticket==null)return dto(makeTicket(data,'Ticket created'));
    const t=byKey(a.p_ticket);
    editable(t,a.p_version);if(JSON.stringify(t.data)!==JSON.stringify(data))editData(t,data);return dto(t);
   }
   case 'work_ticket':{
    const t=readTicket();
    assert(t.version===a.p_version,'Ticket changed. Refresh and retry.');
    const {p_status:status,p_assignee:assignee,p_root:root,p_resolution:resolution,p_publish:published=false}=a;
    if(!worker(t)){
     const confirm=t.status==='Awaiting confirmation'&&['Closed','Reopened'].includes(status);
     const reopen=t.status==='Closed'&&status==='Reopened';
     assert(t.creator===uid&&(confirm||reopen)&&assignee===t.assignee&&root===t.root&&resolution===t.resolution&&published===false,'Workflow permission denied');
    }
    assert(admin||(assignee===t.assignee&&published===false),'Assignment/publication requires administrator');
    assert(assignee===null||p.members.some(m=>m.id===assignee&&workers.includes(m.role)),'Invalid assignee');
    assert(cat.status.includes(status)&&cat.root.includes(root)&&typeof resolution==='string'&&resolution.length<=4000&&typeof published==='boolean','Invalid workflow');
    assert(!['Closed','Awaiting confirmation'].includes(status)||resolution.trim(),'Resolution summary required');
    assert(!assignedStates.includes(status)||assignee,'Assign a support member first');
    assert(!published||status==='Closed','Only closed resolutions can be published');
    const time=today();
    Object.assign(t,{status,assignee,root,resolution:resolution.trim(),published,updated:time,closedAt:status==='Closed'?(t.closedAt||time):null,version:t.version+1});
    history(t,'Workflow updated: '+status);return dto(t);
   }
   case 'import':{
    const clean=batch().map(row=>validate(row,cat));
    const seen=new Set(p.tickets.filter(t=>t.creator===uid).map(t=>JSON.stringify(t.data)));
    let count=0;
    for(const data of clean){
     const key=JSON.stringify(data);
     if(!seen.has(key)){seen.add(key);makeTicket(data,'Imported from CSV');count++}
    }
    return count;
   }
   case 'bulk_update':{
    const keys=new Set(),edits=[];
    for(const item of batch()){
     assert(record(item)&&Object.keys(item).length===3&&typeof item.ticket_id==='string'&&Number.isInteger(item.version)&&record(item.changes)&&Object.keys(item.changes).length>0,'Invalid bulk update row');
     assert(!keys.has(item.ticket_id),'Duplicate ticket keys');
     keys.add(item.ticket_id);
     const t=byKey(item.ticket_id);editable(t,item.version);
     const changed={...item.changes};
     for(const [k,value] of Object.entries(changed)){
      const old=t.data[k];
      if(typeof old==='string'&&value==="'"+old&&/^(?:\s*[=+@-]|[\t\r\n])/.test(old))changed[k]=old;
     }
     const data=validate({...t.data,...changed},cat);
     if(JSON.stringify(data)!==JSON.stringify(t.data))edits.push([t,data]);
    }
    // All rows must pass validation and version checks before committing any edits.
    for(const [t,data] of edits)editData(t,data);
    return edits.length;
   }
   default:throw Error('Unknown workspace action');
  }
 };
})();
