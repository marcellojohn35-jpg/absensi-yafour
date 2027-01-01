import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../worker/api.mjs';
const sqlite=new DatabaseSync(':memory:');
for(const m of readdirSync('drizzle').filter(m=>m.endsWith('.sql')).sort()){
 if(m==='0004_p0.sql')sqlite.prepare('INSERT INTO attendance VALUES (?,?,?,?)').run(2,'2020-01-01','06:00:00','Hadir');
 sqlite.exec(readFileSync('drizzle/'+m,'utf8'))
}
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM students').get().n,458);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM attendance WHERE day='2020-01-01'").get().n,1);
assert.equal(sqlite.prepare('SELECT COUNT(DISTINCT token) n FROM students').get().n,458);
const env={YAF_BOOTSTRAP_PASSWORD:'Synthetic-bootstrap-test-only-29!',DB:{prepare(sql){let values=[];const q={bind(...v){values=v;return q},async all(){return {results:sqlite.prepare(sql).all(...values)}},async first(){return sqlite.prepare(sql).get(...values)||null},async run(){return {meta:sqlite.prepare(sql).run(...values)}}};return q}}};
const request=(path,body,cookie='',owner='audit-owner',origin='https://test.example')=>new Request('https://test.example'+path,{method:body===undefined?'GET':'POST',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...(cookie?{cookie}:{}),...(body!==undefined?{origin,'content-type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
const call=(path,body,cookie,owner,origin)=>api(request(path,body,cookie,owner,origin),env);
const login=async(id,password,role,owner='audit-owner')=>{const r=await call('/api/login',{id,password,role},'',owner);assert.equal(r.status,200);return r.headers.get('Set-Cookie').split(';')[0]};
const status=async(path,body,cookie,want,owner,origin)=>{const r=await call(path,body,cookie,owner,origin);assert.equal(r.status,want,await r.clone().text());return r};
const get=async(path,cookie)=>await (await status(path,undefined,cookie,200)).json();
const change=async(cookie,current,password)=>await status('/api/password',{current,password},cookie,200);
try{
 await status('/api/state',undefined,'',401,'');await status('/api/login',{id:'admin-demo',password:'incorrect',role:'admin'},'',401);
 for(const role of ['student','guru','parent',undefined,'invalid']){
  const r=await status('/api/login',{id:'admin-demo',password:env.YAF_BOOTSTRAP_PASSWORD,role},'',401,'bootstrap-mismatch-'+role);
  assert.equal(r.headers.get('set-cookie'),null);
 }
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM accounts').get().n,0);
 const admin=await login('admin-demo',env.YAF_BOOTSTRAP_PASSWORD,'admin');
 await status('/api/cards',undefined,admin,403);await change(admin,env.YAF_BOOTSTRAP_PASSWORD,'Synthetic-admin-changed-03!');
 await status('/api/state',undefined,admin,401,'other-owner');
 await status('/api/admin/schedule',{weekday:1,enabled:true,cutoff:'07:00'},admin,403,'audit-owner','https://other.example');
 assert.ok(!(await get('/api/state',admin)).students.some(s=>'token'in s));
 const cards=(await get('/api/cards',admin)).cards;assert.equal(cards.length,458);
 assert.ok(cards.every(s=>/^YF-[a-f0-9]{48}$/.test(s.token)));
 await status('/api/scan',{token:'YF-DEMO-02'},admin,400);
 // Change schedule for each possible day to make the fixture independent of the test date.
 for(let i=0;i<7;i++)await status('/api/admin/schedule',{weekday:i,enabled:false,cutoff:'07:00'},admin,200);
 await status('/api/scan',{token:cards[0].token},admin,409);
 for(let i=0;i<7;i++)await status('/api/admin/schedule',{weekday:i,enabled:true,cutoff:'00:00'},admin,200);
 await status('/api/admin/schedule',{weekday:1,enabled:true,cutoff:'25:00'},admin,400);
 const roleCookies={};
 for(const [role,id,studentId] of [['student','0000000002',2],['parent','parent-test',2],['guru','teacher-test',null]]){
  const created=await (await status('/api/admin/account',{id,role,studentId},admin,201)).json();assert.equal(created.temporaryPassword,'12345678');
  if(role==='student')await status('/api/admin/account',{id:'duplicate-student',role,studentId},admin,409);
  for(const wrongRole of ['student','guru','parent','admin'].filter(r=>r!==role)){
   const r=await status('/api/login',{id,password:created.temporaryPassword,role:wrongRole},'',401,'wrong-portal-'+role+'-'+wrongRole);
   assert.equal(r.headers.get('set-cookie'),null);
  }
  const c=await login(id,created.temporaryPassword,role);
  await status('/api/scan',{token:cards[0].token},c,403);
  await change(c,created.temporaryPassword,'Synthetic-'+role+'-changed-123!');
  roleCookies[role]=c;
 }
 for(const role of ['student','guru','parent']){
  const r=await status('/api/login',{id:'admin-demo',password:'Synthetic-admin-changed-03!',role},'',401,'admin-mismatch-'+role);
  assert.equal(r.headers.get('set-cookie'),null);
 }
 console.log('PASS role portals: 4 correct logins, 12 mismatched role rejections, missing/invalid role, bootstrap remains admin-only, no cookies on rejection');
 const {student,parent,guru}=roleCookies;
 assert.deepEqual((await get('/api/cards',student)).cards.map(s=>s.id),[2]);
 await status('/api/cards',undefined,parent,403);await status('/api/cards',undefined,guru,403);
 await status('/api/admin/student',{name:'Synthetic',kelas:'X-1'},guru,403);
 assert.ok(!(await get('/api/state',guru)).students.some(s=>'token'in s));
 await status('/api/scan',{token:cards[1].token},student,403);
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
env.YAF_VAPID_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey));
const endpoint='https://fcm.googleapis.com/fcm/send/synthetic-test';
await status('/api/push/register',{endpoint},parent,200);
await status('/api/push/register',{endpoint},student,403);
const tasks=[];let sent=0;const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{sent++;return new Response(null,{status:201})};
let results;
try{
const context={waitUntil(p){tasks.push(p)}};
results=await Promise.all([api(request('/api/scan',{token:cards[1].token},guru),env,context),api(request('/api/scan',{token:cards[1].token},guru),env,context)]);
await Promise.all(tasks);assert.equal(sent,1);
}finally{globalThis.fetch=oldFetch;delete env.YAF_VAPID_JWK}

 assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
 assert.equal((await results.find(r=>r.status===201).json()).record.status,'Terlambat');
 assert.deepEqual((await get('/api/state',parent)).records.map(r=>r.id),[2]);
 assert.deepEqual((await get('/api/state',parent)).students.map(s=>s.id),[2]);
 const today=(await get('/api/state',admin)).day;
 const reportPath='/api/admin/report?date='+today;
 for(const c of [student,parent,guru]){
  await status(reportPath,undefined,c,403);
  await status('/api/admin/correction',{id:2,date:today,status:'Izin',reason:'Synthetic test'},c,403);
  await status('/api/admin/holiday',{date:today,closed:true,reason:'Synthetic test'},c,403);
 }
 await status('/api/admin/report?date=2026-02-30',undefined,admin,400);
 await status('/api/admin/correction',{id:2,date:today,status:'Hadir',reason:'Synthetic test',time:'25:00'},admin,400);
 await status('/api/admin/correction',{id:2,date:today,status:'Izin',reason:''},admin,400);
 await status('/api/admin/correction',{id:2,date:today,status:'Izin',reason:'Synthetic correction'},admin,201);
 const corrected=(await get('/api/state',parent)).records.find(r=>r.date===today);
 assert.equal(corrected.status,'Izin');assert.equal(corrected.time,'');assert.ok(!('reason' in corrected));
 const report=await get(reportPath,admin);
 assert.equal(report.records.find(r=>r.id===2).status,'Izin');
 assert.equal(report.scans.find(r=>r.studentId===2).status,'Terlambat');
 assert.equal(report.changes[0].actor,'admin-demo');
 await status('/api/admin/correction',{id:2,date:today,status:'Hadir',time:'06:45',reason:'Synthetic verified'},admin,201);
 assert.equal((await get(reportPath,admin)).changes.length,2);
 assert.equal((await get('/api/state',student)).records.find(r=>r.date===today).time,'06:45:00');
 await status('/api/scan',{token:cards[1].token},guru,409);
 await status('/api/admin/holiday',{date:today,closed:true,reason:'Synthetic holiday'},admin,201);
 await status('/api/scan',{token:cards[2].token},guru,409);
 assert.equal((await get('/api/admin/holidays',admin)).holidays[0].day,today);
 await status('/api/admin/holiday',{date:today,closed:false,reason:'Synthetic reopened'},admin,201);
 assert.equal((await get('/api/admin/holidays',admin)).holidays.length,0);
 assert.equal((await get(reportPath,admin)).holidayHistory.length,2);
 const old=(await get('/api/admin/report?date=2020-01-01',admin)).records.find(r=>r.id===2);
 assert.equal(old.status,'Hadir');
 console.log('PASS V0.9: admin-only report/corrections/holidays, input validation, immutable source scans, historical records, parent/student corrected status, audit actor, holiday blocks scans and cancellation');
 await status('/api/admin/card',{id:1,action:'rotate'},admin,200);
 await status('/api/scan',{token:cards[0].token},guru,400);
 const rotated=(await get('/api/cards',admin)).cards.find(x=>x.id===1);assert.notEqual(rotated.token,cards[0].token);
 await status('/api/admin/card',{id:1,action:'disable'},admin,200);await status('/api/scan',{token:rotated.token},guru,400);
 await status('/api/admin/card',{id:1,action:'enable'},admin,200);
 await status('/api/admin/student',{name:'Siswa Demo Tambahan',kelas:'XI-4'},admin,200);
 const allCards=(await get('/api/cards',admin)).cards;assert.equal(allCards.length,459);
 const added=allCards.at(-1);await status('/api/admin/student',{id:added.id,name:'Siswa Demo 459',kelas:'X-2'},admin,200);
 for(const c of allCards)await status('/api/scan',{token:c.token},guru,c.id===2?409:201);
 for(const c of allCards)await status('/api/scan',{token:c.token},guru,409);
 await status('/api/admin/review',{id:'parent-test',status:'revoked'},admin,200);
 await status('/api/state',undefined,parent,401);
 const reset=await (await status('/api/admin/reset',{id:'teacher-test'},admin,200)).json();assert.ok(reset.temporaryPassword);
 await status('/api/state',undefined,guru,401);
 assert.equal((await get('/api/state',admin)).records.length,459);
 console.log('PASS P0: migration/history, 459 DB students, unique random QR, rotation/revocation, 459 scans + duplicates, schedule, RBAC, bootstrap, default password, forced change, parent isolation, session revocation, CSRF');
 const rows=[{code:'demo-1',name:'Fiktif Impor A',kelas:'XI-4'},{code:'demo-2',name:'Fiktif Impor B',kelas:'XI-4'}];
 await status('/api/admin/import',{rows:[rows[0],rows[0]]},admin,400);
 assert.deepEqual(await (await status('/api/admin/import',{rows},admin,201)).json(),{added:2,skipped:0});
 assert.deepEqual(await (await status('/api/admin/import',{rows},admin,201)).json(),{added:0,skipped:2});
 await status('/api/admin/import',{rows},student,403);
 assert.ok((await get('/api/state',admin)).students.some(s=>s.studentCode==='demo-1'));
 await status('/api/admin/recovery-code',{current:'wrong'},admin,403);
 const recovery=(await (await status('/api/admin/recovery-code',{current:'Synthetic-admin-changed-03!'},admin,201)).json()).code;
 const nextPassword='Synthetic-admin-recovered-03!';
 const another=await login('admin-demo','Synthetic-admin-changed-03!','admin','audit-owner');
 await status('/api/admin-recovery',{code:'0'.repeat(64),password:nextPassword},'',403);
 await status('/api/admin-recovery',{code:recovery,password:nextPassword},'',200);
 await status('/api/admin-recovery',{code:recovery,password:nextPassword},'',403);
 await status('/api/state',undefined,admin,401);await status('/api/state',undefined,another,401);
 const recovered=await login('admin-demo',nextPassword,'admin','audit-owner');
 assert.equal((await get('/api/state',recovered)).students.length,461);
 console.log('PASS V0.10: CSV import validation/idempotency, admin-only, recovery one-time, session revocation');
 const guardianKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);env.YAF_VAPID_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',guardianKeys.privateKey));
 await status('/api/admin/guardian-code',{studentId:2},'',401);
 const guardianCode=(await (await status('/api/admin/guardian-code',{studentId:2},recovered,201)).json()).code;
 const guardianEndpoint='https://fcm.googleapis.com/fcm/send/guardian-one';
 const device=await (await status('/api/guardian/activate',{code:guardianCode,endpoint:guardianEndpoint,label:'HP Orang Tua'},'',201)).json();
 await status('/api/guardian/activate',{code:guardianCode,endpoint:'https://fcm.googleapis.com/fcm/send/guardian-two',label:'HP Dua'},'',403);
 const secondCode=(await (await status('/api/admin/guardian-code',{studentId:2},recovered,201)).json()).code;
 await status('/api/guardian/activate',{code:secondCode,endpoint:'https://fcm.googleapis.com/fcm/send/guardian-two',label:'HP Dua'},'',201);
 const devices=(await get('/api/admin/guardian-devices',recovered)).devices;assert.equal(devices.length,2);assert.ok(!('endpoint' in devices[0]));
 const savedFetch=globalThis.fetch;globalThis.fetch=async()=>new Response(null,{status:201});try{assert.equal((await (await status('/api/guardian/test',{token:device.token},'',200)).json()).result,'accepted');await status('/api/guardian/test',{token:device.token},'',429)}finally{globalThis.fetch=savedFetch}
 await status('/api/admin/guardian-revoke',{id:devices.find(d=>d.label==='HP Orang Tua').id},recovered,200);await status('/api/guardian/test',{token:device.token},'',403);assert.equal((await get('/api/admin/guardian-devices',recovered)).devices.length,1);
 console.log('PASS guardian activation: one-time code, two devices, test throttle and independent revocation (push mocked)');
}finally{sqlite.close()}
