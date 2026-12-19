'use strict';
let cycleMonth=DP.month(),cycleDone=[],cycleLoaded=false,toolTab='forecast',diagnosticResult=null,diagnosticText='',impactResult=null,forecastThreshold=30,spikeThreshold=50,forecastNotice='',knowledgeQuery='';
const fmt=(n,digits=1)=>n===null||n===undefined?'—':Number(n).toLocaleString(undefined,{maximumFractionDigits:digits});
function resetPlannerState(){cycleMonth=DP.month();cycleDone=[];cycleLoaded=false;toolTab='forecast';diagnosticResult=null;diagnosticText='';impactResult=null;forecastThreshold=30;spikeThreshold=50;forecastNotice='';knowledgeQuery=''}
async function loadCycle(id,e){let m=cycleMonth,value=await rpc('cycle',{p_id:id,p_month:m+'-01'});if(e===epoch&&project?.id===id&&cycleMonth===m){cycleDone=Array.isArray(value)?value:[];cycleLoaded=true}}
async function reloadCycle(){if(!project)return;let id=project.id,e=epoch;try{await loadCycle(id,e);if(project?.id===id&&e===epoch&&view==='day')renderDay()}catch(err){if(project?.id===id&&e===epoch){cycleLoaded=false;if(view==='day')renderDay();fail(err)}}}
function quickTicket(templateId='',prefill={}){let t=DP.templates.find(x=>x.id===templateId);formTicket(null,{...(t?{type:t.type,area:t.area,issue:t.issue||''}:{}),...prefill},templateId)}
function quickTemplates(){let preferred=['forecast','history','integration','npi','pipo'];let system=DP.templates.find(t=>t.system===project?.app);if(system)preferred.push(system.id);return '<div class="quick-buttons">'+preferred.map(id=>{let t=DP.templates.find(x=>x.id===id);return btn(t.name,'quick','secondary',id)}).join('')+'</div>'}
function dayTicket(t){
 let today=DP.localDate(),due=t.data.due,over=due&&due<today;
 return '<div class="day-ticket"><div><button class="linkbtn ticket-title" data-action="detail" data-key="'+esc(t.key)+'">'+esc(t.data.title)+'</button><small>'+esc(t.id+' · '+t.data.area+(t.data.sku?' · '+t.data.sku:''))+'</small></div><div class="day-tags"><span class="priority-pill '+(t.data.priority==='Critical'||over?'urgent':'')+'">'+esc(t.data.priority||'')+'</span><small>'+esc(over?'Overdue '+due:due?'Due '+due:t.status)+'</small></div></div>'
}
function renderDay(){
 let d=DP.day(tickets),today=DP.localDate(),up=project.calendar.filter(m=>m.due>=today&&m.due<=DP.plusDays(today,7)).sort((a,b)=>a.due.localeCompare(b.due));
 let progress=cycleDone.length,canCycle=cycleLoaded;
 $('content').innerHTML=head('My Day','Your authorized planning queue, deadlines and monthly cycle.',btn('New ticket','new','primary')+btn('Refresh','refresh')+btn('Analytics','go','secondary','dashboard'))+
 '<div class="stats day-stats">'+[['Overdue',d.overdue.length,'overdue'],['Due in 7 days',d.upcoming.length,'upcoming'],['Critical',d.critical.length,'critical'],['Awaiting confirmation',d.review.length,'review']].map(([n,count,key])=>'<button class="stat day-stat" data-action="dayFilter" data-key="'+key+'"><small>'+esc(n)+'</small><strong>'+count+'</strong></button>').join('')+'</div>'+
 '<div class="panel"><h2>Quick ticket</h2><p>Select a template to prefill common planning fields.</p>'+quickTemplates()+'</div>'+
 '<div class="day-layout"><section class="panel"><div class="section-heading"><h2>Priority queue</h2>'+btn('All tickets','go','secondary','tickets')+'</div>'+(d.queue.length?d.queue.slice(0,10).map(dayTicket).join(''):'<p>You have no active tickets in your authorized queue.</p>')+'</section>'+
 '<section class="panel cycle-panel"><div class="section-heading"><h2>My planning cycle</h2><input id="cycleMonth" type="month" min="2000-01" max="2100-12" aria-label="Cycle month" value="'+esc(cycleMonth)+'"></div>'+
 (canCycle?'<div class="cycle-progress"><progress max="'+DP.cycle.length+'" value="'+progress+'"></progress><small>'+progress+' / '+DP.cycle.length+' complete</small></div><div class="cycle-list">'+DP.cycle.map(([key,n])=>'<label><input type="checkbox" data-cycle="'+key+'" '+(cycleDone.includes(key)?'checked':'')+'><span>'+esc(n)+'</span></label>').join('')+'</div>':'<p>Checklist unavailable or loading. '+btn('Load checklist','loadCycle')+'</p>')+'</section></div>'+
 '<section class="panel"><div class="section-heading"><h2>Upcoming planning milestones</h2>'+btn('Planning Hub','go','secondary','calendar')+'</div>'+(up.length?up.map(m=>'<div class="list-row"><b>'+esc(m.title)+'</b><span>'+esc(m.due)+'</span></div>').join(''):'<p>No project milestones in the next seven days.</p>')+'</section>';
 $('cycleMonth').onchange=e=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))return;cycleMonth=e.target.value;cycleDone=[];cycleLoaded=false;renderDay();reloadCycle()}
 $('content').querySelectorAll('[data-cycle]').forEach(c=>{
   c.onchange=()=>{if(loading){renderDay();return}let desired=c.checked,task=c.dataset.cycle,id=project.id,e=epoch,m=cycleMonth;
    $('content').querySelectorAll('[data-cycle]').forEach(x=>x.disabled=true);
    busy(async()=>{try{await rpc('cycle_toggle',{p_id:id,p_month:m+'-01',p_task:task,p_done:desired});
      if(e===epoch&&project?.id===id&&cycleMonth===m){cycleDone=desired?[...new Set([...cycleDone,task])]:cycleDone.filter(x=>x!==task)}
    }finally{if(e===epoch&&project?.id===id&&view==='day')renderDay()}}).catch(fail)
   }
 })

}
function relatedUI(t,editing=false){
 let box=$('relatedBox');if(!box)return;
 let found=DP.related(t,tickets,project?.knowledge||[],editing?edit?.key:'');
 box.innerHTML=found.length?'<div class="related"><b>Possibly related issues</b><p>Check these suggestions before creating another ticket. You can still continue.</p>'+found.map(x=>'<div class="list-row"><span>'+esc(x.id+' · '+x.title)+'</span><small>'+esc(x.status)+'</small>'+btn(x.kind==='ticket'?'Open':'Knowledge base',x.kind==='ticket'?'relatedDetail':'relatedKnowledge','secondary',x.key||x.title)+'</div>').join('')+'</div>':'';
}
function renderTools(tab=toolTab){
 toolTab=['forecast','impact','lifecycle'].includes(tab)?tab:'forecast';
 $('content').innerHTML=head('Forecast Doctor','Diagnose forecast issues, investigate causes and take action.')+
 '<div class="tool-tabs" role="group" aria-label="Planning tools">'+[['forecast','Forecast diagnostics'],['impact','Business impact'],['lifecycle','NPI & PIPO']].map(([id,n])=>'<button class="secondary '+(id===toolTab?'tool-active':'')+'" data-action="toolTab" data-key="'+id+'" aria-pressed="'+(id===toolTab)+'">'+esc(n)+'</button>').join('')+'</div><div id="toolBody"></div>';
 ({forecast:renderForecast,impact:renderImpact,lifecycle:renderLifecycle})[toolTab]();
}
const FORECAST_HEADERS=['sku','period','actual','forecast','region','unit'];
const exampleForecast=[{sku:'SKU-1001',period:'2026-10',actual:100,forecast:110,region:'EMEA',unit:'Cases'},{sku:'SKU-1001',period:'2026-11',actual:180,forecast:115,region:'EMEA',unit:'Cases'},{sku:'SKU-1002',period:'2026-10',actual:50,forecast:'',region:'EMEA',unit:'Cases'}];
function analyzeText(text,variance,spike){
 let rows=parseCSV(text),h=rows.shift()?.map(x=>x.trim().toLowerCase());if(!h||new Set(h).size!==h.length||!['sku','period','actual','forecast'].every(k=>h.includes(k))||!h.every(k=>FORECAST_HEADERS.includes(k)))throw Error('Use header: sku,period,actual,forecast,region,unit. Region and unit are optional.');
 let entries=rows.map((r,i)=>({r,i})).filter(({r})=>r.some(v=>v.trim())).map(({r,i})=>{if(r.length!==h.length)throw Error('Column mismatch on row '+(i+2));return {...Object.fromEntries(h.map((k,j)=>[k,r[j]])),_sourceRow:i+2}});
 return DP.forecast(entries,{variance,spike});
}
function renderForecast(){
 $('toolBody').innerHTML='<section class="panel"><div class="section-heading"><h2>Forecast accuracy &amp; exceptions</h2><div class="actions">'+btn('CSV template','forecastTemplate')+btn('Try sample','forecastSample')+'</div></div><p>Upload an Excel-exported CSV or paste rows. Use one comparable unit and unique SKU, region and period combinations. Use either monthly (YYYY-MM) or daily (YYYY-MM-DD) ISO periods, not both. Your input stays in this page unless you create a ticket.</p><form id="forecastForm"><div class="forecast-input"><label>Upload CSV (up to 10,000 rows)<input id="forecastFile" type="file" accept=".csv,text/csv"></label><label>CSV data<textarea id="forecastText" rows="6" placeholder="sku,period,actual,forecast,region,unit" required>'+esc(diagnosticText)+'</textarea></label><div class="form-grid"><label>Deviation threshold (%)<input name="variance" type="number" min="0" max="10000" step="any" value="'+esc(forecastThreshold)+'" required></label><label>Demand change threshold (%)<input name="spike" type="number" min="0" max="10000" step="any" value="'+esc(spikeThreshold)+'" required></label></div><div class="actions"><button class="primary">Analyze forecast</button>'+btn('Clear data','forecastClear')+'</div></div></form><p id="forecastNotice" role="status">'+esc(forecastNotice)+'</p></section><div id="forecastResult"></div>';
 $('forecastFile').onchange=async e=>{let f=e.target.files[0],id=project?.id,ex=epoch;if(!f)return;try{if(f.size>2000000)throw Error('CSV must be under 2 MB.');let text=await f.text();if(ex!==epoch||project?.id!==id||view!=='tools'||toolTab!=='forecast')return;$('forecastText').value=text;diagnosticText=text;diagnosticResult=null;$('forecastResult').innerHTML='';$('forecastNotice').textContent='File loaded. Select Analyze forecast.'}catch(err){fail(err)}};
 function invalidateForecast(){diagnosticResult=null;forecastNotice='';$('forecastResult').innerHTML='';$('forecastNotice').textContent=''}
 $('forecastText').oninput=e=>{diagnosticText=e.target.value;invalidateForecast()};
 $('forecastForm').elements.variance.oninput=e=>{forecastThreshold=e.target.value;invalidateForecast()};
 $('forecastForm').elements.spike.oninput=e=>{spikeThreshold=e.target.value;invalidateForecast()};
 $('forecastForm').onsubmit=e=>{e.preventDefault();try{diagnosticText=$('forecastText').value;if(diagnosticText.length>2000000)throw Error('CSV must be under 2 MB.');forecastThreshold=Number(e.target.elements.variance.value);spikeThreshold=Number(e.target.elements.spike.value);diagnosticResult=analyzeText(diagnosticText,forecastThreshold,spikeThreshold);forecastNotice='';$('forecastNotice').textContent='';renderForecastResults()}catch(err){diagnosticResult=null;$('forecastResult').innerHTML='';$('forecastNotice').textContent=err.message||'Unable to analyze data.';forecastNotice=$('forecastNotice').textContent}};
 renderForecastResults()
}
function renderForecastResults(){
 if(!$('forecastResult'))return;let r=diagnosticResult;if(!r){$('forecastResult').innerHTML='';return}
 const pct=x=>x===null?'N/A':fmt(x)+'%';
 $('forecastResult').innerHTML='<div class="stats">'+stat('WMAPE',pct(r.wmape))+stat('Forecast bias',pct(r.bias))+stat('Accuracy (100 − WMAPE)',pct(r.accuracy))+stat('Exception rows',r.exceptions.length)+'</div><section class="panel"><div class="section-heading"><h2>Exception register</h2><p>Review missing data and duplicate keys first; then check history, promotions, lifecycle and model assumptions. These are investigation suggestions, not confirmed causes.</p>'+btn('Export exceptions','forecastExport')+'</div><p>'+r.comparable+' comparable rows · '+r.excluded+' excluded from metrics · '+esc(r.unit)+'. Positive bias = overforecast; negative bias = underforecast. Zero total actual volume makes percentage metrics undefined. Accuracy may be negative when WMAPE exceeds 100%. Demand change compares consecutive observed records, not necessarily adjacent time buckets.</p>'+
 (r.exceptions.length?'<div class="table-wrap"><table><thead><tr><th>SKU</th><th>Period</th><th>Region</th><th>Actual</th><th>Forecast</th><th>Exception</th><th>Action</th></tr></thead><tbody>'+r.exceptions.slice(0,200).map((x,i)=>'<tr><td>'+esc(x.sku||'—')+'</td><td>'+esc(x.period||'—')+'</td><td>'+esc(x.region||'—')+'</td><td>'+esc(fmt(x.actual.value,3))+'</td><td>'+esc(fmt(x.forecast.value,3))+'</td><td class="wrap-cell">'+esc(x.flags.join('; '))+'</td><td>'+btn('Raise ticket','forecastTicket','secondary',String(i))+'</td></tr>').join('')+'</tbody></table></div>'+(r.exceptions.length>200?'<p>Showing first 200 exceptions. Export all exception rows.</p>':''):'<p>No exceptions detected at these thresholds.</p>')+'</section>';
}
function forecastToTicket(i){let x=diagnosticResult?.exceptions[Number(i)];if(!x)return;quickTicket('forecast',{type:x.flags.some(f=>/Missing|Invalid|Duplicate/.test(f))?'Data issue':'Bug',area:x.flags.some(f=>/Missing actual|Invalid actual|Negative actual/.test(f))?'Sales history':'Statistical forecasting',title:('Forecast exception: '+(x.sku||'row '+x.row)+' '+(x.period||'')).slice(0,180),description:'Detected exception: '+x.flags.join('; ')+'. Actual: '+(x.actual.value??'missing')+'; forecast: '+(x.forecast.value??'missing')+'. Review source data and business assumptions.',sku:x.sku.slice(0,500),period:x.period.slice(0,500),actual:String(x.actual.value??''),expectedValue:String(x.forecast.value??''),region:C.region.includes(x.region)?x.region:''})}
function exportForecast(){if(!diagnosticResult)return;let rows=diagnosticResult.exceptions.map(x=>({sku:x.sku,period:x.period,region:x.region,actual:x.actual.value??'',forecast:x.forecast.value??'',exception:x.flags.join('; '),source_row:x.row}));download('MyDPYojana-forecast-exceptions.csv',csv(rows,['sku','period','region','actual','forecast','exception','source_row']))}
function renderImpact(){
 $('toolBody').innerHTML='<section class="panel"><h2>Volume and revenue exposure</h2><p>Estimate the magnitude of a planning gap. This is not a calculation of realized lost sales, margin or profit.</p><form id="impactForm" class="form-grid"><label>Planned volume<input name="planned" type="number" min="0" step="any" required value="'+esc(impactResult?.planned??'')+'"></label><label>Observed / revised volume<input name="observed" type="number" min="0" step="any" required value="'+esc(impactResult?.observed??'')+'"></label><label>Value per unit<input name="price" type="number" min="0" step="any" required value="'+esc(impactResult?.price??'')+'"></label><label>Currency<select name="currency">'+opts(['INR','USD','EUR','GBP','Other'],impactResult?.currency||'INR')+'</select></label><button class="primary">Calculate impact</button></form></section><div id="impactOutput"></div>';
 $('impactForm').oninput=()=>{impactResult=null;$('impactOutput').innerHTML=''};
 $('impactForm').onsubmit=e=>{e.preventDefault();let data=Object.fromEntries(new FormData(e.target));try{impactResult={...DP.impact(data.planned,data.observed,data.price),...data};renderImpactResult()}catch(err){impactResult=null;$('impactOutput').innerHTML='';fail(err)}};
 renderImpactResult()
}
function renderImpactResult(){if(!impactResult)return;let r=impactResult;$('impactOutput').innerHTML='<div class="stats">'+stat('Planned − observed',fmt(r.gap,3))+stat('Absolute volume gap',fmt(r.absolute,3))+stat('Estimated exposure',r.currency+' '+fmt(r.amount,2))+stat('Gap / planned',r.percent===null?'N/A':fmt(r.percent)+'%')+'</div><section class="panel"><p>Exposure = absolute volume gap × entered unit value. Review the commercial assumptions before reporting an impact.</p>'+btn('Create impact ticket','impactTicket','primary')+'</section>'}
function renderLifecycle(){
 let rows=tickets.filter(t=>['NPI / launch','PIPO / discontinuation','Product substitution','Realignment & history transfer'].includes(t.data.area)).sort((a,b)=>(a.data.launchDate||a.data.phaseoutDate||a.data.due||'9999').localeCompare(b.data.launchDate||b.data.phaseoutDate||b.data.due||'9999'));
 $('toolBody').innerHTML='<section class="panel"><div class="section-heading"><div><h2>NPI, PIPO &amp; realignment tracker</h2><p>Track product lifecycle tickets you can access; dates and SKU relationships come from the ticket planning fields.</p></div><div class="actions">'+btn('New NPI','quick','primary','npi')+btn('New PIPO','quick','secondary','pipo')+btn('History realignment','quick','secondary','realign')+'</div></div>'+(rows.length?'<div class="table-wrap"><table><thead><tr><th>Ticket</th><th>Activity</th><th>Old SKU</th><th>New SKU</th><th>Launch</th><th>Phase-out</th><th>Due</th><th>Status</th></tr></thead><tbody>'+rows.map(t=>'<tr><td>'+btn(t.id,'detail','secondary',t.key)+'</td><td class="wrap-cell">'+esc(t.data.title)+'</td>'+['oldSku','newSku','launchDate','phaseoutDate','due'].map(k=>'<td>'+esc(t.data[k]||'—')+'</td>').join('')+'<td>'+esc(t.status)+'</td></tr>').join('')+'</tbody></table></div>':'<p>No lifecycle tickets yet. Create an NPI or PIPO ticket to start the tracker.</p>')+'</section>'
}
function exportUpdate(){
 const rows=filtered().filter(editable).map(t=>({ticket_key:t.key,version:t.version,...t.data}));
 if(!rows.length){toast('No editable tickets match the current filters.');return}
 if(rows.length>100){toast('Filter to 100 or fewer editable tickets before exporting the update sheet.');return}
 download('MyDPYojana-ticket-updates.csv',csv(rows,['ticket_key','version',...headers]))
}
async function uploadUpdate(file){
 if(!file)return;let id=project?.id,e=epoch;if(file.size>2000000)throw Error('CSV must be under 2 MB.');
 let rows=parseCSV(await file.text());if(e!==epoch||project?.id!==id)return;
 let h=rows.shift()?.map(v=>v.trim());if(!h||new Set(h).size!==h.length||!h.includes('ticket_key')||!h.includes('version')||!h.some(k=>headers.includes(k))||!h.every(k=>headers.includes(k)||k==='ticket_key'||k==='version'))throw Error('Use an exported update sheet, with ticket_key, version and planning field columns only.');
 let data=rows.filter(r=>r.some(v=>v.trim())).map((r,i)=>{if(r.length!==h.length)throw Error('Column mismatch on row '+(i+2));let v=Object.fromEntries(h.map((k,j)=>[k,r[j]]));if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.ticket_key)||!/^\d+$/.test(v.version)||Number(v.version)<1||Number(v.version)>2147483647)throw Error('Invalid key or version on row '+(i+2));return {ticket_id:v.ticket_key,version:Number(v.version),changes:Object.fromEntries(h.filter(k=>headers.includes(k)).map(k=>[k,v[k]]))}});
 if(!data.length||data.length>100)throw Error('Update 1–100 rows per batch.');
 if(!confirm('Apply planning field edits for '+data.length+' rows? Blank included cells clear optional fields. Workflow fields are not changed. The batch will roll back if any row is invalid.'))return;
 let n=await rpc('bulk_update',{p_id:id,p_rows:data});if(e===epoch&&project?.id===id){await refresh();toast(n+' tickets updated. Unchanged rows skipped.')}
}
function renderKnowledgeV8(){
 let q=knowledgeQuery.toLowerCase().trim(),a=project.knowledge.filter(k=>[k.title,k.resolution,k.area,k.id].some(v=>String(v??'').toLowerCase().includes(q)));
 $('content').innerHTML=head('Knowledge Base','Search approved resolutions before raising a repeat issue.')+'<div class="panel"><label for="knowledgeSearch">Search resolutions</label><input id="knowledgeSearch" placeholder="Forecast, SKU, issue or resolution" value="'+esc(knowledgeQuery)+'"><div id="knowledgeResults">'+knowledgeCards(a)+'</div></div>';
 $('knowledgeSearch').oninput=e=>{knowledgeQuery=e.target.value;let q=knowledgeQuery.toLowerCase().trim();$('knowledgeResults').innerHTML=knowledgeCards(project.knowledge.filter(k=>[k.title,k.resolution,k.area,k.id].some(v=>String(v??'').toLowerCase().includes(q))))}
}
function knowledgeCards(a){return a.length?a.map(k=>'<article class="kb"><h3>'+esc(k.title)+'</h3><small>'+esc(k.id+' · '+k.area)+'</small><p>'+esc(k.resolution)+'</p></article>').join(''):'<p>No published resolutions match.</p>'}
function initPlannerUI(){bind('updateFile','change',async e=>{let f=e.target.files[0];e.target.value='';if(f)await busy(()=>uploadUpdate(f))})}
function plannerActions(key){return {
 quick:()=>quickTicket(key),go:()=>{if(key==='tickets')dayFilter='';go(key)},loadCycle:reloadCycle,toolTab:()=>renderTools(key),
 dayFilter:()=>{dayFilter=key;page=1;filter=statusFilter=areaFilter='';go('tickets')},
 relatedDetail:()=>{if($('ticketDialog').open&&!confirm('Leave this unsaved ticket to open the related issue?'))return;if($('ticketDialog').open)$('ticketDialog').close();return detail(key)},
 relatedKnowledge:()=>{if($('ticketDialog').open&&!confirm('Leave this unsaved ticket to open the knowledge base?'))return;if($('ticketDialog').open)$('ticketDialog').close();knowledgeQuery=key;go('knowledge')},
 forecastTemplate:()=>download('MyDPYojana-forecast-template.csv',csv([],FORECAST_HEADERS)),
 forecastSample:()=>{diagnosticText=csv(exampleForecast,FORECAST_HEADERS);forecastThreshold=forecastThreshold!==''&&Number.isFinite(Number(forecastThreshold))?Number(forecastThreshold):30;spikeThreshold=spikeThreshold!==''&&Number.isFinite(Number(spikeThreshold))?Number(spikeThreshold):50;diagnosticResult=analyzeText(diagnosticText,forecastThreshold,spikeThreshold);forecastNotice='Sample data analyzed. Replace it with your own CSV.';renderForecast()},
 forecastClear:()=>{diagnosticText='';diagnosticResult=null;forecastNotice='';renderForecast()},
 forecastExport:exportForecast,forecastTicket:()=>forecastToTicket(key),
 impactTicket:()=>{if(!impactResult)return;let r=impactResult;quickTicket('forecast',{title:'Demand planning volume gap',description:'Planned: '+r.planned+'; observed / revised: '+r.observed+'; unit value: '+r.price+' '+r.currency+'. Absolute gap: '+fmt(r.absolute,3)+'; estimated revenue exposure: '+r.currency+' '+fmt(r.amount,2)+' (not actual lost sales).',actual:r.observed,expectedValue:r.planned})},
 updateExport:exportUpdate,updateImport:()=>$('updateFile').click(),
 clearDayFilter:()=>{dayFilter='';page=1;renderTickets()}
}}
