import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {students} from './fixture-roster.mjs';
import {makeCardPdf} from '../web/pdf.mjs';
const dir=mkdtempSync(join(tmpdir(),'yafour-pdf-'));
try{
 const data=JSON.parse(execFileSync('python',['-c',`import json,base64,io
from PIL import Image
p=json.load(open("web/qr-pack-0.json"))
result=[]
for n in range(1,11):
    im=Image.open(io.BytesIO(base64.b64decode(p[str(n)]))).convert("1")
    result.append({"width":im.width,"height":im.height,"hex":im.tobytes().hex()})
print(json.dumps(result))`],{encoding:'utf8'}));
 const cards=data.map((img,i)=>({...img,student:students[i]}));
 for(const [name,list,pages] of [['single',cards.slice(0,1),1],['class',cards,2]]){
  const file=join(dir,name+'.pdf');writeFileSync(file,makeCardPdf(list));
  const info=execFileSync('pdfinfo',[file],{encoding:'utf8'});
  assert.match(info,new RegExp('Pages:\\s+'+pages+'\\b'));
  const txt=execFileSync('pdftotext',[file,'-'],{encoding:'utf8'});
  for(const {student} of list)assert.ok(txt.includes('Kartu #'+student.id));
  execFileSync('pdftoppm',['-r','200','-png',file,join(dir,name)]);
 }
 // Decode QR from the actual rendered PDF, using ZBar, independent of generation.
 execFileSync('python',['-c',`import sys
from pathlib import Path
from ctypes import CDLL,c_void_p,c_uint,c_ulong,c_int,c_char_p,create_string_buffer
from ctypes.util import find_library
from PIL import Image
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
nextsym=bind('zbar_symbol_next',c_void_p,[c_void_p])
getdata=bind('zbar_symbol_get_data',c_char_p,[c_void_p])
def decode(path):
 im=Image.open(path).convert('L');raw=im.tobytes();buf=create_string_buffer(raw);img=create()
 try:
  fmt(img,int.from_bytes(b'Y800','little'));size(img,*im.size);data(img,buf,len(raw),None);scan(sc,img)
  sym=first(img);tokens=[]
  while sym:
   tokens.append(getdata(sym).decode());sym=nextsym(sym)
  return tokens
 finally:destroy(img)
root=Path(sys.argv[1])
single=sum([decode(p) for p in root.glob('single-*.png')],[])
group=sum([decode(p) for p in root.glob('class-*.png')],[])
assert single==['YF-DEMO-01'],single
assert sorted(group)==[f'YF-DEMO-{i:02d}' for i in range(1,11)],group
`,dir]);
 console.log('PASS: single PDF (1 page), 10-card PDF (2 pages), all 11 rendered QR codes independently decoded');
}finally{rmSync(dir,{recursive:true,force:true})}
