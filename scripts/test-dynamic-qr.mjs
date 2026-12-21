import {qrBundle} from './qr-bundle.mjs';
import {makeCardPdf} from '../web/pdf.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
const QR=Function(qrBundle()+'return QRCode')();
const dir=mkdtempSync(join(tmpdir(),'yafour-qr-p0-'));
try{
 const cards=Array.from({length:12},(_,i)=>{
  const token='YF-'+randomBytes(24).toString('hex');const q=new QR(-1,0);q.addData(token);q.make();
  const n=q.getModuleCount(),width=(n+8)*5,stride=Math.ceil(width/8),bytes=Buffer.alloc(stride*width);
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){const row=Math.floor(y/5)-4,col=Math.floor(x/5)-4;if(row<0||col<0||row>=n||col>=n||!q.isDark(row,col))bytes[y*stride+(x>>3)]|=128>>(x%8)}
  return {student:{id:i+1,name:'Siswa Demo '+(i+1),kelas:'XI-4',token},width,height:width,hex:bytes.toString('hex')}
 });
 const pdf=join(dir,'cards.pdf');writeFileSync(pdf,makeCardPdf(cards));execFileSync('pdftoppm',['-r','200','-png',pdf,join(dir,'qr')]);
 // Reuse independent libzbar decoding against PDF pages.
 const decoded=execFileSync('python',['-c',`from ctypes import CDLL,c_void_p,c_int,c_uint,c_ulong,c_char_p,create_string_buffer
from ctypes.util import find_library
from PIL import Image
from pathlib import Path
import sys,json
lib=CDLL(find_library('zbar'))
def bind(n,r,a):
 f=getattr(lib,n);f.restype=r;f.argtypes=a;return f
sc=bind('zbar_image_scanner_create',c_void_p,[])()
create=bind('zbar_image_create',c_void_p,[])
destroy=bind('zbar_image_destroy',None,[c_void_p])
fmt=bind('zbar_image_set_format',None,[c_void_p,c_ulong])
size=bind('zbar_image_set_size',None,[c_void_p,c_uint,c_uint])
data=bind('zbar_image_set_data',None,[c_void_p,c_void_p,c_ulong,c_void_p])
scan=bind('zbar_scan_image',c_int,[c_void_p,c_void_p])
first=bind('zbar_image_first_symbol',c_void_p,[c_void_p])
nxt=bind('zbar_symbol_next',c_void_p,[c_void_p])
val=bind('zbar_symbol_get_data',c_char_p,[c_void_p])
out=[]
for p in Path(sys.argv[1]).glob('qr-*.png'):
 im=Image.open(p).convert('L');raw=im.tobytes();buf=create_string_buffer(raw);img=create()
 try:
  fmt(img,int.from_bytes(b'Y800','little'));size(img,*im.size);data(img,buf,len(raw),None);scan(sc,img);sym=first(img)
  while sym:out.append(val(sym).decode());sym=nxt(sym)
 finally:destroy(img)
print(json.dumps(out))`,dir],{encoding:'utf8'});
 const actual=JSON.parse(decoded).sort(),expected=cards.map(c=>c.student.token).sort();
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Dynamic QR decode mismatch: '+actual.length+'/'+expected.length);
 console.log('PASS: 12/12 randomly generated long tokens decoded from rendered PDF');
}finally{rmSync(dir,{recursive:true,force:true})}
