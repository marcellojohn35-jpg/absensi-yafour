import { neon } from '@neondatabase/serverless';
export function translate(sql){
 let i=0;
 return sql.replace(/\?/g,()=>'$'+(++i))
 .replaceAll('lower(hex(randomblob(24)))',"encode(gen_random_bytes(24),'hex')")
 .replace('WHEN window_start=excluded.window_start THEN attempts+1','WHEN demo_login_attempts.window_start=excluded.window_start THEN demo_login_attempts.attempts+1')
 .replace(/\bAS (studentId|studentName|createdAt|studentCode)\b/g,'AS "$1"');
}
export function database(url){
 const sql=neon(url,{fullResults:true});
 const normalize=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k, ['n','createdAt','created_at','last_test','expires_at','window_start'].includes(k)&&v!==null?Number(v):v]));
 return {prepare(text){let args=[];const execute=()=>sql.query(translate(text),args);const q={bind(...v){args=v;return q},async all(){return {results:(await execute()).rows.map(normalize)}},async first(){const r=(await execute()).rows[0];return r?normalize(r):null},async run(){return {meta:{changes:(await execute()).rowCount}}}};return q}};
}
