import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require=createRequire(path.join(root,'package.json'));
const ts=require('typescript');
const work=path.join(root,'.test-tmp/panel');fs.mkdirSync(work,{recursive:true});
const dbFile=path.join(work,'quiz-'+process.pid+'.db');fs.rmSync(dbFile,{force:true});
process.env.DATABASE_URL='file:'+dbFile.replaceAll('\\','/');process.env.DEMO_PASSWORD='';process.env.REGISTRATION_ENABLED='true';process.env.APP_ORIGIN='';process.env.ATTEMPT_LIMIT_PER_10MIN='500';
const out=path.join(work,'modules');fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{}');
const stub=path.join(out,'next-headers-stub.js');fs.writeFileSync(stub,'exports.cookies=async()=>global.__jar;');
for(const name of ['lib/db.ts','lib/storage.ts','lib/local-auth.ts','lib/session.ts','lib/server.ts','lib/assets.ts','lib/quiz.ts','lib/question-quality.ts','lib/answer-key.ts','lib/hybrid.ts','lib/ai.ts','lib/provider-fetch.ts','lib/initial-account.ts','lib/demo.ts','lib/demo-data.ts','app/api/auth/login/route.ts','app/api/auth/me/route.ts','app/api/auth/password/route.ts','app/api/auth/register/route.ts','app/api/exams/route.ts','app/api/exams/[id]/route.ts','app/api/pdfs/route.ts','app/api/pdfs/[id]/route.ts','app/api/reports/route.ts']){const dest=path.join(out,name.replace(/\.tsx?$/,'.js'));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,ts.transpileModule(fs.readFileSync(path.join(root,name),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText.replaceAll('require("next/headers")','require('+JSON.stringify(stub)+')'));}
// PR #26 sonrası açılmış veritabanı: artık kullanılmayan rol/durum sütunları ve onay bekleyen bir hesap.
const load=name=>require(path.join(out,name)),auth=load('lib/local-auth.js'),PW='uzun-bir-parola-1';
const raw=require('@libsql/client').createClient({url:process.env.DATABASE_URL});
await raw.execute(`CREATE TABLE "User" ("id" TEXT NOT NULL PRIMARY KEY, "email" TEXT NOT NULL, "name" TEXT NOT NULL, "passwordHash" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "role" TEXT NOT NULL DEFAULT 'teacher', "status" TEXT NOT NULL DEFAULT 'active', "lastLoginAt" DATETIME)`);
await raw.execute({sql:'INSERT INTO "User" ("id","email","name","passwordHash","status") VALUES (?,?,?,?,?)',args:['eski','eski@example.test','Eski',auth.passwordHash(PW),'pending']});raw.close();
const {db}=load('lib/db.js'),{sqliteBucket:bucket}=load('lib/storage.js'),server=load('lib/server.js'),demo=load('lib/demo.js'),demoData=load('lib/demo-data.js'),quiz=load('lib/quiz.js'),{ensureInitialTeacher}=load('lib/initial-account.js');
const login=load('app/api/auth/login/route.js'),me=load('app/api/auth/me/route.js'),pw=load('app/api/auth/password/route.js'),reg=load('app/api/auth/register/route.js'),exams=load('app/api/exams/route.js'),single=load('app/api/exams/[id]/route.js'),pdfs=load('app/api/pdfs/route.js'),pdf=load('app/api/pdfs/[id]/route.js'),reports=load('app/api/reports/route.js');
const origin='https://quiz.test',jars={};const as=name=>{jars[name]??=new Map();global.__jar={get:n=>jars[name].has(n)?{name:n,value:jars[name].get(n)}:undefined,set:(n,v)=>jars[name].set(n,v),delete:n=>jars[name].delete(n)};};
const call=(fn,url,{method='GET',body,id,headers={}}={})=>fn(new Request(origin+url,{method,headers:{...(method==='GET'?{}:{Origin:origin}),...headers},body:body===undefined||body instanceof FormData?body:JSON.stringify(body)}),{params:Promise.resolve({id})});
const enter=async(who,email,password=PW)=>{as(who);const r=await call(login.POST,'/l',{method:'POST',body:{email,password}});assert.equal(r.status,200,await r.clone().text());};
const ex=(id,q='',o={})=>call(single[o.method||'GET'],'/api/exams/'+id+q,{...o,id});
const PDF=(name='kaynak.pdf',text='%PDF-1.4 deneme')=>new File([text],name,{type:'application/pdf'});
const definition=title=>({title,subject:'Matematik',duration:10,sections:[{id:'s1',name:'Matematik',order:0}],questions:[1,2].map(n=>({id:'q'+n,number:n,sectionId:'s1',text:n+' + '+n+' = ?',options:['1','2','3','4'],correct:n-1,reviewed:true,page:1,provenance:{text:{source:'manual',confidence:1,page:1,warningCodes:[],locked:true}}}))});
const create=async(title,withPdf=true)=>{const f=new FormData();f.set('exam',JSON.stringify(definition(title)));if(withPdf)f.set('pdf',PDF());const r=await call(exams.POST,'/api/exams',{method:'POST',body:f});assert.equal(r.status,201,await r.clone().text());return (await r.json()).id;};
const solve=async(id,name,answers)=>{const token=(await (await ex(id,'?action=start',{method:'POST',body:{name}})).json()).token;const r=await ex(id,'',{method:'POST',body:{name,answers,token}});assert.equal(r.status,200,await r.clone().text());return (await r.json()).result.id;};

test('Kayıt onaysızdır: hesap hemen girer; aynı e-posta 409, kısa şifre 400, kapalıyken 403; eski "bekleyen" hesap da girebilir',async()=>{
 as('anon');const info=await (await reg.GET()).json();assert.deepEqual(info,{open:true,demo:null});
 const body={name:'Ayşe Kaya',email:'Ayse@Example.test',password:PW,role:'admin',status:'pending'};
 let r=await call(reg.POST,'/r',{method:'POST',body});assert.equal(r.status,201);assert.deepEqual(await r.json(),{ok:true});await enter('ayse','ayse@example.test');
 assert.deepEqual(Object.keys((await (await me.GET()).json()).user).sort(),['createdAt','email','name']);
 as('anon');assert.equal((await call(reg.POST,'/r',{method:'POST',body})).status,409);assert.equal((await call(reg.POST,'/r',{method:'POST',body:{...body,email:'b@example.test',password:'kisa'}})).status,400);assert.equal((await call(reg.POST,'/r',{method:'POST',body,headers:{Origin:'https://evil.test'}})).status,403);
 process.env.REGISTRATION_ENABLED='false';try{assert.equal((await (await reg.GET()).json()).open,false);assert.equal((await call(reg.POST,'/r',{method:'POST',body:{...body,email:'c@example.test'}})).status,403);}finally{process.env.REGISTRATION_ENABLED='true';}
 await enter('eski','eski@example.test');await call(reg.POST,'/r',{method:'POST',body:{name:'Mehmet Can',email:'mehmet@example.test',password:PW}});await enter('mehmet','mehmet@example.test');});

test('PDF kitaplığı: yükle, listele, aç, indir, sil; PDF olmayan reddedilir; başkası göremez, silemez; girişsiz 401',async()=>{
 as('ayse');const up=file=>{const f=new FormData();if(file)f.set('pdf',file);return call(pdfs.POST,'/api/pdfs',{method:'POST',body:f});};
 assert.equal((await up(PDF('x.pdf','<html>'))).status,400);assert.equal((await up()).status,400);
 const made=await up(PDF('Ünite 1: "deneme".pdf'));assert.equal(made.status,201);const {id,name}=await made.json();assert.equal(name,'Ünite 1 deneme .pdf');
 const list=await (await pdfs.GET()).json();assert.deepEqual(list.files.map(f=>[f.kind,f.id,f.size]),[['library',id,15]]);
 let r=await call(pdf.GET,'/p',{id});assert.equal(await r.text(),'%PDF-1.4 deneme');assert.equal(r.headers.get('content-disposition'),null);r=await call(pdf.GET,'/p?download=1',{id});assert.match(r.headers.get('content-disposition'),/^attachment; filename\*=UTF-8''%C3%9Cnite/);
 as('mehmet');assert.equal((await call(pdf.GET,'/p',{id})).status,404);assert.equal((await call(pdf.DELETE,'/p',{method:'DELETE',id})).status,404);assert.equal((await (await pdfs.GET()).json()).files.length,0);
 as('anon');assert.equal((await pdfs.GET()).status,401);assert.equal((await call(pdf.GET,'/p',{id})).status,401);assert.equal((await up(PDF())).status,401);
 as('ayse');assert.equal((await call(pdf.DELETE,'/p',{method:'DELETE',id,headers:{Origin:'https://evil.test'}})).status,403);assert.equal((await call(pdf.DELETE,'/p',{method:'DELETE',id})).status,200);assert.equal((await call(pdf.GET,'/p',{id})).status,404);});

test('Kitaplık sınırı: 100 dosyadan sonra 409',async()=>{const who='sinir';await db.$queryRawUnsafe('INSERT INTO "StoredObject" ("key","data","updatedAt") VALUES '+Array.from({length:server.PDF_LIMIT},()=>`('pdfs/${who}/${crypto.randomUUID()}',x'00','2026-01-01T00:00:00.000Z')`).join(','));await assert.rejects(()=>server.addPdf(who,PDF()),e=>e.status===409);});

test('Sınavın kaynak PDF’si listede; yalnız PDF silinince sınav, sonuçlar ve düzenleme durur',async()=>{
 as('ayse');const id=await create('PDF’li sınav');await solve(id,'Ali',{q1:0});const row=(await (await pdfs.GET()).json()).files.find(f=>f.id===id);assert.deepEqual([row.kind,row.name,row.title],['exam','kaynak.pdf','PDF’li sınav']);
 as('mehmet');assert.equal((await ex(id,'?action=pdf',{method:'DELETE'})).status,403);
 as('ayse');assert.equal((await ex(id,'?action=pdf&download=1')).status,200);assert.equal((await ex(id,'?action=pdf',{method:'DELETE'})).status,200);assert.equal((await ex(id,'?action=pdf')).status,404);assert.equal((await ex(id,'?action=pdf',{method:'DELETE'})).status,404);
 const e=(await (await ex(id,'?action=edit')).json()).exam;assert.equal(e.hasPdf,false);assert.equal(e.pdfName,undefined);assert.equal((await (await ex(id,'?action=results')).json()).total,1);assert.ok(!(await (await pdfs.GET()).json()).files.some(f=>f.id===id));});

test('Katılımcı durumu: başlayan "devam ediyor", süresi dolan "göndermedi"; gönderince listeden çıkar; 7 günden eskiler ve adsızlar görünmez; öğrenciye sızmaz',async()=>{
 as('ayse');const id=await create('Durum sınavı');const open=async()=>(await (await ex(id,'?action=results')).json()).open;
 as('anon');await ex(id,'?action=start',{method:'POST',body:{name:'Süren  Öğrenci'}});await ex(id,'?action=start',{method:'POST'});await ex(id,'?action=start',{method:'POST',body:{name:'<b>kötü'}});
 const now=Date.now(),token=(n,st)=>bucket.put(`exams/${id}/tokens/${crypto.randomUUID()}`,'1',{customMetadata:{n,st:String(st),dl:String(st+720000),exp:String(st+1500000)}});await token('Yarıda Kalan',now-3600000);await token('Çok Eski',now-9*86400000);await token('Gönderen',now-7200000);
 await solve(id,'GÖNDEREN',{q1:0,q2:1});as('ayse');assert.deepEqual((await open()).map(o=>[o.name.replace(/\s+/g,' '),o.state]),[['Süren Öğrenci','active'],['Yarıda Kalan','expired']]);
 as('anon');assert.equal((await ex(id,'?action=results')).status,401);assert.ok(!JSON.stringify(await (await ex(id)).json()).includes('Yarıda'));});

test('Süresi geçmiş adlı belirteç saklansa da sonuç göndermek için kullanılamaz',async()=>{as('ayse');const id=await create('Belirteç');const secret='a'.repeat(64),hash=require('node:crypto').createHash('sha256').update(secret).digest('hex'),st=Date.now()-3600000;await bucket.put(`exams/${id}/tokens/${hash}`,'1',{customMetadata:{n:'Geç Kalan',st:String(st),dl:String(st+720000),exp:String(st+1500000)}});assert.equal((await ex(id,'',{method:'POST',body:{name:'Geç Kalan',answers:{},token:secret}})).status,400);});

test('Yanıt ayrıntısı yalnız sahibine; sonuç eski sürümdeyse o sürümün sorusu ve anahtarı gösterilir',async()=>{
 as('ayse');const id=await create('Ayrıntı');const rid=await solve(id,'Zeynep',{q1:0,q2:3});
 let d=(await (await ex(id,'?action=result&id='+rid)).json()).result;assert.deepEqual(d.questions.map(q=>[q.number,q.answer,q.answerText,q.correct,q.correctText,q.status]),[[1,0,'1',0,'1','correct'],[2,3,'4',1,'2','wrong']]);
 const next=definition('Ayrıntı v2');next.questions[0].text='Değişen soru';const f=new FormData();f.set('exam',JSON.stringify(next));assert.equal((await ex(id,'',{method:'PUT',body:f})).status,200);
 d=(await (await ex(id,'?action=result&id='+rid)).json()).result;assert.equal(d.version,1);assert.equal(d.questions[0].text,'1 + 1 = ?');
 assert.equal((await ex(id,'?action=result&id='+crypto.randomUUID())).status,404);assert.equal((await ex(id,'?action=result&id=../x')).status,404);
 as('mehmet');assert.equal((await ex(id,'?action=result&id='+rid)).status,403);as('anon');assert.equal((await ex(id,'?action=result&id='+rid)).status,401);});

test('Sonuç araması ve CSV’ler: arama istatistiği daraltmaz; yanıt ve analiz CSV’si doğru, formül etkisiz',async()=>{
 as('ayse');const id=await create('Dışa aktarım');await solve(id,'=Işıl',{q1:0,q2:1});await solve(id,'Can',{q1:3});
 const r=await (await ex(id,'?action=results&q='+encodeURIComponent('can'))).json();assert.deepEqual([r.total,r.results[0].name,r.stats.count],[1,'Can',2]);
 const text=async q=>{const x=await ex(id,q);assert.match(x.headers.get('content-type'),/csv/);assert.deepEqual([...new Uint8Array(await x.clone().arrayBuffer()).slice(0,3)],[0xef,0xbb,0xbf]);return (await x.text()).trim().split('\r\n').map(l=>l.replace(/^\uFEFF/,'').split(';'));};
 const a=await text('?action=results&format=csv&kind=answers');assert.deepEqual(a[0],['Öğrenci','Gönderim','Sürüm','Puan','S1','S2']);assert.deepEqual(a[1].slice(4),['A','B']);const row=n=>a.find(l=>l[0]===n);assert.deepEqual(row("'=Işıl").slice(3),['100','A','B']);assert.deepEqual(row('Can').slice(3),['0','D','']);
 const an=await text('?action=analysis&format=csv');assert.equal(an.length,3);assert.deepEqual(an[1].slice(3,8),['A','2','1','50','0']);
 as('mehmet');for(const q of ['?action=results&format=csv&kind=answers','?action=analysis&format=csv'])assert.equal((await ex(id,q)).status,403);});

test('Çoğaltma: yeni kimlik, kapalı, sürüm 1, PDF kopyalanır, sonuç kopyalanmaz; başkası çoğaltamaz; listede sonuç sayısı',async()=>{
 as('ayse');const id=await create('Asıl');await solve(id,'Ali',{q1:0});const r=await ex(id,'?action=duplicate',{method:'POST'});assert.equal(r.status,201);const copy=(await r.json()).id;assert.notEqual(copy,id);
 const e=(await (await ex(copy,'?action=edit')).json()).exam;assert.deepEqual([e.title,e.version,e.closed,e.questions.length],['Asıl (kopya)',1,true,2]);assert.equal(await (await ex(copy,'?action=pdf')).text(),'%PDF-1.4 deneme');assert.equal((await ex(copy)).status,403);
 const list=(await (await call(exams.GET,'/api/exams?q=As%C4%B1l')).json()).exams;assert.deepEqual(Object.fromEntries(list.map(x=>[x.id,x.attempts])),{[id]:1,[copy]:0});
 await ex(id,'?action=pdf',{method:'DELETE'});assert.equal((await ex(copy,'?action=pdf')).status,200,'kopya bağımsız');as('mehmet');assert.equal((await ex(copy,'?action=duplicate',{method:'POST'})).status,403);});

test('Genel rapor: yalnız kendi, silinmemiş sınavlar; kişi adları birleşir; dönem süzgeci ve üç CSV',async()=>{
 as('mehmet');const a=await create('Bir'),b=await create('İki'),c=await create('Silinecek');await solve(a,'Ece Su',{q1:0,q2:1});await solve(b,'ece  su',{q1:0});await solve(b,'Ozan',{});await solve(c,'Ozan',{q1:0,q2:1});await ex(c,'',{method:'DELETE'});
 const get=async(q='')=>(await call(reports.GET,'/api/reports'+q)).json();let r=await get();assert.deepEqual(r.totals,{exams:2,attempts:3,participants:2,mean:50,median:50});assert.deepEqual(r.distribution,[1,0,1,0,1]);const ece=r.participants.find(p=>/ece/i.test(p.name));assert.deepEqual([ece.count,ece.mean,ece.min,ece.max],[2,75,50,100]);
 const key=(await bucket.list({prefix:`exams/${a}/attempts/`})).objects[0].key,o=await (await bucket.get(key)).json();o.submitted=new Date(Date.now()-20*86400000).toISOString();await bucket.put(key,JSON.stringify(o),{customMetadata:{s:JSON.stringify(quiz.attemptSummary(o))}});assert.equal((await get('?days=7')).totals.attempts,2);assert.equal((await get('?days=30')).totals.attempts,3);
 for(const [kind,lines] of [['results',4],['exams',3],['participants',3]]){const x=await call(reports.GET,'/api/reports?format=csv&kind='+kind);assert.equal((await x.text()).trim().split('\r\n').length,lines,kind);}assert.equal((await call(reports.GET,'/r?format=csv&kind=x')).status,400);as('anon');assert.equal((await call(reports.GET,'/r')).status,401);});

test('Demo hesabı: kurulur, örneklerle dolar, giriş bilgisi gösterilir; adı/şifresi kilitli; kapatılınca bilinen şifre ve oturum geçersiz',async()=>{
 const env={DEMO_EMAIL:'demo@local.test',DEMO_PASSWORD:'demo12345678'};assert.equal(await demo.ensureDemo(env,demoData.seedDemo),'ready');assert.equal(await demo.ensureDemo(env,demoData.seedDemo),'ready');assert.deepEqual(await demo.demoLogin(env),{email:env.DEMO_EMAIL,password:env.DEMO_PASSWORD});
 await enter('demo',env.DEMO_EMAIL,env.DEMO_PASSWORD);assert.equal((await (await me.GET()).json()).user.demo,true);const list=(await (await call(exams.GET,'/api/exams')).json()).exams;assert.equal(list.length,2,'ikinci açılış yinelemez');assert.deepEqual(list.map(e=>e.attempts),[6,8]);
 for(const e of list){const full=(await (await ex(e.id,'?action=edit')).json()).exam;quiz.validateExam(full);assert.match(await (await ex(e.id,'?action=pdf')).text(),/^%PDF-1\.4[\s\S]*%%EOF\n$/);}
 const r=await (await call(reports.GET,'/r')).json();assert.deepEqual([r.totals.exams,r.totals.attempts,r.totals.participants],[2,14,8]);
 assert.equal((await call(me.PATCH,'/m',{method:'PATCH',body:{name:'Başka Ad'}})).status,403);assert.equal((await call(pw.POST,'/p',{method:'POST',body:{current:env.DEMO_PASSWORD,next:'baska-parola-123'}})).status,403);
 const u=await db.user.findUnique({where:{email:env.DEMO_EMAIL}});assert.equal(await demo.ensureDemo({...env,DEMO_PASSWORD:''}),'disabled');assert.equal(await demo.demoLogin({DEMO_PASSWORD:''}),null);assert.equal((await (await me.GET()).json()).user,null);assert.equal(await auth.authenticate(env.DEMO_EMAIL,env.DEMO_PASSWORD),null);
 assert.equal(await demo.ensureDemo({...env,DEMO_PASSWORD:'kisa'}),'invalid');assert.equal(await demo.ensureDemo(env,demoData.seedDemo),'ready');assert.equal((await db.user.findUnique({where:{email:env.DEMO_EMAIL}})).id,u.id,'aynı hesap yeniden açılır');
 assert.equal(await demo.ensureDemo({DEMO_EMAIL:'ayse@example.test',DEMO_PASSWORD:'demo12345678'}),'conflict');assert.equal(await demo.demoLogin({DEMO_EMAIL:'ayse@example.test',DEMO_PASSWORD:PW}),null,'gerçek hesap açıklanmaz');assert.ok(await auth.authenticate('ayse@example.test',PW),'gerçek hesap değişmez');});

test('Yalnız demo hesabı varken .env ile ilk gerçek hesap yine oluşturulur',async()=>{const env={DEMO_EMAIL:'demo@local.test',DEMO_PASSWORD:'demo12345678'};await demo.ensureDemo(env);const id=await db.setting.get('demoUserId');for(const e of ['eski','ayse','mehmet'])await db.$queryRawUnsafe(`DELETE FROM "User" WHERE "email"='${e}@example.test'`);assert.ok(id);assert.equal(await ensureInitialTeacher({INITIAL_ADMIN_PASSWORD:PW}),'created');assert.equal(await ensureInitialTeacher({INITIAL_ADMIN_PASSWORD:PW}),'exists');});
test('Çok görselli sınav: yayın, kopyalama ve kalıcı silme görselleri tek işlemde yazar/siler',async()=>{
 await auth.createTeacher('toplu@example.test','Toplu',PW);await enter('toplu','toplu@example.test');const store=db.storedObject,real={insertMany:store.insertMany,deleteMany:store.deleteMany,upsert:store.upsert};let batches=0,single=0;
 store.insertMany=async rows=>{batches++;return real.insertMany.call(store,rows);};store.upsert=async a=>{if(a.where.key.includes('/assets/'))single++;return real.upsert.call(store,a);};
 try{
  const d=definition('Görselli');d.questions[0].optionImages=[1,2,3,4].map(n=>'data:image/png;base64,'+Buffer.from('görsel'+n).toString('base64'));const f=new FormData();f.set('exam',JSON.stringify(d));f.set('pdf',PDF());
  const r=await call(exams.POST,'/api/exams',{method:'POST',body:f});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;
  const assets=async i=>(await bucket.list({prefix:'exams/'+i+'/assets/',limit:1000})).objects.length;assert.equal(await assets(id),4);assert.deepEqual([batches,single],[1,0]);
  const copy=(await (await ex(id,'?action=duplicate',{method:'POST'})).json()).id;assert.equal(await assets(copy),4);
  assert.equal((await ex(id,'',{method:'DELETE'})).status,200);const p=await ex(id,'?action=purge',{method:'DELETE',body:{title:'Görselli'}});assert.equal(p.status,200,await p.clone().text());
  assert.equal((await bucket.list({prefix:'exams/'+id+'/',limit:10})).objects.length,0);assert.equal(await assets(copy),4);
 }finally{Object.assign(store,real);}
});
