// AI sağlayıcı ayarları: serbest adres (SSRF kapıları), model listesi, sağlayıcı farkları ve hesapta şifreli anahtar. Gerçek sağlayıcı çağrılmaz.
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import assert from 'node:assert/strict';import {test} from 'node:test';import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),require=createRequire(path.join(root,'package.json')),ts=require('typescript');
const work=path.join(root,'.test-tmp/ai-settings');fs.mkdirSync(work,{recursive:true});
const data=path.join(work,'data-'+process.pid);fs.rmSync(data,{recursive:true,force:true});fs.mkdirSync(data);
process.env.DATABASE_URL='file:'+path.join(data,'quiz.db').replaceAll('\\','/');process.env.APP_ORIGIN='';process.env.DEMO_PASSWORD='demo-parolasi-123';process.env.DEMO_EMAIL='demo@example.test';delete process.env.AI_ALLOW_LOCAL;
const out=path.join(work,'modules');fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
for(const name of ['lib/db.ts','lib/storage.ts','lib/local-auth.ts','lib/server.ts','lib/quiz.ts','lib/answer-key.ts','lib/hybrid.ts','lib/question-quality.ts','lib/ai.ts','lib/ai-settings.ts','lib/ai-catalog.ts','lib/provider-fetch.ts','lib/demo.ts','app/api/ai/route.ts','app/api/ai/models/route.ts','app/api/ai/settings/route.ts']){const dest=path.join(out,name.replace(/\.ts$/,'.js'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,ts.transpileModule(fs.readFileSync(path.join(root,name),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText);}
fs.writeFileSync(path.join(out,'lib/session.js'),'exports.currentUser=async()=>global.__user;');
const load=n=>require(path.join(out,n)),ai=load('lib/ai.js'),net=load('lib/provider-fetch.js'),{aiProviders}=load('lib/ai-catalog.js'),settings=load('app/api/ai/settings/route.js'),models=load('app/api/ai/models/route.js'),route=load('app/api/ai/route.js'),{db}=load('lib/db.js'),demo=load('lib/demo.js');
const origin='https://quiz.test',OPENAI='https://api.openai.com/v1',SECRET='sk-gizli-anahtar-12345',image='data:image/png;base64,eA==';
const user=id=>{global.__user=id?{userId:id,name:id,email:id+'@example.test'}:null;};
const call=(fn,method='GET',body,headers={Origin:origin})=>fn(new Request(origin+'/api/ai',{method,headers,body:body&&JSON.stringify(body)}));
const conf=(x={})=>({provider:'openai',name:'OpenAI',base:OPENAI,model:'gpt-x',strategy:'local-first',key:SECRET,...x});
const answer=()=>Response.json({choices:[{message:{content:'{"questions":[]}'}}]});
async function withFetch(fake,run){const old=global.fetch;global.fetch=fake;try{return await run();}finally{global.fetch=old;}}

test('Adres: her genel HTTPS adresi kabul; IP, yerel ad, http, kimlik bilgisi ve yol oyunu reddedilir',()=>{
 for(const p of aiProviders())for(const b of [p.base,...p.endpoints.map(e=>e.base)])assert.equal(ai.aiBase(b),b,p.id);
 assert.equal(ai.aiBase(' https://ai.okul.example:8443/v1/ '),'https://ai.okul.example:8443/v1');
 assert.equal(ai.aiBase(OPENAI+'/chat/completions'),OPENAI);
 assert.equal(ai.aiBase('https://generativelanguage.googleapis.com/v1beta'),'https://generativelanguage.googleapis.com/v1beta/openai');
 for(const bad of ['http://api.openai.com/v1','https://127.0.0.1/v1','https://2130706433/v1','https://0x7f.1/v1','https://10.0.0.5/v1','https://169.254.169.254/latest','https://[::1]/v1','https://localhost/v1','https://localhost./v1','https://db.internal/v1','https://nas.local/v1','https://sunucu/v1','https://a:b@api.openai.com/v1','https://api.openai.com/v1?x=1','https://api.openai.com/v1#x','https://api.openai.com/v1/../x','https://api.openai.com/%2e%2e/x','file:///etc/passwd','http://localhost:11434/v1'])assert.throws(()=>ai.aiBase(bad),/Desteklenen adres/,bad);
 assert.equal(ai.aiBase('http://localhost:11434/v1',true),'http://localhost:11434/v1');
 for(const bad of ['http://192.168.1.5:11434/v1','https://localhost/v1','http://example.com/v1'])assert.throws(()=>ai.aiBase(bad,true),/Desteklenen adres/,bad);
});
test('Özel ağa çözülen alan adına bağlanılmaz (DNS ile SSRF)',async()=>{
 for(const ip of ['127.0.0.1','10.1.2.3','172.16.0.1','192.168.1.1','169.254.169.254','100.64.0.1','0.0.0.0','::1','fe80::1','fd00::1','::ffff:127.0.0.1','2002:7f00:1::','64:ff9b::7f00:1','bozuk'])assert.equal(net.isPublicAddress(ip),false,ip);
 for(const ip of ['8.8.8.8','104.18.1.1','2606:4700::1111'])assert.equal(net.isPublicAddress(ip),true,ip);
 await assert.rejects(net.publicAddresses('kotu.example',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]),/özel bir ağa/);
 await assert.rejects(net.publicAddresses('bos.example',async()=>[]),/özel bir ağa/);
 await assert.rejects(net.providerFetch('http://localhost:1/v1/models'),/Yerel AI adresi kapalı/);
});
test('Katalog: Ollama yalnız yerel izinle; her sağlayıcının adı, adresi var',()=>{
 const list=aiProviders();assert.ok(list.length>=20);assert.ok(list.every(p=>p.name&&p.base.startsWith('https://')));assert.ok(!list.some(p=>p.id==='ollama'));assert.ok(aiProviders(true).some(p=>p.id==='ollama'));
});
test('Model listesi: farklı yanıt biçimleri, Anthropic başlıkları ve açıklayıcı hatalar',async()=>{
 const p={base:OPENAI,key:SECRET};
 assert.deepEqual(await ai.listModels(p,async(u,o)=>{assert.equal(u,OPENAI+'/models');assert.equal(o.redirect,'manual');assert.equal(o.headers.Authorization,'Bearer '+SECRET);return Response.json({data:[{id:'b'},{id:'a'},{id:'a'},{id:5}]});}),['a','b']);
 assert.deepEqual(await ai.listModels(p,async()=>Response.json([{id:'x'}])),['x']);
 assert.deepEqual(await ai.listModels(p,async()=>Response.json({data:[{id:'models/gemini-1'}]})),['gemini-1']);
 await ai.listModels({base:'https://api.anthropic.com/v1',key:SECRET},async(u,o)=>{assert.equal(o.headers['x-api-key'],SECRET);assert.ok(o.headers['anthropic-version']);assert.equal(o.headers.Authorization,undefined);return Response.json({data:[{id:'claude'}]});});
 await assert.rejects(ai.listModels(p,async()=>Response.json({error:{message:'no'}},{status:401})),/anahtarını kabul etmedi/);
 await assert.rejects(ai.listModels(p,async()=>new Response('<html>',{status:404})),/HTTP 404.*elle yazabilirsiniz/);
 await assert.rejects(ai.listModels(p,async()=>Response.json({data:[]})),/boş model listesi/);
 await assert.rejects(ai.listModels(p,async()=>new Response(null,{status:302,headers:{Location:'https://x.example'}})),/yönlendiriyor/);
 await assert.rejects(ai.listModels(p,async()=>{throw new TypeError('fetch failed');}),/ulaşılamadı/);
 await assert.rejects(ai.listModels({base:OPENAI,key:''},async()=>assert.fail('çağrılmamalı')),/API anahtarı gerekli/);
});
test('Anthropic isteğinde json_object ve temperature gönderilmez; başka sağlayıcı reddederse bir kez onlarsız denenir',async()=>{
 const body=o=>JSON.parse(o.body),p={base:'https://api.anthropic.com/v1',key:SECRET,model:'claude',image,action:'test'};
 await ai.requestAI(p,async(u,o)=>{assert.equal('response_format' in body(o),false);assert.equal('temperature' in body(o),false);return answer();});
 let seen=[];const r=await ai.requestAI({...p,base:OPENAI},async(u,o)=>{seen.push(body(o));return seen.length===1?Response.json({error:{message:"Unsupported value: 'temperature'"}},{status:400}):answer();});
 assert.equal(r.ok,true);assert.equal(seen.length,2);assert.equal(seen[0].temperature,0);assert.equal('temperature' in seen[1],false);
 seen=[];await assert.rejects(ai.requestAI({...p,base:OPENAI},async(u,o)=>{seen.push(1);return Response.json({error:{message:'model not found'}},{status:400});}),/model not found/);assert.equal(seen.length,1);
 await assert.rejects(ai.requestAI({...p,base:'http://localhost:9/v1',key:''},async()=>answer()),/kapalı/);
 assert.equal((await ai.requestAI({...p,base:'http://localhost:9/v1',key:''},async(u,o)=>{assert.equal(o.headers.Authorization,undefined);return answer();},undefined,1000,true)).ok,true);
});
test('Hatırla: anahtar şifreli saklanır, yanıtta ve veritabanında görünmez; istekte sunucu ekler',async()=>{
 user('ogretmen-1');const put=await call(settings.PUT,'PUT',conf());assert.equal(put.status,200);assert.ok(!(await put.clone().text()).includes(SECRET));
 const got=await (await settings.GET()).json();assert.equal(got.canRemember,true);assert.deepEqual(got.saved,{provider:'openai',name:'OpenAI',base:OPENAI,model:'gpt-x',strategy:'local-first',hasKey:true});
 const row=await db.storedObject.findMany({where:{key:{startsWith:'ai-settings/'}},orderBy:{key:'asc'},take:10,select:{key:true,customMetadata:true}});assert.equal(row.length,1);
 assert.ok(!Buffer.from((await db.storedObject.findUnique({where:{key:row[0].key}})).data).toString().includes(SECRET));
 assert.ok(fs.existsSync(path.join(data,'ai-encryption.key')));
 await withFetch(async(u,o)=>{assert.equal(o.headers.Authorization,'Bearer '+SECRET);return u.endsWith('/models')?Response.json({data:[{id:'m'}]}):answer();},async()=>{
  assert.equal((await call(route.POST,'POST',{action:'test',saved:true,base:OPENAI,model:'gpt-x',image})).status,200);
  assert.deepEqual(await (await call(models.POST,'POST',{saved:true,base:OPENAI})).json(),{models:['m']});
 });
});
test('Kayıtlı anahtar başka adrese, başka hesaba gönderilmez; adres değişince anahtar düşer, silinince kalmaz',async()=>{
 user('ogretmen-1');
 await withFetch(async()=>assert.fail('sağlayıcıya gidilmemeli'),async()=>{
  let r=await call(models.POST,'POST',{saved:true,base:'https://openrouter.ai/api/v1'});assert.equal(r.status,400);assert.match((await r.json()).error,/başka bir adres/);
  user('ogretmen-2');assert.equal((await (await settings.GET()).json()).saved,null);
  r=await call(route.POST,'POST',{action:'test',saved:true,base:OPENAI,model:'x',image});assert.equal(r.status,400);assert.match((await r.json()).error,/Kayıtlı API anahtarı yok/);
 });
 user('ogretmen-1');assert.equal((await (await call(settings.PUT,'PUT',conf({key:'',model:'yeni'}))).json()).saved.hasKey,true);
 assert.equal((await (await call(settings.PUT,'PUT',conf({key:'',base:'https://api.x.ai/v1'}))).json()).saved.hasKey,false);
 assert.equal((await call(settings.DELETE,'DELETE')).status,200);assert.equal((await (await settings.GET()).json()).saved,null);
});
test('Demo hesabı anahtar saklayamaz; oturumsuz ve başka kaynaktan istek reddedilir',async()=>{
 assert.equal(await demo.ensureDemo(),'ready');user((await db.user.findUnique({where:{email:'demo@example.test'}})).id);
 const g=await (await settings.GET()).json();assert.equal(g.canRemember,false);assert.equal(g.saved,null);assert.equal((await call(settings.PUT,'PUT',conf())).status,403);
 user(null);assert.equal((await settings.GET()).status,401);for(const [f,m] of [[settings.PUT,'PUT'],[settings.DELETE,'DELETE'],[models.POST,'POST']]){assert.equal((await call(f,m,conf())).status,401);}
 user('ogretmen-1');for(const [f,m] of [[settings.PUT,'PUT'],[settings.DELETE,'DELETE'],[models.POST,'POST']])assert.equal((await call(f,m,conf(),{Origin:'https://kotu.example'})).status,403);
 assert.equal((await call(settings.PUT,'PUT',conf({base:'https://169.254.169.254/x'}))).status,400);
});
