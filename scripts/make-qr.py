from pathlib import Path
from PIL import Image, ImageDraw
from reportlab.graphics.barcode import qrencoder
root=Path(__file__).resolve().parents[1]/"web"/"qr"
root.mkdir(exist_ok=True)
for n in range(1,9):
    token=f"YF-DEMO-{n:02d}"
    code=qrencoder.QRCode(None,qrencoder.QRErrorCorrectLevel.M)
    code.addData(token)
    code.make()
    modules=code.getModuleCount()
    scale=12
    quiet=4
    image=Image.new("L",((modules+2*quiet)*scale,)*2,255)
    draw=ImageDraw.Draw(image)
    for y in range(modules):
        for x in range(modules):
            if code.isDark(y,x):
                left=(x+quiet)*scale
                top=(y+quiet)*scale
                draw.rectangle((left,top,left+scale-1,top+scale-1),fill=0)
    image.save(root/f"{n}.png")
