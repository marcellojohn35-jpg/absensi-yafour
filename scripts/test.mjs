import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {api} from '../worker/api.mjs';
const dir=mkdtempSync(join(tmpdir(),'yafour-test-'));const file=join(dir,'attendance.sqlite');let sqlite=new DatabaseSync(file);
for(const migration of ['0000_attendance','0001_demo_login','0002_push','0003_expand_roster'])sqlite.exec(readFileSync('drizzle/'+migration+'.sql','utf8'));
const env={DB:{prepare(sql){let values=[];const q={bind(...v){values=v;return q},async all(){return {results:sqlite.prepare(sql).all(...values)}},async first(){return sqlite.prepare(sql).get(...values)||null},async run(){return {meta:sqlite.prepare(sql).run(...values)}}};return q}}};
function req(path,body,cookie='',auth='test-owner',origin='https://demo.example'){return new Request('https://demo.example'+path,{method:body===undefined?'GET':'POST',headers:{...(auth?{'oai-authenticated-user-id':auth}:{}),...(cookie?{cookie}:{}),...(body!==undefined?{origin,'content-type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)})}
const call=(...args)=>api(req(...args),env);
const login=async(id)=>{const r=await call('/api/login',{id,password:'YafourDemo2026!'});assert.equal(r.status,200);return r.headers.get('Set-Cookie').split(';')[0]};
try{
assert.equal((await call('/api/state',undefined,'','')).status,401);
assert.equal((await call('/api/state')).status,401);
assert.equal((await call('/api/login',{id:'admin-demo',password:'wrong'})).status,401);
assert.equal((await call('/api/login',{id:'guru-demo',password:'YafourDemo2026!'})).status,403);
const admin=await login('admin-demo');
assert.equal((await call('/api/state',undefined,admin,'other-owner')).status,401);
assert.equal((await call('/api/scan',{token:'YF-DEMO-02'},admin,'test-owner','https://other.example')).status,403);
assert.equal((await call('/api/scan',{token:'invalid'},admin)).status,400);
const results=await Promise.all([call('/api/scan',{token:'YF-DEMO-02'},admin),call('/api/scan',{token:'YF-DEMO-02'},admin)]);
assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
assert.equal((await call('/api/scan',{token:'YF-DEMO-03'},admin)).status,201);
assert.equal((await call('/api/review',{id:1,decision:'Disetujui'},admin)).status,200);
assert.equal((await call('/api/review',{id:2,decision:'Disetujui'},admin)).status,200);
assert.equal((await call('/api/review',{id:1,decision:'Ditolak'},admin)).status,409);
const teacher=await login('guru-demo'),student=await login('0000000002'),parent=await login('ortu-demo');
assert.equal((await call('/api/review',{id:1,decision:'Disetujui'},teacher)).status,403);
assert.equal((await call('/api/scan',{token:'YF-DEMO-04'},student)).status,403);
assert.equal((await call('/api/scan',{token:'YF-DEMO-04'},parent)).status,403);
sqlite.close();sqlite=new DatabaseSync(file);
const ownerState=await (await call('/api/state',undefined,admin)).json();
const childState=await (await call('/api/state',undefined,student)).json();
const parentState=await (await call('/api/state',undefined,parent)).json();
assert.equal(ownerState.records.length,2);assert.equal(ownerState.approvals[0].status,'Disetujui');
assert.deepEqual(childState.records.map(r=>r.id),[2]);assert.equal(childState.notices.length,0);assert.equal(childState.approvals.length,0);
assert.deepEqual(parentState.records.map(r=>r.id),[2]);assert.equal(parentState.notices.length,1);
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
env.YAF_VAPID_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey));
assert.equal((await call('/api/push-key',undefined,student)).status,403);
assert.equal((await call('/api/push-key',undefined,parent)).status,200);
const endpoint='https://fcm.googleapis.com/fcm/send/demo-test';
assert.equal((await call('/api/push/register',{endpoint},student)).status,403);
assert.equal((await call('/api/push/register',{endpoint:'https://example.com/no'},parent)).status,400);
assert.equal((await call('/api/push/register',{endpoint},parent)).status,200);
assert.equal(sqlite.prepare('SELECT student_id FROM push_subscriptions').get().student_id,2);
// A fresh scan queues a push for the linked child; a duplicate must not queue again.
sqlite.prepare('DELETE FROM attendance WHERE student_id=2').run();
const pending=[];let sends=0;const realFetch=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{assert.equal(url,endpoint);sends++;return new Response(null,{status:201})};
try{
 const ctx={waitUntil(task){pending.push(task)}};
 assert.equal((await api(req('/api/scan',{token:'YF-DEMO-02'},admin),env,ctx)).status,201);
 await Promise.all(pending);assert.equal(sends,1);
 assert.equal((await api(req('/api/scan',{token:'YF-DEMO-02'},admin),env,ctx)).status,409);
 assert.equal(pending.length,1);
 assert.equal(sqlite.prepare('SELECT last_status FROM push_subscriptions').get().last_status,'accepted');
}finally{globalThis.fetch=realFetch}

assert.equal((await call('/api/push/remove',{endpoint},parent)).status,200);
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM push_subscriptions').get().n,0);
assert.equal((await call('/api/logout',{},parent)).status,200);
assert.equal((await call('/api/state',undefined,parent)).status,401);
// Exercise all 458 student tokens through the authenticated API, not direct SQL.
const start=performance.now();
for(let n=1;n<=458;n++){
 const token='YF-DEMO-'+String(n).padStart(2,'0');
 const response=await call('/api/scan',{token},admin);
 assert.equal(response.status,[2,3].includes(n)?409:201);
}
for(let n=1;n<=458;n++)assert.equal((await call('/api/scan',{token:'YF-DEMO-'+String(n).padStart(2,'0')},teacher)).status,409);
assert.equal((await call('/api/scan',{token:'YF-DEMO-459'},admin)).status,400);
assert.equal((await call('/api/state',undefined,student)).status,200);
assert.deepEqual((await (await call('/api/state',undefined,student)).json()).records.map(r=>r.id),[2]);
assert.equal((await (await call('/api/state',undefined,admin)).json()).records.length,458);
console.log('PASS: 458 API scans and 458 duplicate attempts, '+Math.round(performance.now()-start)+' ms (local SQLite adapter, not hosted throughput)');
console.log('PASS: login, wrong password, pending approval, role permissions, identity-bound sessions, CSRF, duplicate scans, readback, parent isolation, authorized push registration, scan-to-push trigger (mock transport), logout');
}finally{sqlite.close();rmSync(dir,{recursive:true,force:true})}
