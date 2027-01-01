'use strict';
const token=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
const form=document.querySelector('#setup'),result=document.querySelector('#result'),submit=document.querySelector('#submit');
if(!/^[a-f0-9]{64}$/.test(token)){result.textContent='Buka link aktivasi pribadi yang diberikan pemilik proyek.';submit.disabled=true}
form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;const password=document.querySelector('#password').value;if(password!==document.querySelector('#confirm').value){result.textContent='Password tidak sama.';return}submit.disabled=true;result.textContent='Mengaktifkan…';try{const r=await fetch('/api/admin-setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Aktivasi gagal.');form.reset();result.textContent='Akun admin-demo berhasil diaktifkan. Masuk melalui portal Administrator, lalu ganti password sementara.';form.querySelectorAll('input').forEach(i=>i.disabled=true)}catch(e){result.textContent=e.message;submit.disabled=false}};
