import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'package.json'));
const ts=require('typescript');const out=path.join(root,'.test-tmp/purge/modules');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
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
const view=id=>single.GET(new Request(origin+'/api/exams/'+id),ctxOf(id));
const start=id=>single.POST(new Request(origin+'/api/exams/'+id+'?action=start',{method:'POST',headers}),ctxOf(id));
const submit=(id,token,name='Ayşe')=>single.POST(new Request(origin+'/api/exams/'+id,{method:'POST',headers,body:JSON.stringify({name,answers:{q0:0,q1:1,q2:2},token})}),ctxOf(id));
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const purge=(id,body,h={...headers,'Content-Type':'application/json'})=>single.DELETE(new Request(origin+'/api/exams/'+id+'?action=purge',{method:'DELETE',headers:h,body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)}),ctxOf(id));
const keysOf=id=>[...global.__qaBucket.store.keys()].filter(k=>k.startsWith('exams/'+id+'/'));
const another=async(title)=>{const r=await exams.POST(new Request(origin+'/api/exams',{method:'POST',headers,body:form(sample({title}))}));assert.equal(r.status,201);return (await r.json()).id;};
async function populated(){const {id}=await create({title:'Silinecek sınav'},new TextEncoder().encode('%PDF-1.4 kaynak'));
 let e=await edit(id);e.questions[0]={...e.questions[0],image:png,visual:true};assert.equal((await single.PUT(new Request(origin+'/api/exams/'+id,{method:'PUT',headers,body:form(e)}),ctxOf(id))).status,200);
 const t=await (await student(id,()=>start(id))).json();assert.equal((await student(id,()=>submit(id,t.token))).status,200);
 return id;}

test('Kalıcı silme: yalnız önce silinmiş (yumuşak) sınavda ve başlık doğrulanınca çalışır',async()=>{
 const id=await populated();const before=keysOf(id).length;assert.ok(before>5);
 assert.equal((await purge(id,{title:'Silinecek sınav'})).status,400,'silinmemiş sınav kalıcı silinmez');assert.equal(keysOf(id).length,before);
 assert.equal((await del(id)).status,200);
 for(const bad of [undefined,{},{title:'başka'},{title:''},'{bozuk'])assert.equal((await purge(id,bad)).status,400,JSON.stringify(bad));
 assert.equal(keysOf(id).length,before,'hatalı isteklerde hiçbir şey silinmez');
});
test('Kalıcı silme: tanım, PDF, görseller, sürümler, sonuçlar, belirteçler ve liste kaydı silinir; başka sınav etkilenmez',async()=>{
 const id=await populated();const other=await another('Dokunulmayacak');const otherKeys=keysOf(other);
 assert.ok(keysOf(id).some(k=>k.includes('/attempts/')),'sonuç var');assert.ok(keysOf(id).some(k=>k.includes('/versions/')),'sürüm var');assert.ok(keysOf(id).some(k=>k.includes('/assets/')),'görsel var');assert.ok(keysOf(id).some(k=>k.endsWith('source.pdf')),'PDF var');
 assert.equal((await del(id)).status,200);
 const r=await purge(id,{title:'Silinecek sınav'});assert.equal(r.status,200);assert.deepEqual(await r.json(),{id,purged:true});
 assert.deepEqual(keysOf(id),[],'exams/{id}/ altında hiçbir şey kalmaz');
 assert.ok(![...global.__qaBucket.store.keys()].some(k=>k.startsWith('owned/')&&k.endsWith('/'+id)),'liste kaydı silinir');
 assert.deepEqual(keysOf(other),otherKeys,'başka sınav değişmez');
 assert.equal((await listAll('?deleted=1')).length,0);assert.deepEqual((await listAll()).map(e=>e.id),[other]);
 assert.equal((await single.GET(new Request(origin+'/api/exams/'+id+'?action=edit'),ctxOf(id))).status,404);assert.equal((await student(id,()=>view(id))).status,404);
 assert.equal((await purge(id,{title:'Silinecek sınav'})).status,404,'ikinci kez: sınav yok');
});
test('Kalıcı silme: yalnız sahibi, oturum ve Origin gerekir',async()=>{
 const id=await populated();assert.equal((await del(id)).status,200);const before=keysOf(id).length;
 global.__qaUser=B;assert.equal((await purge(id,{title:'Silinecek sınav'})).status,403);global.__qaUser=null;assert.equal((await purge(id,{title:'Silinecek sınav'})).status,401);
 global.__qaUser=A;assert.equal((await purge(id,{title:'Silinecek sınav'},{'Content-Type':'application/json'})).status,400,'Origin yoksa reddedilir');
 assert.equal(keysOf(id).length,before,'yetkisiz isteklerde hiçbir şey silinmez');
});
