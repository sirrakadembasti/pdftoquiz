import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'package.json'));
const ts=require('typescript');const out=path.join(root,'.test-tmp/versions/modules');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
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
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const versions=(id,u=A)=>{global.__qaUser=u;return single.GET(new Request(origin+'/api/exams/'+id+'?action=versions'),ctxOf(id));};
const restore=(id,body,h={...headers,'Content-Type':'application/json'})=>single.POST(new Request(origin+'/api/exams/'+id+'?action=restore-version',{method:'POST',headers:h,body:typeof body==='string'?body:JSON.stringify(body)}),ctxOf(id));
const retitle=async(id,title,mutate=e=>e)=>{const e=await edit(id);e.title=title;assert.equal((await put(id,mutate(e))).status,200);};
const snapshotKeys=id=>[...global.__qaBucket.store.keys()].filter(k=>k.startsWith('exams/'+id+'/versions/')).sort();

test('Sürüm geçmişi: her güncelleme önceki tanımı saklar; liste yalnız sahibine açıktır ve cevap anahtarı sızmaz',async()=>{
 const {id}=await create({title:'Birinci'});assert.equal((await versions(id)).status,200);assert.deepEqual((await (await versions(id)).json()).versions,[],'ilk kayıtta geçmiş yok');
 await retitle(id,'İkinci');await retitle(id,'Üçüncü');
 const list=(await (await versions(id)).json());assert.deepEqual(list.versions.map(v=>[v.version,v.title,v.count]),[[2,'İkinci',3],[1,'Birinci',3]],'yeniden eskiye');assert.equal(list.current,3);
 assert.ok(list.versions.every(v=>typeof v.updated==='string'||typeof v.created==='string'||v.updated===undefined),'tarih alanı');
 assert.ok(!JSON.stringify(list).includes('"correct"'),'liste cevap anahtarı taşımaz');
 assert.equal((await versions(id,B)).status,403,'başka öğretmen göremez');assert.equal((await versions(id,null)).status,401,'oturumsuz göremez');
 global.__qaUser=null;const student=await single.GET(new Request(origin+'/api/exams/'+id),ctxOf(id));assert.ok(!(await student.text()).includes('Birinci'),'öğrenci görünümü eski sürümü içermez');
});
test('Sürüm geçmişi: yalnız son 10 sürüm tutulur',async()=>{
 const {id}=await create({title:'v1'});for(let i=2;i<=13;i++)await retitle(id,'v'+i);
 const list=(await (await versions(id)).json());assert.equal(list.current,13);assert.equal(list.versions.length,10);assert.deepEqual(list.versions.map(v=>v.version),[12,11,10,9,8,7,6,5,4,3]);assert.equal(snapshotKeys(id).length,10);
});
test('Sürüm geri alma: seçilen sürüm yeni sürüm olarak yazılır; kapatma/zamanlama ve sonuçlar korunur; geri almadan önceki hâl de saklanır',async()=>{
 const {id}=await create({title:'Eski'});await retitle(id,'Yeni');
 global.__qaUser=A;assert.equal((await patch(id,{closed:true})).status,200);
 const r=await restore(id,{version:1});assert.equal(r.status,200);const body=await r.json();assert.equal(body.version,3);
 const e=await edit(id);assert.equal(e.title,'Eski');assert.equal(e.version,3);assert.equal(e.closed,true,'kapatma korunur');assert.equal(e.id,id);
 const list=(await (await versions(id)).json());assert.deepEqual(list.versions.map(v=>[v.version,v.title]),[[2,'Yeni'],[1,'Eski']],'geri almadan önceki hâl (sürüm 2) saklandı');
 assert.equal((await restore(id,{version:2})).status,200);assert.equal((await edit(id)).title,'Yeni');
});
test('Sürüm geri alma: doğrulama, yetki, silinmiş sınav ve eşzamanlı güncelleme',async()=>{
 const {id}=await create({title:'A'});await retitle(id,'B');
 for(const bad of [{version:0},{version:'x'},{},{version:1.5},'{bozuk']){assert.equal((await restore(id,bad)).status,400,JSON.stringify(bad));}
 assert.equal((await restore(id,{version:99})).status,404,'olmayan sürüm');
 assert.equal((await restore(id,{version:1},{'Content-Type':'application/json'})).status,403,'Origin yoksa reddedilir');
 global.__qaUser=B;assert.equal((await restore(id,{version:1})).status,403);global.__qaUser=null;assert.equal((await restore(id,{version:1})).status,401);
 global.__qaUser=A;assert.equal((await restore(id,{version:1,baseVersion:1})).status,409,'eski sürümden açılmış arayüz');
 assert.equal((await restore(id,{version:1,baseVersion:2})).status,200);
 assert.equal((await del(id)).status,200);assert.equal((await restore(id,{version:1})).status,404,'silinmiş sınav');
});
test('Sürüm geçmişi görselleri: saklanan sürümlerin görselleri silinmez; hiçbir sürümde olmayan görsel silinir; geri alınca görsel gelir',async()=>{
 const {id}=await create({title:'Görselli'});const keysOf=()=>[...global.__qaBucket.store.keys()].filter(k=>k.startsWith('exams/'+id+'/assets/'));
 let e=await edit(id);e.questions[0]={...e.questions[0],image:png,visual:true};assert.equal((await put(id,e)).status,200);const first=keysOf();assert.equal(first.length,1);
 e=await edit(id);e.questions[0]={...e.questions[0],image:undefined,visual:false};assert.equal((await put(id,e)).status,200);
 assert.deepEqual(keysOf(),first,'sürüm 2 görseli taşıyor, görsel korunur');
 assert.equal((await restore(id,{version:2})).status,200);e=await edit(id);assert.match(e.questions[0].image,new RegExp('^/api/exams/'+id+'\\?action=asset&key='),'geri alınan sürümde görsel var');
 for(let i=0;i<11;i++)await retitle(id,'t'+i,x=>{x.questions[0]={...x.questions[0],image:undefined,visual:false};return x;});
 assert.equal(keysOf().length,0,'tüm saklanan sürümler görselsizse görsel temizlenir');
});
