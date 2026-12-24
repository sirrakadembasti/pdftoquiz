// Sentetik dijital sınav (tests/fixtures/repeated-body.pdf, üreteç: scripts/fixtures/repeated-body.mjs) gerçek dönüşüm hattından geçer.
// Koruduğu hata: farklı sayfalarda aynı yere denk gelen soru satırları üst/alt bilgi sanılıp siliniyor, özet ise "sorun yok" diyordu.
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {test} from 'node:test';import assert from 'node:assert/strict';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),require=createRequire(path.join(root,'package.json')),ts=require('typescript');
const out=path.join(root,'.test-tmp/qa/repeated-body-modules');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
for(const name of ['conversion-diagnostics','question-quality','ai','hybrid','answer-key','quiz','pdf-layout','pdf-import'])fs.writeFileSync(path.join(out,name+'.js'),ts.transpileModule(fs.readFileSync(path.join(root,'lib/'+name+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const load=n=>require(path.join(out,n+'.js')),importer=load('pdf-import'),quiz=load('quiz'),layout=load('pdf-layout'),quality=load('question-quality'),hybrid=load('hybrid');
const pdfReq=createRequire(require.resolve('pdfjs-dist/package.json')),canvasLib=pdfReq('@napi-rs/canvas');global.DOMMatrix=canvasLib.DOMMatrix;global.Path2D=canvasLib.Path2D;global.ImageData=canvasLib.ImageData;
const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
global.document={createElement:()=>canvasLib.createCanvas(1,1)};global.Image=canvasLib.Image;
const {questions,shared,sections}=await import('../scripts/fixtures/repeated-body.mjs');
const doc=await pdf.getDocument({data:new Uint8Array(fs.readFileSync(path.join(root,'tests/fixtures/repeated-body.pdf'))),standardFontDataUrl:path.join(root,'node_modules/pdfjs-dist/standard_fonts').replaceAll('\\','/')+'/'}).promise;
const result=await importer.convertPDF(doc,{mode:'local',engine:pdf,cancelled:()=>false,progress:()=>{},ai:()=>{throw Error('AI çalışmamalı');},ocr:()=>{throw Error('OCR çalışmamalı');}});await doc.destroy();
const flat=s=>s.replace(/\s+/g,' ').trim(),join=lines=>flat(lines.join(' ').replace(/(\p{L})- (?=\p{Ll})/gu,'$1'));
const exam={title:'Deneme',subject:'Mevzuat',duration:20,...result};

test('Tekrarlanan soru satırları kaybolmaz: 12 sorunun gövdesi ve şıkları kaynakla birebir aynı',()=>{
 for(const [i,q] of questions.entries()){const got=result.questions.find(x=>x.number===i+1);assert.ok(got,'Soru '+(i+1));
  assert.equal(flat(got.text),join(q.stem),'Soru '+(i+1)+' gövde');assert.deepEqual(got.options.map(flat),q.options.map(join),'Soru '+(i+1)+' şıklar');}
});
test('Gerçek üst/alt bilgi hiçbir soruya karışmaz ve boşuna uyarı üretmez',()=>{
 for(const q of result.questions){assert.doesNotMatch([q.text,...q.options].join(' '),/ÖRNEK KURUM SINAVI|Diğer sayfaya/);if(q.number<=12)assert.deepEqual(q.warnings||[],[],'Soru '+q.number);}
});
test('Ortak bilgi soru sanılmaz; tablo satır satır iki soruya da eklenir ve uyarı taşır',()=>{
 assert.equal(result.questions.length,14);
 for(const [i,s] of shared.questions.entries()){const q=result.questions.find(x=>x.number===shared.from+i);
  assert.ok(q.text.includes(shared.rows.map(r=>r.join(' | ')).join('\n')),q.text);assert.ok(flat(q.text).endsWith(join(s.stem)));assert.deepEqual(q.options.map(flat),s.options.map(join));
  assert.ok(q.warnings.some(w=>/Ortak bilgi \(13–14/.test(w)));}
});
test('Kapaktaki ALANLAR / SORU SAYISI tablosu bölümleri verir',()=>{
 assert.deepEqual(result.sections.map(s=>[s.name,s.expectedCount]),sections);
 for(const q of result.questions)assert.equal(q.sectionId,result.sections[q.number<=7?0:1].id,'Soru '+q.number);
});
test('Özet ile önizleme kapısı aynı sonucu verir: metin gösteriminde boş şık, görseli olsa da sorundur',()=>{
 assert.deepEqual(quiz.examIssues(exam,'preview').map(i=>i.message),[]);
 const s=quiz.solutionSummary(exam);assert.equal(s.withContent,14);
 const broken={...exam,questions:exam.questions.map((q,i)=>i?q:{...q,options:['',...q.options.slice(1)],optionImages:q.options.map(()=>'data:image/png;base64,eA==')})};
 assert.ok(quiz.examIssues(broken,'preview').length>0);assert.equal(quiz.solutionSummary(broken).withContent,13);
 assert.ok(quality.warningClasses(broken.questions[0]).structural.includes('EMPTY_OPTION'));assert.ok(hybrid.qualityPlan(broken).targets.some(t=>t.questionId===broken.questions[0].id));
});
const line=(text,x,y,w=.4,h=.013)=>({text,x,y,w,h});
test('isBodyLine: soruya bağlı satır gövdedir; tek başına duran, farklı puntolu veya en kenardaki satır değildir',()=>{
 const body=line('biri değildir?',.09,.83),page=[line('5. Aşağıdakilerden hangisi',.07,.8),line('birimlerden',.09,.8135),body,line('A) bir',.09,.85)];
 assert.equal(layout.isBodyLine(body,page),true);
 const foot=line('Diğer sayfaya geçiniz.',.07,.9);assert.equal(layout.isBodyLine(foot,[line('A) bir',.09,.6),foot]),false);
 const small=line('Diğer sayfaya geçiniz.',.07,.9,.2,.008);assert.equal(layout.isBodyLine(small,[line('D) son',.07,.884),small]),false);
 const head=line('ÖRNEK SINAV',.07,.04);assert.equal(layout.isBodyLine(head,[head,line('1. Soru',.07,.07)]),false);
 const title=line('MATEMATİK TESTİ',.07,.08);assert.equal(layout.isBodyLine(title,[title,line('1. Soru',.07,.11)]),false);
});
test('Matematikte satır sonu eksi işareti tire sanılıp silinmez',()=>{
 const t=layout.composeTextLines([line('x = ab -',.07,.3),line('cd ifadesi kaçtır?',.07,.3165)]).text;assert.match(t,/ab -/);
});
