from pathlib import Path
from PIL import Image, ImageDraw
from reportlab.graphics.barcode import qrencoder
import base64, io, json
root=Path(__file__).resolve().parents[1]/"web"
bundle={}
for n in range(1,459):
    token=f"YF-DEMO-{n:02d}"
    code=qrencoder.QRCode(None,qrencoder.QRErrorCorrectLevel.M)
    code.addData(token)
    code.make()
    modules=code.getModuleCount()
    scale=5
    quiet=4
    image=Image.new("1",((modules+2*quiet)*scale,)*2,1)
    draw=ImageDraw.Draw(image)
    for y in range(modules):
        for x in range(modules):
            if code.isDark(y,x):
                left=(x+quiet)*scale
                top=(y+quiet)*scale
                draw.rectangle((left,top,left+scale-1,top+scale-1),fill=0)
    buffer=io.BytesIO()
    image.save(buffer,format="PNG",optimize=True)
    bundle[str(n)]=base64.b64encode(buffer.getvalue()).decode()
# Bounded bundles keep source changes manageable.
for i in range(0,458,50):
    subset={str(n):bundle[str(n)] for n in range(i+1,min(i+51,459))}
    (root/f"qr-pack-{i//50}.json").write_text(json.dumps(subset,separators=(',',':')))
