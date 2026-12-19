'use strict';
// Pure, deterministic planning calculations. No network or credentials.
const DP=(()=>{
const cycle=[['history','Load and reconcile sales history'],['master','Validate product, customer and location master data'],['forecast','Generate statistical forecast'],['exceptions','Review forecast exceptions and accuracy'],['events','Review promotions, NPI and PIPO'],['consensus','Complete demand review and consensus'],['publish','Publish approved demand plan'],['archive','Capture decisions and archive the cycle']];
const templates=[
 {id:'forecast',name:'Forecast discrepancy',type:'Bug',area:'Statistical forecasting',issue:'Incorrect value'},
 {id:'history',name:'Missing sales history',type:'Data issue',area:'Sales history',issue:'Missing value'},
 {id:'override',name:'Forecast override not applied',type:'Bug',area:'Forecast overrides',issue:'Override not applied'},
 {id:'integration',name:'Demand publish / integration',type:'Integration issue',area:'Data integration',issue:'Job failed'},
 {id:'npi',name:'New product introduction',type:'Enhancement',area:'NPI / launch'},
 {id:'pipo',name:'PIPO / discontinuation',type:'Enhancement',area:'PIPO / discontinuation'},
 {id:'realign',name:'History realignment',type:'Enhancement',area:'Realignment & history transfer'},
 {id:'report',name:'Workbook / report enhancement',type:'Enhancement',area:'Reports & workbooks'},
 {id:'access',name:'Planning access request',type:'Access request',area:'Permissions',issue:'Access denied'},
 {id:'performance',name:'Planning job performance',type:'Performance issue',area:'Performance',issue:'Performance degradation'},
 {id:'kinaxis',name:'Kinaxis workbook / worksheet',system:'Kinaxis Maestro / RapidResponse',type:'Bug',area:'Reports & workbooks',issue:'Incorrect value'},
 {id:'sap',name:'SAP IBP key figure mismatch',system:'SAP IBP',type:'Data issue',area:'Statistical forecasting',issue:'Incorrect value'},
 {id:'o9',name:'o9 measure discrepancy',system:'o9 Solutions',type:'Bug',area:'Statistical forecasting',issue:'Incorrect value'},
 {id:'excel',name:'Excel formula or source data',system:'Excel / other',type:'Data issue',area:'Reports & workbooks',issue:'Incorrect value'}
];
function localDate(d=new Date()){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function plusDays(d,n){let v=new Date(d+'T12:00:00');v.setDate(v.getDate()+n);return localDate(v)}
function month(d=new Date()){return localDate(d).slice(0,7)}
function active(t){return !['Closed','Cancelled'].includes(t.status)}
const priority={Critical:0,High:1,Medium:2,Low:3};
function day(tickets,today=localDate()){
 let queue=tickets.filter(active),next=plusDays(today,7);
 const rank=t=>t.data.due&&t.data.due<today?0:t.status==='Awaiting confirmation'?1:t.data.priority==='Critical'?2:t.data.due&&t.data.due<=next?3:4;
 const sorted=[...queue].sort((a,b)=>rank(a)-rank(b)||(priority[a.data.priority]??4)-(priority[b.data.priority]??4)||(a.data.due||'9999').localeCompare(b.data.due||'9999'));
 return {queue:sorted,overdue:queue.filter(t=>t.data.due&&t.data.due<today),upcoming:queue.filter(t=>t.data.due&&t.data.due>=today&&t.data.due<=next),critical:queue.filter(t=>t.data.priority==='Critical'),review:queue.filter(t=>t.status==='Awaiting confirmation')};
}
const norm=s=>String(s??'').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function related(query,tickets,knowledge=[],omit=''){
 let q=norm(query.title),sku=norm(query.sku),area=query.area,words=new Set(q.split(' ').filter(w=>w.length>2&&!['the','and','for','with','not'].includes(w)));
 if(q.length<4&&!sku)return [];
 const score=(title,a,s)=>{let text=norm(title),tokens=new Set(text.split(' ')),overlap=[...words].filter(w=>tokens.has(w)).length;return (q.length>=4&&q===text?10:0)+(words.size>=2&&overlap>=2&&overlap/words.size>=0.6?4:0)+(sku&&norm(s)===sku&&area===a?5:0)+(area&&a===area&&overlap>=1?2:0)};
 return [...tickets.filter(t=>t.key!==omit).map(t=>({kind:'ticket',key:t.key,id:t.id,title:t.data.title,area:t.data.area,status:t.status,score:score(t.data.title,t.data.area,t.data.sku)})),...knowledge.map(k=>({kind:'knowledge',id:k.id,title:k.title,area:k.area,status:'Published solution',score:score(k.title,k.area,'')}))].filter(x=>x.score>=4).sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)).slice(0,6);
}
function validPeriod(s){if(!/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(s)||+s.slice(0,4)<1900)return false;if(s.length===7)return true;let d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s}
function numeric(s){let v=String(s??'').trim();if(v==='')return {missing:true,value:null};if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v))return {invalid:true,value:null};let n=Number(v);return Number.isFinite(n)&&Math.abs(n)<=1e15?{value:n}:{invalid:true,value:null}}
function forecast(rows,{variance=30,spike=50}={}){
 if(!Number.isFinite(variance)||variance<0||variance>10000||!Number.isFinite(spike)||spike<0||spike>10000)throw Error('Enter thresholds from 0 to 10,000%.');
 if(!rows.length||rows.length>10000)throw Error('Use 1–10,000 data rows.');
 let groups=new Map(),result=[],seen=new Map(),units=new Set(),grain=new Set();
 for(let i=0;i<rows.length;i++){
  let x=rows[i],r={row:Number.isSafeInteger(x._sourceRow)&&x._sourceRow>=2?x._sourceRow:i+2,sku:String(x.sku??'').trim(),period:String(x.period??'').trim(),region:String(x.region??'').trim(),unit:String(x.unit??'').trim().toUpperCase(),actual:numeric(x.actual),forecast:numeric(x.forecast),flags:[],delta:null,errorPercent:null};
  if(r.unit)units.add(r.unit);
  if(!r.sku||r.sku.length>150||!validPeriod(r.period)||r.region.length>150)r.flags.push('Invalid SKU, region or period');
  if(r.actual.missing)r.flags.push('Missing actual');else if(r.actual.invalid)r.flags.push('Invalid actual');else if(r.actual.value<0)r.flags.push('Negative actual');
  if(r.forecast.missing)r.flags.push('Missing forecast');else if(r.forecast.invalid||r.forecast.value<0)r.flags.push('Invalid forecast');
  if(validPeriod(r.period))grain.add(r.period.length);
  if(r.sku&&validPeriod(r.period)){
    let key=JSON.stringify([r.sku,r.region,r.period]);
    if(seen.has(key)){r.flags.push('Duplicate SKU / region / period');let first=seen.get(key);if(!first.flags.includes('Duplicate SKU / region / period'))first.flags.push('Duplicate SKU / region / period')}
    else seen.set(key,r);
  }
  result.push(r);
 }
 if(grain.size>1)throw Error('Use either daily or monthly periods, not both in the same analysis.');
 if(units.size>1||(units.size===1&&result.some(r=>!r.unit)))throw Error('Use one consistent unit of measure across all rows (or omit the unit column).');
 let comparable=0,absErr=0,sumAbs=0,signed=0,mae=0;
 for(const r of result){
  const baseInvalid=r.flags.some(f=>/Invalid SKU|Duplicate/.test(f)),a=r.actual.value,f=r.forecast.value,validA=!r.actual.missing&&!r.actual.invalid&&a>=0,validF=!r.forecast.missing&&!r.forecast.invalid&&f>=0;
  if(!baseInvalid&&validA){let g=JSON.stringify([r.sku,r.region]);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(r)}
  if(!baseInvalid&&validA&&validF){r.delta=f-a;absErr+=Math.abs(r.delta);sumAbs+=Math.abs(a);signed+=r.delta;mae+=Math.abs(r.delta);comparable++;if(a===0&&f>0)r.flags.push('Forecast with zero actual');else if(a>0){r.errorPercent=100*Math.abs(r.delta)/a;if(r.errorPercent>variance)r.flags.push('Forecast deviation')}}
 }
 for(const group of groups.values()){
  group.sort((a,b)=>a.period.localeCompare(b.period));let prev=null;
  for(const r of group){if(prev&&prev.period.length===r.period.length){let a=prev.actual.value,b=r.actual.value;if(a===0&&b>0)r.flags.push('Demand resumed from zero');else if(a>0&&100*Math.abs(b-a)/a>spike)r.flags.push(b>a?'Demand spike':'Demand drop')}prev=r}
 }
 const wmape=sumAbs?100*absErr/sumAbs:null;
 return {rows:result,comparable,excluded:result.length-comparable,wmape,bias:sumAbs?100*signed/sumAbs:null,accuracy:wmape===null?null:100-wmape,mae:comparable?mae/comparable:null,exceptions:result.filter(r=>r.flags.length),unit:[...units][0]||'units'};
}
function impact(planned,observed,price){
 let p=numeric(planned),a=numeric(observed),v=numeric(price);
 if([p,a,v].some(x=>x.missing||x.invalid||x.value<0))throw Error('Enter nonnegative planned volume, observed volume and unit price.');
 let gap=p.value-a.value,amount=Math.abs(gap)*v.value;if(!Number.isFinite(amount)||amount>1e24)throw Error('Impact exceeds the supported range.');
 return {gap,absolute:Math.abs(gap),amount,percent:p.value?100*gap/p.value:null}
}
return {cycle,templates,localDate,plusDays,month,active,day,related,forecast,impact,validPeriod,numeric};
})();
