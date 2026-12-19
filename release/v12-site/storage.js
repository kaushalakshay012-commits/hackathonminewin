'use strict';
/* One transaction spans the read and write so two tabs can't reserve the same handle. */
globalThis.LocalProfiles=(()=>{
 let opening;
 function open(){
  if(opening)return opening;
  opening=new Promise((ok,fail)=>{
   if(!globalThis.indexedDB||!globalThis.crypto?.randomUUID){fail(Error('Open the site over HTTPS in a browser with site storage enabled.'));return}
   const req=indexedDB.open('mydpyojana-profiles',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('app');
   req.onerror=()=>fail(Error('Allow browser storage for this site, then reload.'));
   req.onblocked=()=>fail(Error('Close other MyDPYojana tabs and reload.'));
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=null};ok(db)};
  }).catch(e=>{opening=null;throw e});
  return opening;
 }
 async function run(write,op){
  const conn=await open();
  return new Promise((resolve,reject)=>{
   const tx=conn.transaction('app',write?'readwrite':'readonly'),store=tx.objectStore('app'),get=store.get('planner');
   let result,problem;
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(problem||Error('Could not save in this browser. Check storage space and browser settings.'));
   get.onsuccess=()=>{
    try{
     const db=get.result||{users:[],projects:[]};
     if(!Array.isArray(db.users)||!Array.isArray(db.projects))throw Error('Local data cannot be opened. Existing records have been kept.');
     result=op(db);
     if(write)store.put(db,'planner');
    }catch(e){problem=e;tx.abort()}
   };
  });
 }
 const company=s=>String(s||'').normalize('NFC').trim().replace(/\s+/gu,' ');
 const folded=s=>String(s||'').trim().toLowerCase();
 function profile(name,org,mail){
  const raw=String(name||'').trim();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.]{2,23}$/.test(raw))throw Error('Choose 3–24 characters. Start with a letter or number and use letters, numbers, dots or underscores.');
  org=company(org);
  if(!org||org.length>100||/[\u0000-\u001f\u007f]/u.test(org))throw Error('Enter your current company name.');
  mail=folded(mail);
  if(mail.length>254||/[\u0000-\u001f\u007f]/u.test(mail)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))throw Error('Enter a complete work email address.');
  return {username:folded(raw),company:org,email:mail};
 }
 const reads=new Set(['list_projects','project','snapshot','tickets','ticket_events','cycle']);
 return {
  exists:()=>run(false,d=>d.users.length>0),
  enter:(mode,name,org,mail)=>{
   const val=profile(name,org,mail);
   return run(mode==='create',db=>{
    const current=db.users.find(u=>u.username===val.username);
    if(mode==='create'){
     if(current)throw Error('That username is already taken in this browser. Choose another or open your existing profile.');
     const fresh={id:crypto.randomUUID(),...val};
     db.users.push(fresh);return fresh;
    }
    if(mode!=='open'||!current||folded(current.company)!==folded(val.company)||current.email!==val.email)
     throw Error('These details don’t match a profile in this browser. Check all three fields or create a new profile.');
    return current;
   });
  },
  change:(id,org,mail)=>run(true,db=>{
   const u=db.users.find(x=>x.id===id);
   if(!u)throw Error('Please open your profile again.');
   Object.assign(u,profile(u.username,org,mail));return u;
  }),
  call:(uid,name,args)=>run(!reads.has(name),db=>plannerRPC(db,uid,name,args,C))
 };
})();
