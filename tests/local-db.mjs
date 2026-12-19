import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function localDB(){
 const c=new DatabaseSync(':memory:');c.exec('PRAGMA foreign_keys=ON;'+readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
 let busy=Promise.resolve();
 function query(q,p=[]){const params=[];q=q.replace(/\$(\d+)/g,(_,i)=>{params.push(p[Number(i)-1]);return '?'});const stmt=c.prepare(q);if(/^\s*SELECT/i.test(q)||/\bRETURNING\b/i.test(q))return {rows:stmt.all(...params)};return {rows:[],rowCount:stmt.run(...params).changes}}
 return {query:async(q,p)=>query(q,p),transaction:fn=>{const run=busy.then(async()=>{c.exec('BEGIN');try{let r=await fn({query});c.exec('COMMIT');return r}catch(e){c.exec('ROLLBACK');throw e}});busy=run.catch(()=>{});return run}}
}
