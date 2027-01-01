import {validEndpoint,vapidPublic,notifyStudent,testPush,pushRequest} from './push.mjs';
const clock=()=>{const f=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'2-digit',second:'2-digit',hourCycle:'h23',weekday:'short'});const p=Object.fromEntries(f.formatToParts(new Date()).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour.padStart(2,'0')+':'+p.minute+':'+p.second,weekday:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday)}};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const err=(error,status=400)=>json({error},status);
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const random=(n=24)=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const sessionCookie=(value,age)=>'yf_session='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
const extractToken=req=>(req.headers.get('cookie')||'').match(/(?:^|;\s*)yf_session=([a-f0-9]{64})(?:;|$)/)?.[1]||null;
const authInfo=a=>({id:a.id,role:a.role,studentId:a.student_id,mustChange:!!a.must_change});
const all=async(q)=>(await q.all()).results;
const getAccount=(db,id)=>db.prepare('SELECT * FROM accounts WHERE id=?').bind(id).first();
const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=72;
async function passwordHash(p,salt){const key=await crypto.subtle.importKey('raw',encoder.encode(p),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:600000},key,256))}
function equal(a,b){let d=a.length^b.length;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^(b.charCodeAt(i)||0);return d===0}
async function session(req,db,owner){const t=extractToken(req);if(!t)return null;return db.prepare("SELECT a.* FROM demo_sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN students st ON st.id=a.student_id WHERE s.token_hash=? AND s.owner_id=? AND s.expires_at>? AND s.credential_version=a.credential_version AND a.status='active' AND (a.student_id IS NULL OR st.active=1)").bind(await digest(t),owner,Date.now()).first()}
const requestRateKey=req=>req.headers.get('x-yafour-rate-key')||'unknown';
async function login(req,env,owner,body){
 const db=env.DB,ms=Date.now(),windowStart=Math.floor(ms/60000)*60000;
 const throttle=env.YAF_VERCEL?(requestRateKey(req)):owner;
 await db.prepare('INSERT INTO demo_login_attempts(owner_id,window_start,attempts) VALUES (?,?,1) ON CONFLICT(owner_id) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start').bind(throttle,windowStart).run();
 if((await db.prepare('SELECT attempts FROM demo_login_attempts WHERE owner_id=?').bind(throttle).first()).attempts>(env.YAF_VERCEL?120:10))return err('Terlalu banyak percobaan. Tunggu satu menit.',429);
 if(env.YAF_VERCEL&&typeof body.id==='string'&&body.id.length<=40){
  const bucket=throttle+':'+await digest(String(body.role)+':'+body.id);
  await db.prepare('INSERT INTO demo_login_attempts(owner_id,window_start,attempts) VALUES (?,?,1) ON CONFLICT(owner_id) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start').bind(bucket,windowStart).run();
  if((await db.prepare('SELECT attempts FROM demo_login_attempts WHERE owner_id=?').bind(bucket).first()).attempts>10)return err('Terlalu banyak percobaan akun. Tunggu satu menit.',429);
 }
 if(!['student','guru','parent','admin'].includes(body.role)||typeof body.id!=='string'||typeof body.password!=='string'||body.password.length>72)return err('ID atau password salah.',401);
 let a=await getAccount(db,body.id);
 // Bootstrap is only possible from the private deployment, with a configured unique secret.
 if(!a&&body.role==='admin'&&body.id==='admin-demo'&&validPassword(env.YAF_BOOTSTRAP_PASSWORD)&&equal(body.password,env.YAF_BOOTSTRAP_PASSWORD)){
  const salt=random(),hash=await passwordHash(body.password,salt);
  await db.prepare("INSERT INTO accounts(id,role,student_id,salt,password_hash,status,must_change,created_at) SELECT 'admin-demo','admin',NULL,?,?,'active',1,? WHERE NOT EXISTS(SELECT 1 FROM accounts WHERE role='admin') ON CONFLICT(id) DO NOTHING").bind(salt,hash,ms).run();
  a=await getAccount(db,body.id);
 }
 const hash=await passwordHash(body.password,a?.salt||'000000000000000000000000000000000000000000000000');
 if(!a||!equal(hash,a.password_hash)||a.role!==body.role)return err('ID atau password salah.',401);
 if(a.status!=='active')return err('Akun belum disetujui atau dinonaktifkan.',403);
 if(a.student_id&&!await db.prepare('SELECT id FROM students WHERE id=? AND active=1').bind(a.student_id).first())return err('Profil siswa tidak aktif.',403);
 const token=random(32),old=extractToken(req);
 if(old)await db.prepare('DELETE FROM demo_sessions WHERE owner_id=? AND token_hash=?').bind(owner,await digest(old)).run();
 await db.prepare('DELETE FROM demo_sessions WHERE expires_at<=?').bind(ms).run();
 await db.prepare('INSERT INTO demo_sessions(token_hash,owner_id,account_id,expires_at,credential_version) VALUES (?,?,?,?,?)').bind(await digest(token),owner,a.id,ms+8*3600000,a.credential_version).run();
 return Response.json({account:authInfo(a)},{headers:{'Cache-Control':'no-store','Set-Cookie':sessionCookie(token,28800)}})
}
async function roleState(db,a){
 const {day}=clock();
 if(a.must_change)return {account:authInfo(a),day,records:[],students:[],approvals:[],notices:[],schedule:[]};
 const child=Number.isInteger(a.student_id);
 const recent=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-30*86400000));
 const records=await all(child?db.prepare('SELECT student_id AS id, day AS date,time,status FROM effective_attendance WHERE student_id=? AND day>=? ORDER BY day,time').bind(a.student_id,recent):db.prepare('SELECT student_id AS id, day AS date,time,status FROM effective_attendance WHERE day=? ORDER BY time').bind(day));
 const students=await all(child?db.prepare('SELECT id,name,kelas,active FROM students WHERE id=?').bind(a.student_id):db.prepare(a.role==='admin'?'SELECT id,name,kelas,active,student_code AS studentCode FROM students WHERE active=1 ORDER BY id':'SELECT id,name,kelas,active FROM students WHERE active=1 ORDER BY id'));
 const notices=a.role==='parent'?records.map(r=>({id:r.id,date:r.date,time:r.time,message:students[0].name+' · '+r.status+(r.time?' · '+r.time+' WIB':'')+' (demo).'})):[];
 const approvals=a.role==='admin'?await all(db.prepare("SELECT a.id,a.role,a.student_id AS studentId,a.status,s.name AS studentName FROM accounts a LEFT JOIN students s ON s.id=a.student_id WHERE a.role!='admin' ORDER BY a.id")):[];
 const schedule=a.role==='admin'?await all(db.prepare('SELECT weekday,enabled,cutoff FROM schedule ORDER BY weekday')):[];
 const inactive=a.role==='admin'?await all(db.prepare('SELECT id,name,kelas,active,student_code AS studentCode FROM students WHERE active=0 ORDER BY id')):[];
 const holiday=await db.prepare('SELECT closed,reason FROM school_holidays WHERE day=?').bind(day).first();
 return {records,students,approvals,notices,day,account:authInfo(a),schedule,inactive,holiday:holiday?.closed?holiday.reason:null}
}
const cleanName=v=>typeof v==='string'&&v.trim().length>=2&&v.trim().length<=80&&!/[\x00-\x1f]/.test(v);
const cleanClass=v=>typeof v==='string'&&/^(X|XI|XII)-[1-9][0-9]?$/.test(v);
const validId=v=>typeof v==='string'&&/^[a-z0-9_-]{3,40}$/.test(v);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validReason=v=>typeof v==='string'&&v.trim().length>=3&&v.trim().length<=160&&!/[\x00-\x1f]/.test(v);
const validTime=v=>typeof v==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
export async function api(request,env,ctx){
 const url=new URL(request.url),owner=request.headers.get('oai-authenticated-user-id'),db=env.DB;
 if(!owner)return err('Akses privat diperlukan.',401);if(!db)return err('Database belum tersedia.',503);
 const a=await session(request,db,owner);
 if(request.method==='GET'){
  if(url.pathname==='/api/guardian-key'){if(!env.YAF_VAPID_JWK)return err('Notifikasi belum dikonfigurasi.',503);return json({key:vapidPublic(JSON.parse(env.YAF_VAPID_JWK))})}
  if(!a)return err('Masuk dahulu.',401);
  if(url.pathname==='/api/state')return json(await roleState(db,a));
  if(a.must_change)return err('Ganti password terlebih dahulu.',403);
  if(url.pathname==='/api/admin/student-history'){
   if(a.role!=='admin')return err('Akses admin diperlukan.',403);
   const id=Number(url.searchParams.get('id'));if(!Number.isInteger(id)||id<1)return err('Siswa tidak valid.');
   const since=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-30*86400000));
   return json({records:await all(db.prepare('SELECT day AS date,time,status FROM effective_attendance WHERE student_id=? AND day>=? ORDER BY day DESC').bind(id,since))})
  }
  if(url.pathname==='/api/admin/report'){
   if(a.role!=='admin')return err('Akses admin diperlukan.',403);
   const date=url.searchParams.get('date')||clock().day;
   if(!validDay(date)||date>clock().day)return err('Tanggal tidak valid.');
   const records=await all(db.prepare('SELECT s.id,s.name,s.kelas,s.active,e.time,e.status FROM students s LEFT JOIN effective_attendance e ON e.student_id=s.id AND e.day=? WHERE s.active=1 OR e.status IS NOT NULL ORDER BY s.kelas,s.name,s.id').bind(date));
   const changes=await all(db.prepare('SELECT c.id,c.student_id AS studentId,s.name,c.time,c.status,c.reason,c.actor_id AS actor,c.created_at AS createdAt FROM attendance_corrections c JOIN students s ON s.id=c.student_id WHERE c.day=? ORDER BY c.id DESC LIMIT 200').bind(date));
   const scans=await all(db.prepare('SELECT s.name,a.student_id AS studentId,a.time,a.status,a.scanner_id AS actor FROM attendance a JOIN students s ON s.id=a.student_id WHERE a.day=? ORDER BY a.time DESC LIMIT 500').bind(date));
   const holiday=await db.prepare('SELECT closed,reason FROM school_holidays WHERE day=?').bind(date).first();
   const holidayHistory=await all(db.prepare('SELECT closed,reason,actor_id AS actor,created_at AS createdAt FROM holiday_changes WHERE day=? ORDER BY id DESC LIMIT 100').bind(date));
   return json({date,records,changes,scans,holiday,holidayHistory})
  }
  if(url.pathname==='/api/admin/holidays'){
   if(a.role!=='admin')return err('Akses admin diperlukan.',403);
   return json({holidays:await all(db.prepare('SELECT day,reason FROM school_holidays WHERE closed=1 AND day>=? ORDER BY day LIMIT 120').bind(clock().day))});
  }
  if(url.pathname==='/api/cards'){
   if(!['admin','student'].includes(a.role))return err('Akses kartu ditolak.',403);
   const cards=await all(a.role==='student'?db.prepare('SELECT id,name,kelas,token FROM students WHERE id=? AND active=1').bind(a.student_id):db.prepare('SELECT id,name,kelas,token FROM students WHERE active=1 ORDER BY id'));
   return json({cards});
  }
  if(url.pathname==='/api/admin/guardian-devices'){if(a.role!=='admin')return err('Akses admin diperlukan.',403);return json({devices:await all(db.prepare('SELECT g.id,g.student_id AS studentId,g.label,g.created_at AS createdAt,g.last_status,s.name,s.kelas FROM guardian_devices g JOIN students s ON s.id=g.student_id ORDER BY g.created_at DESC'))})}
  if(url.pathname==='/api/push-key'){
   if(a.role!=='parent')return err('Akses orang tua diperlukan.',403);
   if(!env.YAF_VAPID_JWK)return err('Notifikasi belum dikonfigurasi.',503);
   return json({key:vapidPublic(JSON.parse(env.YAF_VAPID_JWK))});
  }
  return err('Endpoint tidak ditemukan.',404)
 }
 if(request.method!=='POST')return err('Endpoint tidak ditemukan.',404);
 if(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return err('Permintaan tidak diizinkan.',403);
 const contents=await request.text();if(contents.length>(url.pathname==='/api/admin/import'?131072:4096))return err('Permintaan terlalu besar.',413);
 let body;try{body=JSON.parse(contents)}catch{return err('Data tidak valid.')};if(!body||typeof body!=='object'||Array.isArray(body))return err('Data tidak valid.');
 if(url.pathname==='/api/login')return login(request,env,owner,body);
 if(url.pathname==='/api/guardian/activate'){
  if(!env.YAF_VAPID_JWK)return err('Notifikasi belum dikonfigurasi.',503);
  if(typeof body.code!=='string'||!/^[a-f0-9]{32}$/.test(body.code)||!validEndpoint(body.endpoint)||typeof body.label!=='string'||body.label.trim().length<2||body.label.trim().length>40||/[\x00-\x1f]/.test(body.label))return err('Data aktivasi tidak valid.');
  if(await db.prepare('SELECT id FROM guardian_devices WHERE endpoint=?').bind(body.endpoint).first())return err('Perangkat ini sudah terdaftar. Hubungi admin untuk melepasnya.',409);
  const claim=await db.prepare('UPDATE guardian_codes SET used_at=? WHERE code_hash=? AND used_at IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM students s WHERE s.id=guardian_codes.student_id AND s.active=1) RETURNING student_id').bind(Date.now(),await digest(body.code),Date.now()).first();
  if(!claim)return err('Kode salah, sudah dipakai, atau kedaluwarsa.',403);
  const token=random(32),id=random(12);const result=await db.prepare('INSERT INTO guardian_devices(id,token_hash,student_id,endpoint,label,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO NOTHING').bind(id,await digest(token),claim.student_id,body.endpoint,body.label.trim(),Date.now()).run();
  if(!result.meta.changes)return err('Perangkat sudah terdaftar; minta kode baru.',409);
  return json({token},201)
 }
 if(url.pathname==='/api/guardian/test'){
  if(!env.YAF_VAPID_JWK)return err('Notifikasi belum dikonfigurasi.',503);
  if(typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return err('Perangkat belum terdaftar.',403);
  const row=await db.prepare('SELECT id,endpoint FROM guardian_devices WHERE token_hash=?').bind(await digest(body.token)).first();if(!row)return err('Perangkat belum terdaftar atau sudah dicabut.',403);
  const claim=await db.prepare('UPDATE guardian_devices SET last_test=? WHERE id=? AND last_test<?').bind(Date.now(),row.id,Date.now()-60000).run();if(!claim.meta.changes)return err('Tunggu satu menit sebelum menguji lagi.',429);
  const result=await pushRequest(row.endpoint,JSON.parse(env.YAF_VAPID_JWK));await db.prepare('UPDATE guardian_devices SET last_status=? WHERE id=?').bind(result,row.id).run();return json({result})
 }
 if(url.pathname==='/api/admin-recovery'){
  if(typeof body.code!=='string'||!/^[a-f0-9]{64}$/.test(body.code)||!validPassword(body.password))return err('Kode atau password tidak valid.');
  const recovery=await digest(body.code);
  const target=await db.prepare("SELECT id FROM accounts WHERE id='admin-demo' AND role='admin' AND status='active' AND recovery_hash=? AND recovery_expires_at>?").bind(recovery,Date.now()).first();
  if(!target)return err('Kode pemulihan tidak valid, sudah dipakai, atau kedaluwarsa.',403);
  const salt=random(),hash=await passwordHash(body.password,salt);
  const result=await db.prepare("UPDATE accounts SET salt=?,password_hash=?,must_change=0,credential_version=credential_version+1,recovery_hash=NULL,recovery_expires_at=NULL WHERE id='admin-demo' AND role='admin' AND status='active' AND recovery_hash=? AND recovery_expires_at>?").bind(salt,hash,recovery,Date.now()).run();
  if(!result.meta.changes)return err('Kode pemulihan sudah tidak berlaku.',403);
  await db.prepare("DELETE FROM demo_sessions WHERE account_id='admin-demo'").run();
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store','Set-Cookie':sessionCookie('',0)}})
 }
 if(url.pathname==='/api/logout'){const t=extractToken(request);if(t)await db.prepare('DELETE FROM demo_sessions WHERE owner_id=? AND token_hash=?').bind(owner,await digest(t)).run();return Response.json({ok:true},{headers:{'Set-Cookie':sessionCookie('',0),'Cache-Control':'no-store'}})}
 if(!a)return err('Masuk dahulu.',401);
 if(url.pathname==='/api/password'){
  if(!validPassword(body.password)||typeof body.current!=='string'||body.current.length>72||body.password===body.current)return err('Password baru minimal 12 karakter dan harus berbeda.');
  if(!equal(await passwordHash(body.current,a.salt),a.password_hash))return err('Password lama salah.',403);
  const salt=random(),hash=await passwordHash(body.password,salt),t=extractToken(request);
  const updated=await db.prepare('UPDATE accounts SET salt=?,password_hash=?,must_change=0,credential_version=credential_version+1,recovery_hash=NULL,recovery_expires_at=NULL WHERE id=? AND password_hash=? AND credential_version=?').bind(salt,hash,a.id,a.password_hash,a.credential_version).run();
  if(!updated.meta.changes)return err('Password sudah berubah.',409);
  await db.prepare('UPDATE demo_sessions SET credential_version=? WHERE account_id=? AND token_hash=? AND credential_version=?').bind(a.credential_version+1,a.id,await digest(t),a.credential_version).run();
  await db.prepare('DELETE FROM demo_sessions WHERE account_id=? AND token_hash!=?').bind(a.id,await digest(t)).run();
  return json({ok:true})
 }
 if(a.must_change)return err('Ganti password terlebih dahulu.',403);
 if(url.pathname.startsWith('/api/admin/')){
  if(a.role!=='admin')return err('Akses admin diperlukan.',403);
  if(url.pathname==='/api/admin/guardian-code'){
   if(!Number.isInteger(body.studentId)||!await db.prepare('SELECT id FROM students WHERE id=? AND active=1').bind(body.studentId).first())return err('Pilih siswa aktif.');
   const code=random(16),expiresAt=Date.now()+15*60000;await db.prepare('INSERT INTO guardian_codes(code_hash,student_id,expires_at) VALUES (?,?,?)').bind(await digest(code),body.studentId,expiresAt).run();return json({code,expiresAt},201)
  }
  if(url.pathname==='/api/admin/guardian-revoke'){
   if(typeof body.id!=='string'||!/^[a-f0-9]{24}$/.test(body.id))return err('ID perangkat tidak valid.');
   const r=await db.prepare('DELETE FROM guardian_devices WHERE id=?').bind(body.id).run();if(!r.meta.changes)return err('Perangkat tidak ditemukan.',404);return json({ok:true})
  }
  if(url.pathname==='/api/admin/recovery-code'){
   if(typeof body.current!=='string'||body.current.length>72||!equal(await passwordHash(body.current,a.salt),a.password_hash))return err('Password saat ini salah.',403);
   const code=random(32),expiresAt=Date.now()+30*86400000;
   const r=await db.prepare('UPDATE accounts SET recovery_hash=?,recovery_expires_at=? WHERE id=? AND credential_version=? AND password_hash=?').bind(await digest(code),expiresAt,a.id,a.credential_version,a.password_hash).run();
   if(!r.meta.changes)return err('Autentikasi berubah. Masuk ulang.',409);
   return json({code,expiresAt},201)
  }
  if(url.pathname==='/api/admin/import'){
   if(!Array.isArray(body.rows)||body.rows.length<1||body.rows.length>250)return err('Unggah 1–250 baris per impor.');
   const seen=new Set(),rows=[];
   for(let i=0;i<body.rows.length;i++){
    const row=body.rows[i],code=typeof row?.code==='string'?row.code.trim().toLowerCase():'';
    if(!validId(code)||!cleanName(row?.name)||!cleanClass(row?.kelas)||seen.has(code))return err('Baris '+(i+2)+' tidak valid atau kode siswa duplikat.');
    seen.add(code);rows.push([code,row.name.trim(),row.kelas]);
   }
   const values=rows.map(()=>'(?,?,?)').join(',');
   const r=await db.prepare('INSERT INTO students(student_code,name,kelas) VALUES '+values+' ON CONFLICT(student_code) DO NOTHING').bind(...rows.flat()).run();
   return json({added:r.meta.changes,skipped:rows.length-r.meta.changes},201)
  }
  if(url.pathname==='/api/admin/correction'){
   if(!Number.isInteger(body.id)||!validDay(body.date)||body.date>clock().day||!['Hadir','Terlambat','Izin','Sakit','Alpa'].includes(body.status)||!validReason(body.reason))return err('Data koreksi tidak valid.');
   const present=['Hadir','Terlambat'].includes(body.status);
   if(present&&!validTime(body.time))return err('Jam kedatangan wajib diisi.');
   if(!await db.prepare('SELECT id FROM students WHERE id=?').bind(body.id).first())return err('Siswa tidak ditemukan.',404);
   await db.prepare('INSERT INTO attendance_corrections(student_id,day,time,status,reason,actor_id,created_at) VALUES (?,?,?,?,?,?,?)').bind(body.id,body.date,present?body.time+':00':'',body.status,body.reason.trim(),a.id,Date.now()).run();
   return json({ok:true},201)
  }
  if(url.pathname==='/api/admin/holiday'){
   if(!validDay(body.date)||typeof body.closed!=='boolean'||!validReason(body.reason))return err('Tanggal atau alasan tidak valid.');
   await db.prepare('INSERT INTO holiday_changes(day,closed,reason,actor_id,created_at) VALUES (?,?,?,?,?)').bind(body.date,body.closed?1:0,body.reason.trim(),a.id,Date.now()).run();
   return json({ok:true},201)
  }
  if(url.pathname==='/api/admin/student'){
   if(!cleanName(body.name)||!cleanClass(body.kelas))return err('Nama dan kelas tidak valid.');
   if(body.id===undefined){await db.prepare('INSERT INTO students(name,kelas) VALUES (?,?)').bind(body.name.trim(),body.kelas).run()}
   else if(Number.isInteger(body.id)){const r=await db.prepare('UPDATE students SET name=?,kelas=? WHERE id=?').bind(body.name.trim(),body.kelas,body.id).run();if(!r.meta.changes)return err('Siswa tidak ditemukan.',404)}
   else return err('ID tidak valid.');
   return json({ok:true})
  }
  if(url.pathname==='/api/admin/card'){
   if(!Number.isInteger(body.id)||!['rotate','disable','enable'].includes(body.action))return err('Aksi tidak valid.');
   const active=body.action==='disable'?0:1;
   const sql=body.action==='rotate'?"UPDATE students SET token='YF-'||lower(hex(randomblob(24))) WHERE id=? AND active=1":"UPDATE students SET active=?,token='YF-'||lower(hex(randomblob(24))) WHERE id=?";
   const r=await (body.action==='rotate'?db.prepare(sql).bind(body.id):db.prepare(sql).bind(active,body.id)).run();if(!r.meta.changes)return err('Siswa tidak ditemukan.',404);
   if(body.action==='disable'){await db.prepare('DELETE FROM demo_sessions WHERE account_id IN (SELECT id FROM accounts WHERE student_id=?)').bind(body.id).run();await db.prepare('DELETE FROM push_subscriptions WHERE student_id=?').bind(body.id).run();await db.prepare('DELETE FROM guardian_devices WHERE student_id=?').bind(body.id).run();}
   return json({ok:true})
  }
  if(url.pathname==='/api/admin/new-student'){
   if(!env.YAF_VERCEL)return err('Fitur membutuhkan PostgreSQL.',503);
   const id=body.id,password=body.password;if(!validId(id)||!cleanName(body.name)||!cleanClass(body.kelas))return err('Nama, kelas, atau ID tidak valid.');
   if(password!=='12345678'&&!validPassword(password))return err('Password awal harus 12345678 atau minimal 12 karakter.');
   if(await getAccount(db,id)||await db.prepare('SELECT id FROM students WHERE student_code=?').bind(id).first())return err('ID akun sudah digunakan.',409);
   const salt=random(),hash=await passwordHash(password,salt);
   const result=await db.prepare("WITH added AS (INSERT INTO students(student_code,name,kelas) VALUES (?,?,?) RETURNING id) INSERT INTO accounts(id,role,student_id,salt,password_hash,status,must_change,created_at) SELECT ?,'student',id,?,?,'active',1,? FROM added RETURNING id").bind(id,body.name.trim(),body.kelas,id,salt,hash,Date.now()).first();
   return result?json({ok:true,id},201):err('Gagal membuat akun.',409)
  }
  if(url.pathname==='/api/admin/account'){
   if(!validId(body.id)||!['guru','student','parent'].includes(body.role))return err('ID atau peran tidak valid.');
   const child=body.role==='guru'?null:body.studentId;
   if(body.role!=='guru'&&(!Number.isInteger(child)||!await db.prepare('SELECT id FROM students WHERE id=? AND active=1').bind(child).first()))return err('Pilih siswa aktif.');
   if(await getAccount(db,body.id))return err('ID akun sudah ada.',409);
   if(body.role==='student'&&await db.prepare("SELECT id FROM accounts WHERE role='student' AND student_id=?").bind(child).first())return err('Siswa ini sudah memiliki akun.',409);
   const password=body.password===undefined?'12345678':body.password;if(password!=='12345678'&&!validPassword(password))return err('Password awal harus 12345678 atau minimal 12 karakter.');
   const salt=random(),hash=await passwordHash(password,salt);
   const result=await db.prepare("INSERT INTO accounts(id,role,student_id,salt,password_hash,status,must_change,created_at) VALUES (?,?,?,?,?,'active',1,?) ON CONFLICT(id) DO NOTHING").bind(body.id,body.role,child,salt,hash,Date.now()).run();
   if(!result.meta.changes)return err('ID akun sudah ada.',409);
   return json({temporaryPassword:password},201)
  }
  if(url.pathname==='/api/admin/review'){
   if(!validId(body.id)||!['active','revoked'].includes(body.status))return err('Keputusan tidak valid.');
   const r=await db.prepare("UPDATE accounts SET status=?,credential_version=credential_version+1 WHERE id=? AND role!='admin'").bind(body.status,body.id).run();if(!r.meta.changes)return err('Akun tidak ditemukan.',404);
   if(body.status==='revoked'){await db.prepare('DELETE FROM demo_sessions WHERE account_id=?').bind(body.id).run();await db.prepare('DELETE FROM push_subscriptions WHERE account_id=?').bind(body.id).run()}
   return json({ok:true})
  }
  if(url.pathname==='/api/admin/reset'){
   const target=validId(body.id)&&await getAccount(db,body.id);if(!target||target.role==='admin')return err('Akun tidak ditemukan.',404);
   const password=random(12),salt=random(),hash=await passwordHash(password,salt);
   await db.prepare('UPDATE accounts SET salt=?,password_hash=?,must_change=1,credential_version=credential_version+1 WHERE id=?').bind(salt,hash,target.id).run();
   await db.prepare('DELETE FROM demo_sessions WHERE account_id=?').bind(target.id).run();await db.prepare('DELETE FROM push_subscriptions WHERE account_id=?').bind(target.id).run();
   return json({temporaryPassword:password})
  }
  if(url.pathname==='/api/admin/schedule'){
   if(!Number.isInteger(body.weekday)||body.weekday<0||body.weekday>6||typeof body.enabled!=='boolean'||typeof body.cutoff!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(body.cutoff))return err('Jadwal tidak valid.');
   await db.prepare('UPDATE schedule SET enabled=?,cutoff=? WHERE weekday=?').bind(body.enabled?1:0,body.cutoff,body.weekday).run();return json({ok:true})
  }
 }
 if(url.pathname==='/api/scan'){
  if(!['admin','guru'].includes(a.role))return err('Akses scanner hanya petugas.',403);
  const token=typeof body.token==='string'?body.token.trim():'';
  if(!/^YF-[0-9a-f]{48}$/.test(token))return err('Token tidak valid.');
  const matched=await db.prepare('SELECT id,name,kelas FROM students WHERE token=? AND active=1').bind(token).first();if(!matched)return err('Kartu tidak aktif atau tidak ditemukan.');
  const {day,time,weekday}=clock(),schedule=await db.prepare('SELECT enabled,cutoff FROM schedule WHERE weekday=?').bind(weekday).first();
  if(!schedule?.enabled)return err('Hari ini bukan hari sekolah sesuai jadwal.',409);
  if((await db.prepare('SELECT closed FROM school_holidays WHERE day=?').bind(day).first())?.closed)return err('Hari ini ditetapkan sebagai hari libur.',409);
  const status=time>=schedule.cutoff+':00'?'Terlambat':'Hadir';
  const insert=await db.prepare('INSERT INTO attendance(student_id,day,time,status,scanner_id) SELECT id,?,?,?,? FROM students WHERE id=? AND token=? AND active=1 AND NOT EXISTS(SELECT 1 FROM attendance_corrections WHERE student_id=? AND day=?) AND NOT EXISTS(SELECT 1 FROM school_holidays WHERE day=? AND closed=1) ON CONFLICT(student_id,day) DO NOTHING').bind(day,time,status,a.id,matched.id,token,matched.id,day,day).run();
  if(!insert.meta.changes)return err('Sudah tercatat atau kartu tidak aktif.',409);
  if(env.YAF_VAPID_JWK&&ctx?.waitUntil)ctx.waitUntil(notifyStudent(db,matched.id,JSON.parse(env.YAF_VAPID_JWK)).catch(()=>{}));
  return json({record:{id:matched.id,date:day,time,status},state:await roleState(db,a)},201)
 }
 if(url.pathname.startsWith('/api/push/')){
  if(a.role!=='parent')return err('Akses orang tua diperlukan.',403);if(!validEndpoint(body.endpoint))return err('Layanan push browser tidak didukung.');
  if(url.pathname==='/api/push/remove'){await db.prepare('DELETE FROM push_subscriptions WHERE owner_id=? AND account_id=? AND endpoint=?').bind(owner,a.id,body.endpoint).run();return json({ok:true})}
  if(!env.YAF_VAPID_JWK)return err('Notifikasi belum dikonfigurasi.',503);
  if(url.pathname==='/api/push/register'){
   const existing=await db.prepare('SELECT owner_id,account_id FROM push_subscriptions WHERE endpoint=?').bind(body.endpoint).first();
   if(existing&&(existing.owner_id!==owner||existing.account_id!==a.id))return err('Perangkat telah terdaftar pada akun lain.',409);
   const count=await db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_id=? AND account_id=?').bind(owner,a.id).first();if(!existing&&count.n>=5)return err('Maksimal 5 perangkat.',409);
   const r=await db.prepare('INSERT INTO push_subscriptions(endpoint,owner_id,account_id,student_id,created_at) VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO NOTHING').bind(body.endpoint,owner,a.id,a.student_id,Date.now()).run();
   if(!existing&&!r.meta.changes)return err('Perangkat telah terdaftar.',409);
   return json({ok:true})
  }
  if(url.pathname==='/api/push/test'){const result=await testPush(db,owner,a.id,body.endpoint,JSON.parse(env.YAF_VAPID_JWK));return json({result},result==='rate_limited'?429:200)}
 }
 return err('Endpoint tidak ditemukan.',404)
}
