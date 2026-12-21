// Small dependency-free PDF generator for synthetic, printable QR cards.
const pdfEscape=s=>String(s).replace(/[^ -~]/g,'?').replace(/[\\()]/g,'\\$&');
const pdfText=(x,y,size,value,font='F1',color='0.10 0.20 0.17')=>color+' rg BT /'+font+' '+size+' Tf '+x+' '+y+' Td ('+pdfEscape(value)+') Tj ET\n';
export function makeCardPdf(cards){
 if(!cards.length||cards.length>458)throw new Error('Jumlah kartu tidak valid.');
 const objects=['',''];
 const add=s=>{objects.push(s);return objects.length};
 const normal=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 const bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
 const pages=[];
 for(let start=0;start<cards.length;start+=8){
  const group=cards.slice(start,start+8);const images=[];let content='';
  for(const [i,card] of group.entries()){
   const {student,width,height,hex}=card;
   if(!Number.isInteger(width)||!Number.isInteger(height)||hex.length!==Math.ceil(width/8)*height*2||!/^[0-9a-f]+$/i.test(hex))throw new Error('Gambar QR tidak valid.');
   const stream=hex+'>';
   const image=add('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /ASCIIHexDecode /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
   images.push('/Q'+i+' '+image+' 0 R');
   const x=45+(i%2)*262,y=657-Math.floor(i/2)*172,w=242.65,h=153.07;
   content+='1 1 1 rg 0.65 0.72 0.68 RG 0.7 w '+x+' '+y+' '+w+' '+h+' re B\n';
   content+='0.06 0.20 0.16 rg '+x+' '+(y+h-32)+' '+w+' 32 re f\n';
   content+=pdfText(x+11,y+h-20,12,'Y.  ABSENSI YAFOUR','F2','1 1 1');
   content+='q 101 0 0 101 '+(x+6)+' '+(y+10)+' cm /Q'+i+' Do Q\n';
   const name=student.name.slice(0,48),words=name.split(' '),lines=[];let line='';
   for(const word of words){if(line&&line.length+word.length+1>19){lines.push(line);line=word}else line+=(line?' ':'')+word}
   if(line)lines.push(line);
   lines.slice(0,2).forEach((l,n)=>content+=pdfText(x+111,y+98-n*14,11,l,'F2'));
   content+=pdfText(x+111,y+65,10,'Kelas '+student.kelas);
   content+=pdfText(x+111,y+48,9,'Kartu #'+student.id);
   content+=pdfText(x+111,y+21,8,'KARTU DEMO','F2','0.35 0.42 0.38');
  }
  content+=pdfText(45,38,8,'Data fiktif - bukan kartu resmi sekolah.');
  const cid=add('<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
  pages.push(add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 '+normal+' 0 R /F2 '+bold+' 0 R >> /XObject << '+images.join(' ')+' >> >> /Contents '+cid+' 0 R >>'));
 }
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';
 objects[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map(p=>p+' 0 R').join(' ')+'] >>';
 let pdf='%PDF-1.4\n';const offsets=[0];
 for(const [i,obj] of objects.entries()){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'}
 const xref=pdf.length;
 pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return pdf;
}
