import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'package.json'));
const ts=require('typescript');const out=path.join(root,'.test-tmp/list/modules');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
for(const name of ['lib/question-quality.ts','lib/answer-key.ts','lib/hybrid.ts','lib/ai.ts','lib/provider-fetch.ts','lib/quiz.ts','lib/server.ts','lib/assets.ts','app/api/exams/route.ts','app/api/exams/[id]/route.ts']){const dest=path.join(out,name.replace(/\.tsx?$/,'.js'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,ts.transpileModule(fs.readFileSync(path.join(root,name),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText);}
fs.writeFileSync(path.join(out,'lib/storage.js'),`exports.sqliteBucket={put:(...a)=>global.__qaBucket.put(...a),get:(...a)=>global.__qaBucket.get(...a),list:(...a)=>global.__qaBucket.list(...a),delete:(...a)=>global.__qaBucket.delete(...a),putIfAbsent:(...a)=>global.__qaBucket.putIfAbsent(...a)};`);
fs.writeFileSync(path.join(out,'lib/session.js'),'exports.currentUser=async()=>global.__qaUser;');
class MemoryBucket{store=new Map();async put(k,v,opts={}){let bytes;if(typeof v==='string')bytes=new TextEncoder().encode(v);else if(v instanceof Uint8Array)bytes=v;else bytes=new Uint8Array(await new Response(v).arrayBuffer());this.store.set(k,{bytes,...opts});}async get(k){const o=this.store.get(k);if(!o)return null;return {...o,body:new ReadableStream({start(c){c.enqueue(o.bytes);c.close();}}),json:async()=>JSON.parse(new TextDecoder().decode(o.bytes))};}async delete(k){return this.store.delete(k);}async putIfAbsent(k,v){if(this.store.has(k))return false;this.store.set(k,{bytes:new TextEncoder().encode(v)});return true;}async list({prefix}){return {truncated:false,objects:[...this.store.entries()].filter(([k])=>k.startsWith(prefix)).map(([key,o])=>({key,customMetadata:o.customMetadata}))};}}
const load=name=>require(path.join(out,name));const exams=load('app/api/exams/route.js'),single=load('app/api/exams/[id]/route.js'),server=load('lib/server.js');
const origin='https://quiz.test',A={userId:'teacher-a',email:'a@example.test'},B={userId:'teacher-b',email:'b@example.test'};
const sample=extra=>({title:'Yaşam döngüsü',subject:'Test',duration:10,...extra,questions:[0,1,2].map(i=>({id:'q'+i,number:i+1,text:'Soru '+(i+1),options:['a','b','c','d'],correct:i,page:1,reviewed:true}))});
const form=(exam,pdf)=>{const f=new FormData();f.set('exam',JSON.stringify(exam));if(pdf)f.set('pdf',new File([pdf],'kaynak.pdf',{type:'application/pdf'}));return f;};
const ctxOf=id=>({params:Promise.resolve({id})});
const headers={Origin:origin};
const listAll=async(q='')=>(await (await exams.GET(new Request(origin+'/api/exams'+q))).json()).exams;
async function create(extra,pdf){global.__qaBucket=new MemoryBucket();global.__qaUser=A;const r=await exams.POST(new Request(origin+'/api/exams',{method:'POST',headers,body:form(sample(extra),pdf)}));assert.equal(r.status,201);const {id}=await r.json();return {id,ctx:ctxOf(id)};}
const edit=async(id)=>(await (await single.GET(new Request(origin+'/api/exams/'+id+'?action=edit'),ctxOf(id))).json()).exam;
const put=(id,exam,pdf,h=headers)=>single.PUT(new Request(origin+'/api/exams/'+id,{method:'PUT',headers:h,body:form(exam,pdf)}),ctxOf(id));
const del=(id,h=headers)=>single.DELETE(new Request(origin+'/api/exams/'+id,{method:'DELETE',headers:h}),ctxOf(id));
const patch=(id,body,h={...headers,'Content-Type':'application/json'})=>single.PATCH(new Request(origin+'/api/exams/'+id,{method:'PATCH',headers:h,body:typeof body==='string'?body:JSON.stringify(body)}),ctxOf(id));
const student=async(id,fn)=>{const before=global.__qaUser;global.__qaUser=null;try{return await fn();}finally{global.__qaUser=before;}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const page=async(q='',u=A)=>{global.__qaUser=u;const r=await exams.GET(new Request(origin+'/api/exams'+q));return {status:r.status,body:await r.json()};};
async function seed(n,extra=i=>({title:'Sınav '+String(i).padStart(3,'0'),subject:'Genel'})){global.__qaBucket=new MemoryBucket();global.__qaUser=A;const ids=[];for(let i=0;i<n;i++){const r=await exams.POST(new Request(origin+'/api/exams',{method:'POST',headers,body:form(sample(extra(i)))}));assert.equal(r.status,201);ids.push((await r.json()).id);await wait(2);}return ids;}

test('Liste sayfalama: varsayılan 24, en yeni önce; sayfalar kesintisiz ve tekrarsız; toplam/sayfa sayısı döner',async()=>{
 const ids=await seed(30);
 const p1=(await page()).body;assert.equal(p1.total,30);assert.equal(p1.pages,2);assert.equal(p1.page,1);assert.equal(p1.pageSize,24);assert.equal(p1.exams.length,24);
 assert.deepEqual(p1.exams.map(e=>e.id),ids.slice().reverse().slice(0,24),'en yeni önce');
 const p2=(await page('?page=2')).body;assert.equal(p2.exams.length,6);assert.deepEqual(p2.exams.map(e=>e.id),ids.slice().reverse().slice(24));
 assert.equal(new Set([...p1.exams,...p2.exams].map(e=>e.id)).size,30);
 assert.equal(p1.truncated,false);
});
test('Liste sayfalama: 100\'den fazla sınav kaybolmaz (eski davranış anahtar sırasıyla ilk 100\'ü alıyordu)',async()=>{
 const ids=await seed(105);const seen=[];for(let p=1;p<=3;p++){const b=(await page('?pageSize=50&page='+p)).body;assert.equal(b.total,105);assert.equal(b.pages,3);seen.push(...b.exams.map(e=>e.id));}
 assert.deepEqual(seen,ids.slice().reverse(),'105 sınavın hepsi, en yeni önce');
});
test('Liste sayfalama: geçersiz/aşırı parametreler kenetlenir',async()=>{
 const ids=await seed(5);
 assert.equal((await page('?page=0')).body.page,1);assert.equal((await page('?page=-3')).body.page,1);assert.equal((await page('?page=abc')).body.page,1);
 assert.equal((await page('?page=99')).body.page,1,'son sayfaya kenetlenir');assert.equal((await page('?page=99')).body.exams.length,5);
 assert.equal((await page('?pageSize=abc')).body.pageSize,24);assert.equal((await page('?pageSize=0')).body.pageSize,24);assert.equal((await page('?pageSize=100000')).body.pageSize,100);assert.equal((await page('?pageSize=2')).body.exams.length,2);
 const empty=await (async()=>{global.__qaBucket=new MemoryBucket();return (await page()).body;})();assert.deepEqual([empty.total,empty.pages,empty.page,empty.exams.length],[0,1,1,0]);
 assert.ok(ids.length===5);
});
test('Liste arama: ad ve derse göre, büyük/küçük harf ve Türkçe harf duyarsız; sayfalama arama sonucuna uygulanır',async()=>{
 await seed(30,i=>i<3?{title:'İstatistik '+i,subject:'Matematik'}:i<6?{title:'Fizik '+i,subject:'Fen'}:{title:'Sınav '+i,subject:'Genel'});
 assert.equal((await page('?q=istatistik')).body.total,3,'İ → i');assert.equal((await page('?q=İSTATİSTİK')).body.total,3);
 assert.equal((await page('?q='+encodeURIComponent('fen'))).body.total,3,'ders alanı');assert.equal((await page('?q=FEN')).body.total,3);
 assert.equal((await page('?q=yok-boyle-bir-sinav')).body.total,0);assert.equal((await page('?q=%20%20')).body.total,30,'boşluk araması filtre sayılmaz');
 const r=(await page('?q=sınav&pageSize=10&page=3')).body;assert.equal(r.total,24);assert.equal(r.pages,3);assert.equal(r.exams.length,4);
});
test('Liste: silinenler ayrı sayılır ve etkin sınav yerini almaz; başka öğretmenin sınavı görünmez; oturumsuz 401',async()=>{
 const ids=await seed(4);assert.equal((await del(ids[1])).status,200);
 assert.equal((await page()).body.total,3);const d=(await page('?deleted=1')).body;assert.equal(d.total,1);assert.equal(d.exams[0].id,ids[1]);
 assert.equal((await page('',B)).body.total,0,'başka öğretmen');assert.equal((await page('',null)).status,401);
});
