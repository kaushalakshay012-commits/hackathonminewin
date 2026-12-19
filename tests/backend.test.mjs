import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,passwordHash,calculate} from '../server/core.mjs';
import {localDB} from './local-db.mjs';
test('verified account → requested → owner approval → premium → expiry/revocation',async()=>{
 const db=localDB(),mailbox=[],origin='https://example.test',owner='kaushal.akshay012@gmail.com',password='A completely new test password 77',ownerHash=await passwordHash(password);let time=Date.now(),ip='test-1';
 const handler=createHandler({db,mail:async(...args)=>mailbox.push(args),origin,ownerHash,now:()=>time});
 async function call(action,args={},cookie='',expected=200,otherOrigin=origin){let res=await handler(new Request(origin+'/api',{method:'POST',headers:{origin:otherOrigin,'content-type':'application/json',cookie},body:JSON.stringify({action,...args})}),{ip});let data=await res.json();assert.equal(res.status,expected,action+' '+JSON.stringify(data));return {...data,cookie:res.headers.get('set-cookie')?.split(';')[0]}}
 await call('admin_list',{},'',401);await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},'',401);
 await call('register',{email:owner,username:'owner',company:'Test'},'',200);assert.equal(mailbox.length,0);
 await call('register',{email:'planner@example.test',username:'planner01',company:'Test'},'',200);assert.equal(mailbox.length,1);
 let token=mailbox[0][2].match(/verify=([a-f0-9]{64})/)[1];
 await call('login',{email:'planner@example.test',password},'',401);
 const reg=await call('verify',{token,password});assert.ok(reg.cookie);assert.equal(reg.user.role,'user');
 await call('verify',{token,password},'',400);
 await call('admin_list',{},reg.cookie,403);await call('policy',{feature:'impact',gated:false},reg.cookie,403);await call('set_access',{id:reg.user.id,days:10},reg.cookie,403);
 await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},reg.cookie,403);
 let rq=await call('request',{feature:'impact'},reg.cookie);assert.equal(rq.notified,true);assert.ok(mailbox[1][2].includes(reg.user.id));assert.ok(mailbox[1][2].includes('planner01'));
 let repeat=await call('request',{feature:'scenario'},reg.cookie);assert.equal(repeat.id,rq.id);assert.equal(mailbox.length,2);
 ip='owner-ip';await call('login',{email:owner,password:'incorrect'},'',401);const adm=await call('login',{email:owner,password});assert.equal(adm.user.role,'owner');
 await call('decide',{id:rq.id,decision:'approve',days:30},adm.cookie,403,'https://evil.test');
 await call('decide',{id:rq.id,decision:'approve',days:30},adm.cookie);await call('decide',{id:rq.id,decision:'approve',days:30},adm.cookie,409);
 const calc=await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},reg.cookie);assert.equal(calc.result.amount,40);
 for(const [f,input] of [['scenario',{planned:100,change:10,price:2}],['fva',{rows:[[100,120,110]]}],['dashboard',{rows:[{status:'Open',priority:'High',overdue:true}]}],['summary',{rows:[]}],['lifecycle',{rows:[{index:0,area:'NPI / launch',date:'2027-01-01'}]}],['memory',{rows:[{index:0,keywords:'match'}],query:'match'}]])await call('premium',{feature:f,input},reg.cookie);
 await call('set_access',{id:reg.user.id,days:0},adm.cookie);await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},reg.cookie,403);
 await call('policy',{feature:'impact',gated:false},adm.cookie);await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},'',200);await call('policy',{feature:'impact',gated:true},adm.cookie);
 await call('set_access',{id:reg.user.id,days:1},adm.cookie);time+=86400001;await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},reg.cookie,403);
 await call('admin_list',{},adm.cookie,401);await call('logout',{},reg.cookie);await call('status',{},reg.cookie).then(r=>assert.equal(r.user,null));
});
test('calculations and malformed numeric values',()=>{assert.equal(calculate('fva',{rows:[[100,120,110]]}).fva,10);assert.equal(calculate('fva',{rows:[[0,0,0]]}).fva,null);assert.throws(()=>calculate('fva',{rows:[[100,'',110]]}));assert.throws(()=>calculate('scenario',{planned:100,change:-101,price:2}));assert.equal(calculate('dashboard',{rows:[{status:'Closed'}]}).closed,1);assert.deepEqual(calculate('calendar',{rows:[{days:-1},{days:0},{days:20},{days:40}]}),{overdue:1,next7:1,next30:1,later:1})});
test('200 synthetic verified planners: request dedup, owner grants, denied standard access',async()=>{
 const db=localDB(),origin='https://synthetic.test',ownerHash=await passwordHash('Entirely synthetic password 123'),sent=[];
 const handler=createHandler({db,mail:async(...a)=>sent.push(a),origin,ownerHash});
 const {randomUUID,createHash,randomBytes}=await import('node:crypto');const hash=x=>createHash('sha256').update(x).digest('hex');
 const call=async(action,args,cookie,ip)=>handler(new Request(origin+'/api',{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify({action,...args})}),{ip});
 let owner=await call('login',{email:'kaushal.akshay012@gmail.com',password:'Entirely synthetic password 123'},'','owner');let ownerCookie=owner.headers.get('set-cookie').split(';')[0];
 let seed=12345,rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 const features=['impact','scenario','fva','dashboard','summary','lifecycle','memory'];
 for(let i=0;i<200;i++){let id=randomUUID(),tok=randomBytes(32).toString('hex'),ck='__Host-mdpy='+tok,ip='planner-'+i;
 await db.query("INSERT INTO accounts(id,email,username,company,password_hash,role) VALUES($1,$2,$3,$4,$5,'user')",[id,'planner'+i+'@example.test','planner'+i,'Synthetic',ownerHash]);await db.query('INSERT INTO sessions(token_hash,account_id,expires) VALUES($1,$2,$3)',[hash(tok),id,Date.now()+86400000]);
 let f=features[Math.floor(rand()*features.length)];let a=await call('request',{feature:f},ck,ip);assert.equal(a.status,200);let r=await a.json();let b=await call('request',{feature:f},ck,ip);assert.equal((await b.json()).id,r.id);
 let q=await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},ck,ip);assert.equal(q.status,403);
 // Use independent synthetic owner IPs to respect operational rate limits when testing bursts.
 if(i%4===0){let d=await call('decide',{id:r.id,decision:'approve',days:30},ownerCookie,'owner-'+i);assert.equal(d.status,200);let c=await call('premium',{feature:'impact',input:{planned:100,observed:80,price:2}},ck,ip);assert.equal(c.status,200)}
 }
 assert.equal(sent.length,200);assert.equal((await db.query("SELECT count(*) AS n FROM requests WHERE status='approved'")).rows[0].n,50)
});
