import {api} from '../worker/api.mjs';
import {database} from '../postgres/adapter.mjs';
import {randomBytes,createHash,timingSafeEqual,pbkdf2Sync} from 'node:crypto';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const owner='yafour-vercel-demo';
async function setup(request,db){
 const url=new URL(request.url);
 if(request.method!=='POST'||request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Permintaan tidak diizinkan.'},403);
 const text=await request.text();if(text.length>2048)return reply({error:'Permintaan terlalu besar.'},413);
 let body;try{body=JSON.parse(text)}catch{return reply({error:'Data tidak valid.'},400)}
 const expected=process.env.YAF_SETUP_TOKEN_HASH||'';
 if(!/^[a-f0-9]{64}$/.test(expected)||typeof body?.token!=='string'||!/^([a-f0-9]{64})$/.test(body.token)||!timingSafeEqual(Buffer.from(expected,'hex'),createHash('sha256').update(body.token).digest()))return reply({error:'Kode setup salah atau tidak tersedia.'},403);
 if(typeof body.password!=='string'||body.password.length<12||body.password.length>72)return reply({error:'Password sementara harus 12–72 karakter.'},400);
 if(await db.prepare("SELECT id FROM accounts WHERE role='admin'").first())return reply({error:'Admin sudah diaktifkan. Masuk dengan password yang telah ditentukan.'},409);
 const salt=randomBytes(24).toString('hex'),hash=pbkdf2Sync(body.password,salt,600000,32,'sha256').toString('hex');
 const r=await db.prepare("INSERT INTO accounts(id,role,student_id,salt,password_hash,status,must_change,created_at) VALUES ('admin-demo','admin',NULL,?,?,'active',1,?) ON CONFLICT DO NOTHING").bind(salt,hash,Date.now()).run();
 return r.meta.changes===1?reply({ok:true},201):reply({error:'Admin sudah diaktifkan.'},409)
}
export default {async fetch(request){
 try{
  if(!process.env.DATABASE_URL)return reply({error:'Database belum dikonfigurasi.'},503);
  const url=new URL(request.url);
  if(url.pathname==='/api/index'){const path=url.searchParams.get('_route');if(!path||!/^[-a-z/]+$/.test(path))return reply({error:'Endpoint tidak ditemukan.'},404);url.pathname='/api/'+path;url.searchParams.delete('_route');}
  const headers=new Headers(request.headers);headers.delete('oai-authenticated-user-id');headers.set('oai-authenticated-user-id',owner);
  headers.delete('x-yafour-rate-key');
  const ip=(request.headers.get('x-vercel-forwarded-for')||'unknown').split(',')[0].trim().slice(0,100);
  headers.set('x-yafour-rate-key',createHash('sha256').update(ip).digest('hex'));
  const req=new Request(url,{method:request.method,headers,body:['GET','HEAD'].includes(request.method)?undefined:request.body,duplex:'half'});
  const db=database(process.env.DATABASE_URL);
  if(url.pathname==='/api/admin-setup')return await setup(req,db);
  const tasks=[];const result=await api(req,{DB:db,YAF_VAPID_JWK:process.env.YAF_VAPID_JWK,YAF_VERCEL:true},{waitUntil(p){tasks.push(p)}});
  if(tasks.length)await Promise.allSettled(tasks);
  return result;
 }catch(e){console.error('Yafour API failed',e?.name||'Error');return reply({error:'Database atau server belum tersedia.'},503)}
}};
