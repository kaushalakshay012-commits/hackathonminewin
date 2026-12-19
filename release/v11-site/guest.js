'use strict';
// Guest projects live in this page's memory only. This store never opens
// IndexedDB or reads/writes the saved-profile database.
globalThis.GuestWorkspace=(()=>{
 let db=null,identity=null,changed=false;
 const reads=new Set(['list_projects','project','snapshot','tickets','ticket_events','cycle']);
 const blocked=new Set(['request_access','review_request','member_change']);
 return {
  start(){
   if(!globalThis.crypto?.randomUUID)throw Error('Guest mode needs a secure browser connection. Open the HTTPS site.');
   identity={id:crypto.randomUUID(),username:'Guest',company:'Temporary workspace',guest:true};
   db={users:[{...identity}],projects:[]};
   changed=false;
   const id=plannerRPC(db,identity.id,'create_project',{p_name:'Guest workspace',p_app:'Excel / other'},C);
   return {user:{...identity},projectId:id};
  },
  call(uid,name,args={}){
   if(!db||!identity||uid!==identity.id)throw Error('Open a guest workspace first.');
   if(blocked.has(name))throw Error('Guest mode cannot request or manage project memberships.');
   if(name==='settings'&&args.p_rotate===true)throw Error('Guest projects cannot share access codes.');
   const result=plannerRPC(db,uid,name,args,C);
   if(!reads.has(name))changed=true;
   // Don't expose sharing information for ephemeral workspaces.
   if(name==='project'||name==='snapshot'){
    const p=name==='snapshot'?result.project:result;
    p.joinCode=null;p.requests=[];
   }
   return result;
  },
  hasWork(){return !!identity&&changed},
  end(uid){if(identity?.id===uid){identity=null;db=null;changed=false}}
 };
})();
