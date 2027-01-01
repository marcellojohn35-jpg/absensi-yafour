const pushHosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']);
export function validEndpoint(value){
 if(typeof value!=='string'||value.length>850)return false;
 try{const u=new URL(value);return u.protocol==='https:'&&pushHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname.length>1&&(!u.search)&&(u.hostname!=='fcm.googleapis.com'||/^\/(fcm\/send|wp)\/[^/]+$/.test(u.pathname))}catch{return false}
}
const b64u=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const from64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export function vapidPublic(jwk){const raw=new Uint8Array(65);raw[0]=4;raw.set(from64(jwk.x),1);raw.set(from64(jwk.y),33);return b64u(raw)}
export async function pushRequest(endpoint,jwk,send=fetch){
 if(!validEndpoint(endpoint))return 'invalid';
 const jwt=[{typ:'JWT',alg:'ES256'},{aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://absensi-yafour-demo.marcello-john.chatgpt.site'}].map(x=>b64u(new TextEncoder().encode(JSON.stringify(x)))).join('.');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(jwt));
 try{const response=await send(endpoint,{method:'POST',headers:{TTL:'300',Authorization:'vapid t='+jwt+'.'+b64u(new Uint8Array(sig))+', k='+vapidPublic(jwk)},redirect:'error',signal:AbortSignal.timeout(5000)});return response.ok?'accepted':[404,410].includes(response.status)?'expired':'rejected'}catch{return 'network_error'}
}
async function sendTo(db,row,jwk){
 const result=await pushRequest(row.endpoint,jwk);
 if(result==='expired'||result==='invalid')await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').bind(row.endpoint).run();
 else await db.prepare('UPDATE push_subscriptions SET last_status=? WHERE endpoint=?').bind(result,row.endpoint).run();
 return result
}
export async function notifyStudent(db,studentId,jwk){
 const {results}=await db.prepare("SELECT p.endpoint FROM push_subscriptions p JOIN accounts a ON a.id=p.account_id JOIN students s ON s.id=p.student_id WHERE p.student_id=? AND a.status='active' AND a.role='parent' AND a.student_id=p.student_id AND s.active=1 LIMIT 20").bind(studentId).all();
 const devices=(await db.prepare("SELECT g.id,g.endpoint FROM guardian_devices g JOIN students s ON s.id=g.student_id WHERE g.student_id=? AND s.active=1 LIMIT 20").bind(studentId).all()).results;
 await Promise.allSettled([...results.map(row=>sendTo(db,row,jwk)),...devices.map(async row=>{const result=await pushRequest(row.endpoint,jwk);if(result==='expired'||result==='invalid')await db.prepare('DELETE FROM guardian_devices WHERE id=?').bind(row.id).run();else await db.prepare('UPDATE guardian_devices SET last_status=? WHERE id=?').bind(result,row.id).run()})])
}
export async function testPush(db,owner,account,endpoint,jwk){
 const row=await db.prepare('SELECT endpoint FROM push_subscriptions WHERE owner_id=? AND account_id=? AND endpoint=?').bind(owner,account,endpoint).first();
 if(!row)return 'not_registered';
 const claim=await db.prepare('UPDATE push_subscriptions SET last_test=? WHERE endpoint=? AND last_test<?').bind(Date.now(),endpoint,Date.now()-60000).run();
 if(!claim.meta.changes)return 'rate_limited';
 return sendTo(db,row,jwk)
}
