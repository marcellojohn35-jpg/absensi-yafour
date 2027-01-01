import {qrBundle} from './qr-bundle.mjs';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
rmSync('public',{recursive:true,force:true});mkdirSync('public',{recursive:true});
for(const filename of ['index.html','style.css','manifest.webmanifest','sw.js','icon-192.png','icon-512.png','setup.html','setup.js','recovery.html','recovery.js'])copyFileSync('web/'+filename,'public/'+filename);
writeFileSync('public/app.js',qrBundle()+readFileSync('web/pdf.mjs','utf8').replace('export function makeCardPdf','function makeCardPdf')+'\n'+readFileSync('web/qr-client.js','utf8')+'\n'+readFileSync('web/app.js','utf8'));
