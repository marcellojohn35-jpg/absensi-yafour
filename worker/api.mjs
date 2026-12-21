import accounts from "./demo-accounts.json" with {type:"json"};
import {validEndpoint,vapidPublic,notifyStudent,testPush} from './push.mjs';
import {students} from './roster.mjs';
const clock=()=>{const f=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});const p=Object.fromEntries(f.formatToParts(new Date()).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute+':'+p.second}};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function roleState(db,a){
 const day=clock().day;
 const child=Number.isInteger(a.studentId);
 const recent=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-30*86400000));
 const query=child?db.prepare('SELECT student_id AS id, day AS date,time,status FROM attendance WHERE student_id=? AND day>=? ORDER BY day,time').bind(a.studentId,recent):db.prepare('SELECT student_id AS id, day AS date,time,status FROM attendance WHERE day=? ORDER BY time').bind(day);
 const {results:records}=await query.all();
 let approvals=[];
 if(a.role==='admin'){
 const {results:decisions}=await db.prepare('SELECT request_id, decision FROM approval_decisions').all();
 approvals=[{id:1,name:'Orang tua Raka (demo)',role:'Orang tua',status:'Menunggu'},{id:2,name:'Petugas piket (demo)',role:'Guru',status:'Menunggu'}].map(x=>({...x,status:decisions.find(y=>y.request_id===x.id)?.decision||x.status}));
 }
 const notices=a.role==='parent'?records.map(r=>({id:r.id,date:r.date,time:r.time,message:students[r.id-1].name+' tercatat tiba di sekolah pukul '+r.time+' WIB (simulasi).'})):[];
 return {records,approvals,notices,day,account:authInfo(a)};
}
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const sessionCookie=(value,age)=>'yf_session='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
const extractToken=req=>{const m=(req.headers.get('cookie')||'').match(/(?:^|;\s*)yf_session=([a-f0-9]{64})(?:;|$)/);return m?.[1]||null};
const authInfo=a=>({id:a.id,role:a.role,studentId:a.studentId});
async function approved(db,a){if(!a.approvalId)return true;const r=await db.prepare('SELECT decision FROM approval_decisions WHERE request_id=?').bind(a.approvalId).first();return r?.decision==='Disetujui'}
async function getSession(req,db,owner){const token=extractToken(req);if(!token)return null;const row=await db.prepare('SELECT account_id FROM demo_sessions WHERE token_hash=? AND owner_id=? AND expires_at>?').bind(await digest(token),owner,Date.now()).first();const a=accounts.find(x=>x.id===row?.account_id);return a&&await approved(db,a)?a:null}
async function login(req,db,owner,body){
 const ms=Date.now(),windowStart=Math.floor(ms/60000)*60000;
 await db.prepare('INSERT INTO demo_login_attempts(owner_id,window_start,attempts) VALUES (?,?,1) ON CONFLICT(owner_id) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start').bind(owner,windowStart).run();
 const count=await db.prepare('SELECT attempts FROM demo_login_attempts WHERE owner_id=?').bind(owner).first();if(count.attempts>10)return json({error:'Terlalu banyak percobaan. Tunggu satu menit.'},429);
 const a=accounts.find(x=>x.id===body.id);const candidate=a||accounts[0];
 if(typeof body.password!=='string'||body.password.length>72)return json({error:'ID atau password salah.'},401);
 const key=await crypto.subtle.importKey('raw',encoder.encode(body.password),'PBKDF2',false,['deriveBits']);
 const calculated=hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(candidate.salt),iterations:100000},key,256));
 let mismatch=0;for(let i=0;i<64;i++)mismatch|=calculated.charCodeAt(i)^candidate.hash.charCodeAt(i);
 if(!a||mismatch)return json({error:'ID atau password salah.'},401);
 if(!await approved(db,a))return json({error:'Akun menunggu persetujuan admin atau ditolak.'},403);
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));const old=extractToken(req);
 if(old)await db.prepare('DELETE FROM demo_sessions WHERE owner_id=? AND token_hash=?').bind(owner,await digest(old)).run();
 await db.prepare('DELETE FROM demo_sessions WHERE expires_at<=?').bind(ms).run();
 await db.prepare('INSERT INTO demo_sessions(token_hash,owner_id,account_id,expires_at) VALUES (?,?,?,?)').bind(await digest(token),owner,a.id,ms+8*60*60*1000).run();
 return Response.json({account:authInfo(a)},{headers:{'Cache-Control':'no-store','Set-Cookie':sessionCookie(token,28800)}})
}
export async function api(request,env,ctx){
 const url=new URL(request.url);
 const owner=request.headers.get('oai-authenticated-user-id');
 if(!owner)return json({error:'Akses privat diperlukan.'},401);
 if(!env.DB)return json({error:'Database belum tersedia.'},503);
 if(request.method==='GET'&&url.pathname==='/api/state'){const a=await getSession(request,env.DB,owner);return a?json(await roleState(env.DB,a)):json({error:'Masuk menggunakan akun demo dahulu.'},401)}
 if(request.method==='GET'&&url.pathname==='/api/push-key'){
  const a=await getSession(request,env.DB,owner);if(a?.role!=='parent')return json({error:'Akses orang tua diperlukan.'},403);
  if(!env.YAF_VAPID_JWK)return json({error:'Notifikasi belum dikonfigurasi.'},503);
  return json({key:vapidPublic(JSON.parse(env.YAF_VAPID_JWK))});
 }
 if(request.method!=='POST')return json({error:'Endpoint tidak ditemukan.'},404);
 if(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Permintaan tidak diizinkan.'},403);
 const contents=await request.text();if(contents.length>1024)return json({error:'Permintaan terlalu besar.'},413);
 let body;try{body=JSON.parse(contents)}catch{return json({error:'Data tidak valid.'},400)}
 if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Data tidak valid.'},400);
 if(url.pathname==='/api/login')return login(request,env.DB,owner,body);
 const account=await getSession(request,env.DB,owner);
 if(url.pathname==='/api/logout'){const token=extractToken(request);if(token)await env.DB.prepare('DELETE FROM demo_sessions WHERE token_hash=? AND owner_id=?').bind(await digest(token),owner).run();return Response.json({ok:true},{headers:{'Set-Cookie':sessionCookie('',0),'Cache-Control':'no-store'}})}
 if(!account)return json({error:'Masuk dahulu.'},401);
 if(url.pathname.startsWith('/api/push/')){
  if(account.role!=='parent')return json({error:'Akses orang tua diperlukan.'},403);
  if(!validEndpoint(body.endpoint))return json({error:'Layanan push browser tidak didukung.'},400);
  if(url.pathname==='/api/push/remove'){
   await env.DB.prepare('DELETE FROM push_subscriptions WHERE owner_id=? AND account_id=? AND endpoint=?').bind(owner,account.id,body.endpoint).run();
   return json({ok:true})
  }
  if(!env.YAF_VAPID_JWK)return json({error:'Notifikasi belum dikonfigurasi.'},503);
  if(url.pathname==='/api/push/register'){
   const existing=await env.DB.prepare('SELECT owner_id FROM push_subscriptions WHERE endpoint=?').bind(body.endpoint).first();
   if(existing&&existing.owner_id!==owner)return json({error:'Perangkat telah terdaftar.'},409);
   await env.DB.prepare('DELETE FROM push_subscriptions WHERE owner_id=? AND account_id=? AND created_at<?').bind(owner,account.id,Date.now()-90*86400000).run();
   const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_id=? AND account_id=?').bind(owner,account.id).first();
   if(!existing&&count.n>=5)return json({error:'Maksimal 5 perangkat.'},409);
   await env.DB.prepare('INSERT INTO push_subscriptions(endpoint,owner_id,account_id,student_id,created_at) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO NOTHING').bind(body.endpoint,owner,account.id,account.studentId,Date.now()).run();
   return json({ok:true})
  }
  if(url.pathname==='/api/push/test'){
   const result=await testPush(env.DB,owner,account.id,body.endpoint,JSON.parse(env.YAF_VAPID_JWK));
   return json({result},result==='rate_limited'?429:200)
  }
 }
 if(url.pathname==='/api/scan'){
  if(!['admin','guru'].includes(account.role))return json({error:'Akses scanner hanya untuk petugas.'},403);
  const matched=typeof body.token==='string'&&students.find(s=>s.token===body.token.trim().toUpperCase());if(!matched)return json({error:'Token demo tidak ditemukan.'},400);
  const id=matched.id,{day,time}=clock(),status=time>='07:00:00'?'Terlambat':'Hadir';
  const insert=await env.DB.prepare('INSERT INTO attendance (student_id,day,time,status) VALUES (?,?,?,?) ON CONFLICT(student_id,day) DO NOTHING').bind(id,day,time,status).run();
  if(!insert.meta.changes)return json({error:'Siswa sudah tercatat hari ini. Tidak ada notifikasi ganda.'},409);
  if(env.YAF_VAPID_JWK&&ctx?.waitUntil)ctx.waitUntil(notifyStudent(env.DB,id,JSON.parse(env.YAF_VAPID_JWK)).catch(()=>{}));
  return json({record:{id,date:day,time,status},state:await roleState(env.DB,account)},201);
 }
 if(url.pathname==='/api/review'){
  if(account.role!=='admin')return json({error:'Akses admin diperlukan.'},403);
  if(![1,2].includes(body.id)||!['Disetujui','Ditolak'].includes(body.decision))return json({error:'Keputusan tidak valid.'},400);
  const result=await env.DB.prepare('INSERT INTO approval_decisions(request_id,decision) VALUES (?,?) ON CONFLICT(request_id) DO NOTHING').bind(body.id,body.decision).run();
  if(!result.meta.changes)return json({error:'Permintaan sudah ditinjau.'},409);
  return json({state:await roleState(env.DB,account)});
 }
 return json({error:'Endpoint tidak ditemukan.'},404);
}
