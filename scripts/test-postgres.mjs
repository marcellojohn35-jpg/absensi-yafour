import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
import {database} from '../postgres/adapter.mjs';
import {api} from '../worker/api.mjs';
const rl=createInterface({input:process.stdin,terminal:false});
let uri;for await(const line of rl){uri=line.trim();break}rl.close();process.stdin.pause();
if(!uri?.startsWith('postgresql://'))throw Error('QA connection required');
const DB=database(uri);
const bootstrap='Synthetic-QA-bootstrap-only-29!',adminPass='Synthetic-QA-admin-changed-29!',resetPass='Synthetic-QA-admin-recovered-29!';
const env={DB,YAF_VERCEL:true,YAF_BOOTSTRAP_PASSWORD:bootstrap};
const call=async(path,body,cookie='',want=200,network='qa-network')=>{
 const r=await api(new Request('https://qa.invalid'+path,{method:body===undefined?'GET':'POST',headers:{'oai-authenticated-user-id':'qa-isolated','x-yafour-rate-key':network,...(cookie?{cookie}:{}),...(body===undefined?{}:{origin:'https://qa.invalid','content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env);
 assert.equal(r.status,want,await r.clone().text());return r
};
const get=async(path,cookie)=>(await call(path,undefined,cookie)).json();
const login=async(id,password,role)=>(await call('/api/login',{id,password,role})).headers.get('set-cookie').split(';')[0];
try{
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM accounts').first()).n,0,'QA DB must be empty');
 assert.equal((await DB.prepare('SELECT count(*) AS n FROM students').first()).n,0,'QA DB must be empty');
 const admin=await login('admin-demo',bootstrap,'admin');
 await call('/api/cards',undefined,admin,403);
 await call('/api/password',{current:bootstrap,password:adminPass},admin);
 const rows=[{code:'qa-001',name:'QA Fiktif A',kelas:'XI-4'},{code:'qa-002',name:'QA Fiktif B',kelas:'XI-4'}];
 await call('/api/admin/import',{rows:[rows[0],rows[0]]},admin,400);
 assert.deepEqual(await (await call('/api/admin/import',{rows},admin,201)).json(),{added:2,skipped:0});
 assert.deepEqual(await (await call('/api/admin/import',{rows},admin,201)).json(),{added:0,skipped:2});
 const state=await get('/api/state',admin);assert.equal(state.students.length,2);assert.equal(state.students[0].studentCode,'qa-001');
 const cards=(await get('/api/cards',admin)).cards;const child=cards[0].id;
 const cookies={};
 for(const [role,id,studentId] of [['student','1234567890',child],['parent','qa-parent',child],['guru','qa-guru',null]]){
   const created=await (await call('/api/admin/account',{role,id,studentId},admin,201)).json();
   await call('/api/login',{id,role,password:created.temporaryPassword},'',403);
   await call('/api/admin/review',{id,status:'active'},admin);
   const c=await login(id,created.temporaryPassword,role);await call('/api/password',{current:created.temporaryPassword,password:'Synthetic-QA-'+role+'-changed!'},c);cookies[role]=c;
 }
 for(const role of ['student','parent','guru'])await call('/api/admin/import',{rows},cookies[role],403);
 assert.deepEqual((await get('/api/state',cookies.student)).students.map(s=>s.id),[child]);
 assert.deepEqual((await get('/api/state',cookies.parent)).students.map(s=>s.id),[child]);
 await call('/api/cards',undefined,cookies.parent,403);await call('/api/cards',undefined,cookies.guru,403);
 await call('/api/scan',{token:cards[0].token},cookies.student,403);
 await call('/api/scan',{token:cards[0].token},cookies.guru,201);
 await call('/api/scan',{token:cards[0].token},cookies.guru,409);
 await call('/api/scan',{token:cards[1].token},cookies.guru,201);
 assert.deepEqual((await get('/api/state',cookies.parent)).records.map(s=>s.id),[child]);
 await call('/api/admin/correction',{id:child,date:state.day,status:'Izin',reason:'QA synthetic'},admin,201);
 assert.equal((await get('/api/admin/report?date='+state.day,admin)).records.find(s=>s.id===child).status,'Izin');
 console.log('PASS PostgreSQL: roles, scope, import, scans and corrections');
 await call('/api/admin/recovery-code',{current:'wrong'},admin,403);
 const code=(await (await call('/api/admin/recovery-code',{current:adminPass},admin,201)).json()).code;
 const second=await login('admin-demo',adminPass,'admin');
 await call('/api/admin-recovery',{code:'0'.repeat(64),password:resetPass},'',403);
 await call('/api/admin-recovery',{code,password:resetPass});
 await call('/api/admin-recovery',{code,password:resetPass},'',403);
 await call('/api/state',undefined,admin,401);await call('/api/state',undefined,second,401);
 await call('/api/login',{id:'admin-demo',role:'admin',password:adminPass},'',401);
 const recovered=await login('admin-demo',resetPass,'admin');assert.equal((await get('/api/state',recovered)).students.length,2);
 console.log('PASS PostgreSQL: recovery, one-time token, session revocation, new password');
}catch(e){console.error('QA FAILED:', e.message.replace(/postgresql:\/\/[^\s]+/g,'[redacted]'));process.exitCode=1}
