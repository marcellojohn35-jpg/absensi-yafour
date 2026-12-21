function qrImage(token){
 const code=new QRCode(-1,0);code.addData(token);code.make();const n=code.getModuleCount(),scale=5;
 const c=document.createElement('canvas');c.width=c.height=(n+8)*scale;const ctx=c.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
 return c.toDataURL('image/png')
}
