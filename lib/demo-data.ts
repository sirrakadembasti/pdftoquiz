import {createHash} from 'node:crypto';
import {bucket,saveExamState} from './server';
import {attemptSummary,grade,type Question} from './quiz';

// Demo hesabının örnek içeriği. PDF standart Helvetica ile üretildiğinden metinlerde ğ, ş, ı, İ kullanılmaz.
type Item=[string,string[],number];
const math:Item[]=[['12 x 8 = ?',['86','96','98','108'],1],['2x + 5 = 17 ise x = ?',['4','5','6','7'],2],['3/4 + 1/2 = ?',['4/6','5/4','1','3/8'],1],['150 TL için %20 indirim kaç TL eder?',['20','25','30','35'],2],['Bir kenar 7 cm ise karenin alan ölçüsü kaç cm² olur?',['14','28','42','49'],3]];
const science:Item[]=[['Suyun formülü nedir?',['H2O','CO2','O2','NaCl'],0],['Su deniz seviyesinde kaç derecede kaynar?',['50','80','100','120'],2],['Fotosentez için gerekli gaz hangisidir?',['Oksijen','Karbondioksit','Azot','Helyum'],1],['En büyük gezegen hangisidir?',['Mars','Venüs','Jüpiter','Merkür'],2]];
export const DEMO_EXAMS=[
 {title:'Demo: Matematik denemesi',subject:'Matematik',duration:15,file:'demo-matematik.pdf',days:9,items:math,people:[['Ayşe Demir','BCBCD',412],['Mehmet Kaya','BCBCA',538],['Zeynep Arslan','BCACD',467],['Can Yıldız','BBBC-',610],['Elif Şahin','BCBAD',395],['Burak Çelik','ACABD',702],['Deniz Aydın','CC-CB',655],['Ece Koç','BCBCD',350]] as [string,string,number][]},
 {title:'Demo: Fen bilimleri quizi',subject:'Fen Bilimleri',duration:10,file:'demo-fen.pdf',days:3,items:science,people:[['Ayşe Demir','ACBC',240],['Mehmet Kaya','ACAC',301],['Zeynep Arslan','ACBC',198],['Elif Şahin','ACBA',276],['Burak Çelik','BCBC',333],['Ece Koç','ACB-',287]] as [string,string,number][]}
];
// Küçük, geçerli, tek sayfalık PDF (WinAnsi/Latin-1).
export function demoPdf(title:string,items:Item[]){const esc=(s:string)=>s.replace(/[\\()]/g,c=>'\\'+c);let y=780;const lines=[`BT /F1 16 Tf 56 ${y} Td (${esc(title)}) Tj ET`];y-=44;items.forEach(([q,options],i)=>{lines.push(`BT /F1 12 Tf 56 ${y} Td (${i+1}. ${esc(q)}) Tj ET`);y-=22;options.forEach((o,k)=>{lines.push(`BT /F1 12 Tf 74 ${y} Td (${'ABCDE'[k]}\\) ${esc(o)}) Tj ET`);y-=19;});y-=16;});
 const stream=lines.join('\n'),objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
 let pdf='%PDF-1.4\n';const offsets=objects.map((o,i)=>{const at=pdf.length;pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;return at;}),xref=pdf.length;pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return new Uint8Array(Buffer.from(pdf,'latin1'));}
export function demoQuestions(items:Item[]):Question[]{return items.map(([text,options,correct],i)=>({id:crypto.randomUUID(),number:i+1,sectionId:'s1',text,options,correct,page:1,reviewed:true,provenance:Object.fromEntries(['text','options','correct'].map(k=>[k,{source:'manual',confidence:1,page:1,warningCodes:[],locked:true}]))} as Question));}
// Hesapta hiç sınav kaydı yoksa örnek sınavları ve sonuçları yazar; var olan içeriğe dokunmaz.
export async function seedDemo(userId:string,now=Date.now()){const owner=createHash('sha256').update(userId).digest('hex');if((await bucket().list({prefix:`owned/${owner}/`,limit:1})).objects.length)return;
 for(const d of DEMO_EXAMS){const id=crypto.randomUUID(),created=now-d.days*86400000,questions=demoQuestions(d.items),sections=[{id:'s1',name:d.subject,order:0}];
  await bucket().put(`exams/${id}/source.pdf`,demoPdf(d.title,d.items),{httpMetadata:{contentType:'application/pdf'}});
  for(const [i,[name,marks,seconds]] of d.people.entries()){const at=created+(i+2)*3600000,answers=Object.fromEntries(questions.flatMap((q,k)=>marks[k]==='-'?[]:[[q.id,marks.charCodeAt(k)-65]]));const r={...grade(questions,answers,sections),id:crypto.randomUUID(),name,version:1,started:new Date(at-seconds*1000).toISOString(),submitted:new Date(at).toISOString(),seconds};await bucket().put(`exams/${id}/attempts/${r.id}.json`,JSON.stringify(r),{customMetadata:{s:JSON.stringify(attemptSummary(r))}});}
  await saveExamState({title:d.title,subject:d.subject,duration:d.duration,sections,questions,id,created:new Date(created).toISOString(),owner,version:1,hasPdf:true,pdfName:d.file});}}
