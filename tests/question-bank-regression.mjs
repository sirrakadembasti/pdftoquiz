// Sentetik soru bankası çıktısı (tests/fixtures/question-bank.pdf, üreteç: scripts/fixtures/question-bank.mjs) gerçek dönüşüm hattından geçer.
// Koruduğu hatalar: künyenin şıkka yapışması, aşağı kaymış numarada ilk satırın kaybı, boş E şıkkı, cevap çemberinin öğrenciye sızması,
// alt simge/alt çizgi kaybı, soru içine yazılmış ortak tablo ve sessizce düşen resimler.
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {test} from 'node:test';import assert from 'node:assert/strict';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),require=createRequire(path.join(root,'package.json')),ts=require('typescript');
const out=path.join(root,'.test-tmp/qa/question-bank-modules');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
for(const name of ['conversion-diagnostics','question-quality','ai','hybrid','answer-key','quiz','pdf-layout','pdf-import'])fs.writeFileSync(path.join(out,name+'.js'),ts.transpileModule(fs.readFileSync(path.join(root,'lib/'+name+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const load=n=>require(path.join(out,n+'.js')),importer=load('pdf-import'),quiz=load('quiz'),layout=load('pdf-layout'),quality=load('question-quality'),hybrid=load('hybrid');
const pdfReq=createRequire(require.resolve('pdfjs-dist/package.json')),canvasLib=pdfReq('@napi-rs/canvas');global.DOMMatrix=canvasLib.DOMMatrix;global.Path2D=canvasLib.Path2D;global.ImageData=canvasLib.ImageData;
const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
global.document={createElement:()=>canvasLib.createCanvas(1,1)};global.Image=canvasLib.Image;
const {questions,shared,label}=await import('../scripts/fixtures/question-bank.mjs');
const doc=await pdf.getDocument({data:new Uint8Array(fs.readFileSync(path.join(root,'tests/fixtures/question-bank.pdf'))),standardFontDataUrl:path.join(root,'node_modules/pdfjs-dist/standard_fonts').replaceAll('\\','/')+'/'}).promise;
const result=await importer.convertPDF(doc,{mode:'local',engine:pdf,cancelled:()=>false,progress:()=>{},ai:()=>{throw Error('AI çalışmamalı');},ocr:()=>{throw Error('OCR çalışmamalı');}});
const subs=s=>s.replace(/\{(\d+)\}/g,(_,d)=>[...d].map(c=>'₀₁₂₃₄₅₆₇₈₉'[c]).join('')),flat=s=>s.replace(/\s+/g,' ').trim(),byNumber=n=>result.questions.find(q=>q.number===n);
const exam={title:'Deneme',subject:'Depo',duration:20,...result};
const ink=async src=>{const im=await canvasLib.loadImage(src),c=canvasLib.createCanvas(im.width,im.height),x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<128)n++;return n;};

test('Her sorunun gövdesi eksiksizdir: aşağı kaymış numaranın üstündeki ilk satır önceki soruya kaymaz',()=>{
 assert.deepEqual(result.questions.map(q=>q.number),questions.map((_,i)=>i+1));
 for(const [i,s] of questions.entries()){const got=flat(byNumber(i+1).text),want=flat(subs(s.stem.join(' ')));if(s.shared||i+1===shared.to)assert.ok(got.endsWith(want),got);else assert.equal(got,want,'Soru '+(i+1));}
});
test('Künye satırı ve hep boş basılan E şıkkı içerik sayılmaz: dört şık, birebir metin',()=>{
 for(const [i,s] of questions.entries())assert.deepEqual(byNumber(i+1).options.map(flat),s.options.map(subs),'Soru '+(i+1));
 assert.ok(!JSON.stringify(result.questions.map(q=>[q.text,q.options])).includes(label));
 assert.ok(result.warnings.some(w=>/E şıkkı 12 soruda boş/.test(w)));assert.ok(result.warnings.some(w=>/künye/.test(w)));
});
test('Çemberli şık yalnız öneridir: doğru okunur, kendiliğinden uygulanmaz, öğretmen onayıyla aktarılır',()=>{
 for(const [i,s] of questions.entries()){const q=byNumber(i+1);assert.equal(q.correct,null);assert.deepEqual(q.answerSuggestion,{options:[s.answer],source:'pdf-outline-mark',partial:true},'Soru '+(i+1));}
 assert.equal(result.pdfAnswerKey.source,'pdf-option-marks');assert.deepEqual(result.pdfAnswerKey.conflicts,[]);
 const applied=load('answer-key').applyDetectedPdfAnswers(exam);assert.deepEqual(applied.questions.map(q=>q.correct),questions.map(q=>q.answer));
});
test('Çember öğrenci görsellerinden silinir, öğretmen kaynağında kalır; öğrenci verisinde öneri yoktur',async()=>{
 for(const n of [1,4,8]){const q=byNumber(n),safe=quiz.protectedImages(q),a=questions[n-1].answer;
  for(let j=0;j<4;j++){const source=await ink(q.optionImages[j]),student=await ink(safe.options[j]);if(j===a&&n!==8)assert.ok(student<source-60,`Soru ${n} şık ${j}: ${student}/${source}`);else assert.ok(Math.abs(student-source)<=source*.35+5,`Soru ${n} şık ${j}: ${student}/${source}`);assert.ok(student>0);}}
 const student=JSON.stringify(quiz.studentExam({...exam,id:'x',questions:exam.questions.map(q=>({...q,correct:0,reviewed:true}))}));assert.doesNotMatch(student,/answerSuggestion|pdf-outline-mark|pdf-option-marks|pdfAnswerKey/);
});
test('Çembersiz çizim: çember silinir, harf ve metin yerinde kalır; işlem sırası uyuşmazsa alan beyazlatılır',async()=>{
 const page=await doc.getPage(1),viewport=page.getViewport({scale:2}),marks=await importer.answerMarks(page,pdf);assert.equal(marks.boxes.length,6);
 const draw=async clean=>{const c=canvasLib.createCanvas(viewport.width,viewport.height),params={canvasContext:c.getContext('2d'),viewport};if(clean)await importer.renderWithoutMarks(page,pdf,params);else await page.render(params).promise;return c;};
 const dark=(c,b)=>{const d=c.getContext('2d').getImageData(Math.floor(b.x*c.width),Math.floor(b.y*c.height),Math.ceil(b.w*c.width),Math.ceil(b.h*c.height)).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<128)n++;return n;};
 const plain=await draw(false),clean=await draw(true);
 for(const b of marks.boxes){const top={x:b.x+b.w*.3,y:b.y-.001,w:b.w*.4,h:.003};assert.ok(dark(plain,top)>5);assert.equal(dark(clean,top),0);assert.ok(dark(clean,b)>10);}
 const total=marks.total;marks.total=-1;try{const wiped=await draw(true);for(const b of marks.boxes)assert.equal(dark(wiped,b),0);}finally{marks.total=total;}
});
test('Harflerin çoğu çemberliyse çember cevap değil biçimdir',async()=>{
 const O=pdf.OPS,items=['a) bir','b) iki','c) üç','d) dört'].map((str,i)=>({str,width:40,transform:[10,0,0,10,100,700-i*20]})),ring=i=>[O.stroke,[new Float32Array([0,0,0,...Array(4).fill([2,0,0,0,0,0,0]).flat()])],[94,696-i*20,116,712-i*20]];
 const page=n=>({getTextContent:async()=>({items}),getViewport:()=>({width:600,height:800,transform:[1,0,0,-1,0,800]}),getOperatorList:async()=>({fnArray:Array(n).fill(O.constructPath),argsArray:Array.from({length:n},(_,i)=>ring(i))})});
 assert.equal((await importer.answerMarks(page(1),pdf)).boxes.length,1);assert.equal((await importer.answerMarks(page(4),pdf)).boxes.length,0);
});
test('Cümlenin yalnız çizili bölümü altı çizili kalır',()=>{const q=byNumber(2);assert.deepEqual(q.textMarks.filter(m=>m.underline).map(m=>q.text.slice(m.start,m.end)),['değildir']);});
test('Geniş satır aralığı cümleyi paragraflara bölmez; kod satırları birleşmez',()=>{
 assert.equal(byNumber(7).text,questions[6].stem.join(' '));assert.ok(byNumber(3).text.startsWith('kutu = 7;\nraf = kutu + 2;'));
 const line=(text,y,w)=>({text,x:.1,y,w,h:.012});assert.match(layout.composeTextLines([line('A=5',.1,.03),line('if A>5 then MsgBox(1)',.122,.3)]).text,/A=5\n/);
 assert.equal(layout.composeTextLines([line('3',.1,.01),line('4',.122,.01),line('5',.144,.01)]).text.replace(/\n+/g,'|'),'3|4|5');
 assert.match(layout.composeTextLines([line('Function X (ByVal Sayi As Double) As Double',.1,.35),line('Dim A As Short',.122,.12)]).text,/Double\n+Dim/);
});
test('İlk sorunun içine yazılmış ortak bilgi ve tablo aralıktaki her soruya eklenir',()=>{
 for(let n=shared.from;n<=shared.to;n++){const q=byNumber(n);assert.ok(q.text.startsWith(shared.lead),q.text);assert.ok(q.text.includes(shared.rows.map(r=>r.join(' | ')).join('\n')));assert.ok(q.warnings.some(w=>/Ortak bilgi \(9–10/.test(w)));}
 assert.ok(!byNumber(8).text.includes('tabloya')&&!byNumber(11).text.includes('tabloya'));
});
test('Resimli gövde görsel gösterilir, resimli şıklar uyarı taşır; resimsiz sorular uyarısızdır',()=>{
 assert.equal(byNumber(6).questionDisplay,'image');assert.equal(quiz.displayAvailability(byNumber(6)).question,true);
 assert.equal(byNumber(8).hasFigure,true);assert.equal(byNumber(8).markerFreeOptions,true);assert.ok(byNumber(8).warnings.some(w=>w.startsWith('FIGURE_OPTIONS')));
 for(const n of [1,2,3,4,5,7,11,12])assert.deepEqual(byNumber(n).warnings||[],[],'Soru '+n);
});
test('Önizleme yalnız resimli şıkta karar ister; görsel gösterim seçilince kapı açılır',()=>{
 assert.deepEqual([...new Set(quiz.examIssues(exam,'preview').map(i=>i.number??i.questionNumber??byNumber(8).number))],[8]);
 const chosen={...exam,questions:exam.questions.map(q=>q.number===8?{...q,optionDisplay:'image'}:q)};assert.deepEqual(quiz.examIssues(chosen,'preview').map(i=>i.message),[]);
});
test('Kapılar: tek tük boş kalan E ve seyrek künye olduğu gibi kalır; yerleşmeyen satır bildirilir',()=>{
 const line=(text,x,y,w=.3)=>({text,x,y,w,h:.012}),full=(n,y,e)=>[line(n+'. Soru',.05,y),...['A','B','C','D'].map((c,i)=>line(c+') şık',.07,y+.02*(i+1))),line('E)'+(e?' '+e:''),.07,y+.1)];
 const mixed=[[...full(1,.1,'dolu'),...full(2,.3,'dolu'),...full(3,.5,'')]];assert.equal(layout.dropUnusedOption(mixed),null);assert.ok(!mixed[0].some(l=>l.dropped));
 const empty=[[...full(1,.1,''),...full(2,.3,''),...full(3,.5,'')]];assert.equal(layout.dropUnusedOption(empty).count,3);
 const drawn=[[...full(1,.1,''),...full(2,.3,''),...full(3,.5,'')]];assert.equal(layout.dropUnusedOption(drawn,[[.2,.4,.6].map(y=>({x:.1,y,w:.05,h:.012}))]),null);
 assert.equal(layout.dropQuestionLabels([[line('[ 1 ]',.05,.085,.03),...full(1,.1,'a'),...full(2,.3,'a'),...full(3,.5,'a')]]),null);
 const lines=[line('1. Soru gövdesi',.05,.1),line('Kaybolan cümle burada',.05,.2)];assert.deepEqual(layout.unplacedLines(lines,new Set(),['Soru gövdesi'],()=>0).map(l=>l.text),['Kaybolan cümle burada']);
});
test.after(()=>doc.destroy());
