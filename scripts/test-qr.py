"""Independently decode each generated QR PNG using libzbar."""
from pathlib import Path
import base64, io, json
from ctypes import CDLL,c_void_p,c_uint,c_ulong,c_int,c_char_p,create_string_buffer
from ctypes.util import find_library
from PIL import Image
lib=CDLL(find_library('zbar'))
def bind(name,result,args):
    f=getattr(lib,name); f.restype=result; f.argtypes=args; return f
scanner_create=bind('zbar_image_scanner_create',c_void_p,[])
scanner_destroy=bind('zbar_image_scanner_destroy',None,[c_void_p])
image_create=bind('zbar_image_create',c_void_p,[])
image_destroy=bind('zbar_image_destroy',None,[c_void_p])
set_format=bind('zbar_image_set_format',None,[c_void_p,c_ulong])
set_size=bind('zbar_image_set_size',None,[c_void_p,c_uint,c_uint])
set_data=bind('zbar_image_set_data',None,[c_void_p,c_void_p,c_ulong,c_void_p])
scan=bind('zbar_scan_image',c_int,[c_void_p,c_void_p])
first=bind('zbar_image_first_symbol',c_void_p,[c_void_p])
data=bind('zbar_symbol_get_data',c_char_p,[c_void_p])
scanner=scanner_create()
try:
    root=Path(__file__).resolve().parents[1]/'web'
    packs={}
    for p in root.glob('qr-pack-*.json'): packs.update(json.loads(p.read_text()))
    assert len(packs)==458
    for n in range(1,459):
        with Image.open(io.BytesIO(base64.b64decode(packs[str(n)]))) as im:
            im=im.convert('L'); raw=im.tobytes(); buffer=create_string_buffer(raw)
            img=image_create()
            try:
                set_format(img,int.from_bytes(b'Y800','little'))
                set_size(img,*im.size)
                set_data(img,buffer,len(raw),None)
                assert scan(scanner,img)==1, f'QR {n} did not decode'
                assert data(first(img)).decode()==f'YF-DEMO-{n:02d}'
            finally: image_destroy(img)
finally: scanner_destroy(scanner)
print('PASS: 458/458 QR PNGs decoded by independent ZBar library with expected payloads')
