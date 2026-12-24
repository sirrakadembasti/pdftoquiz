import {sortQuestions,validateExam,attemptSummary,personKey,type Exam,type AttemptRow} from './quiz';
import {sqliteBucket} from './storage';
import {currentUser} from './session';
export function bucket(){return sqliteBucket;}
export async function removeKeys(keys:string[]){const b=bucket() as any;if(b.deleteMany)await b.deleteMany(keys);else for(const k of keys)await b.delete(k);}
export async function owner(){const u=await currentUser();if(!u)throw new Error('AUTH');const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u.userId));return Array.from(new Uint8Array(h)).map(x=>x.toString(16).padStart(2,'0')).join('');}
export class HttpError extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status;}}
export class NotFound extends HttpError{constructor(message='Bulunamadı.'){super(404,message);}}
export class Forbidden extends HttpError{constructor(message='Bu işlem için yetkiniz yok.'){super(403,message);}}
// Bilerek fırlatılan düz Error (Türkçe doğrulama iletisi) 400; HttpError kendi durumunu taşır; bozuk JSON (SyntaxError) 400.
// Beklenmeyen hata türleri (TypeError, veritabanı vb.) ayrıntısı istemciye verilmeden 500 döner, sunucu günlüğüne yazılır.
export function error(e:unknown){const plain=e instanceof Error&&e.constructor===Error;let message=e instanceof Error?e.message:'İşlem tamamlanamadı.',status=e instanceof HttpError?e.status:message==='AUTH'?401:400;if(e instanceof SyntaxError){message='İstek verisi geçersiz.';status=400;}else if(!(e instanceof HttpError)&&!plain&&e instanceof Error){console.error('[api] beklenmeyen hata:',e);message='Beklenmeyen bir hata oluştu. Daha sonra tekrar deneyin.';status=500;}return Response.json({error:message==='AUTH'?'Kaydetmek için öğretmen hesabınızla giriş yapın.':message},{status,headers:{'Cache-Control':'no-store',...(status===429?{'Retry-After':'60'}:{})}});}
export function sameOrigin(r:Request){const origin=r.headers.get('origin');if(!origin){const site=r.headers.get('sec-fetch-site');if(site==='same-origin'||site==='none')return;throw new Forbidden('Geçersiz istek kaynağı.');}const url=new URL(r.url),host=r.headers.get('host');const expected=process.env.APP_ORIGIN?.replace(/\/$/,'')||(host?new URL(url.protocol+'//'+host).origin:url.origin);if(origin!==expected)throw new Forbidden('Geçersiz istek kaynağı.');}
export async function readExam(id:string){if(!/^[a-f0-9-]{36}$/.test(id))throw new NotFound('Sınav bulunamadı.');const o=await bucket().get(`exams/${id}/definition.json`);if(!o)throw new NotFound('Sınav bulunamadı.');return await o.json<any>();}

// İstemci IP'si yalnızca TRUST_PROXY=true iken güvenilir ters vekilin eklediği son X-Forwarded-For girdisinden okunur; aksi halde tüm istemciler tek anahtar sayılır.
export function clientIp(r:Request){if(process.env.TRUST_PROXY==='true'){const parts=(r.headers.get('x-forwarded-for')||'').split(',').map(x=>x.trim()).filter(Boolean);const ip=parts[parts.length-1]||r.headers.get('x-real-ip')?.trim();if(ip&&ip.length<=64)return ip;}return 'direct';}
const counters=new Map<string,{count:number;reset:number}>();
// Süreç belleğinde sabit pencereli sayaç (tek süreçli uygulama; yeniden başlatmada sıfırlanır).
export function rateLimit(scope:string,key:string,max:number,windowMs=600000){const now=Date.now();if(counters.size>5000)for(const [k,v] of counters)if(v.reset<=now)counters.delete(k);const id=scope+'|'+key,c=counters.get(id);if(!c||c.reset<=now){counters.set(id,{count:1,reset:now+windowMs});return;}if(++c.count>max)throw new HttpError(429,'Çok fazla istek; birkaç dakika sonra tekrar deneyin.');}
export function attemptLimit(){const n=Number(process.env.ATTEMPT_LIMIT_PER_10MIN);return Number.isInteger(n)&&n>0?n:60;}
const tokenHash=async(t:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))).map(x=>x.toString(16).padStart(2,'0')).join('');
// Tek kullanımlık deneme belirteci: hash'i depoda tutulur, gönderimde atomik silinerek harcanır.
// Ad verilirse belirteçle saklanır: öğretmen kimin başladığını, kimin göndermediğini görür (süre bitiminden sonra ABANDONED_DAYS gün).
export const ABANDONED_DAYS=7;
export async function startAttempt(examId:string,duration:number,name=''){const bytes=crypto.getRandomValues(new Uint8Array(32)),token=Array.from(bytes).map(x=>x.toString(16).padStart(2,'0')).join('');const now=Date.now(),prefix='exams/'+examId+'/tokens/';const old=await bucket().list({prefix,limit:200,include:['customMetadata']} as any);for(const o of old.objects)if(Number(o.customMetadata?.exp)+(o.customMetadata?.n?ABANDONED_DAYS*86400000:0)<now)await (bucket() as any).delete?.(o.key);const ttl=(Math.max(Number(duration)||0,1)*60+900)*1000;await bucket().put(prefix+await tokenHash(token),'1',{customMetadata:{exp:String(now+ttl),st:String(now),...(name?{n:name,dl:String(now+(Math.max(Number(duration)||0,1)*60+120)*1000)}:{})}});return token;}
// Başlayıp henüz göndermeyenler: süresi sürüyorsa 'active', dolduysa 'expired'. Aynı adla sonuç göndermiş olanlar listelenmez.
export async function openAttempts(examId:string,rows:AttemptRow[],now=Date.now()){const done=new Set(rows.map(r=>personKey(r.name))),out=new Map<string,{name:string;started:string;state:'active'|'expired'}>();const list=await bucket().list({prefix:'exams/'+examId+'/tokens/',limit:1000,include:['customMetadata']} as any);for(const o of list.objects){const m=o.customMetadata as any,name=m?.n;if(!name||Number(m.exp)+ABANDONED_DAYS*86400000<now)continue;const key=personKey(name),started=new Date(Number(m.st)).toISOString();if(done.has(key)||(out.get(key)?.started||'')>started)continue;out.set(key,{name,started,state:Number(m.dl)>=now?'active':'expired'});}return [...out.values()].sort((a,b)=>b.started.localeCompare(a.started));}
export async function consumeAttempt(examId:string,token:unknown){const bad=new HttpError(400,'Sınav oturumu geçersiz veya zaten kullanıldı. Sayfayı yenileyip sınavı yeniden başlatın.');if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw bad;const key='exams/'+examId+'/tokens/'+await tokenHash(token);const o=await bucket().get(key);if(!o||Number(o.customMetadata?.exp)<Date.now())throw bad;if(!(await (bucket() as any).delete(key)))throw bad;return Number(o.customMetadata?.st)||Date.now();}
// Aynı ad (+ IP) ile ikinci gönderimi atomik olarak reddeder.
export async function claimSubmission(examId:string,name:string,ip:string){const norm=personKey(name),key='exams/'+examId+'/submitted/'+await tokenHash(norm+'|'+ip);if(!(await (bucket() as any).putIfAbsent(key,'1')))throw new HttpError(409,'Bu ad ile bu sınav daha önce gönderilmiş. Sonucunuz öğretmeninize iletildi.');return key;}

// Yalnız sunucunun yönettiği alanlar: istemciden gelen değerler yok sayılır (sürüm, sahip, kapatma, silme…).
export const SERVER_FIELDS=['id','created','owner','hasPdf','version','updated','deleted','closed','opensAt','closesAt'] as const;
// POST (yeni sınav) ve PUT (güncelleme) için ortak: boyut sınırları, doğrulama, PDF sihirli baytı.
export async function parseExamForm(request:Request){
 if(Number(request.headers.get('content-length'))>48*1024*1024)throw new Error('Dosya boyutu çok büyük.');
 const form=await request.formData(),raw=form.get('exam');
 if(typeof raw!=='string'||raw.length>24*1024*1024)throw new Error('Sınav verisi boyutu aşıldı.');
 const e=JSON.parse(raw) as Exam;validateExam(e);e.questions=sortQuestions(e.questions,e.sections);
 const file=form.get('pdf');let pdf:File|undefined;
 if(file instanceof File){if(file.size>20*1024*1024)throw new Error('PDF en fazla 20 MB olabilir.');const magic=new TextDecoder().decode(await file.slice(0,5).arrayBuffer());if(magic!=='%PDF-')throw new Error('Geçerli bir PDF yükleyin.');pdf=file;}
 const base=(e as any).version,clean={...e} as any;for(const k of SERVER_FIELDS)delete clean[k];
 return {exam:clean as Exam,pdf,baseVersion:Number.isInteger(base)?base as number:undefined};
}
// "Sınavlarım" listesi için özet; durum alanları yalnız doluyken yazılır.
export function examSummary(e:any){return {id:e.id,title:e.title,subject:e.subject,duration:e.duration,count:e.questions.length,created:e.created,version:e.version||1,...(e.updated?{updated:e.updated}:{}),...(e.closed?{closed:true}:{}),...(e.opensAt?{opensAt:e.opensAt}:{}),...(e.closesAt?{closesAt:e.closesAt}:{}),...(e.deleted?{deleted:e.deleted}:{}),...(e.hasPdf&&e.pdfName?{pdfName:e.pdfName}:{})};}

export async function isOwner(e:any){try{return await owner()===e.owner;}catch{return false;}}
// Öğrenci erişimi: silinmiş sınav 404; elle kapatılmış, henüz açılmamış veya süresi dolmuş sınav 403 (açıklamalı). Öğretmen işlemleri bu kapıdan geçmez.
export function assertOpen(e:any,now=Date.now()){
 if(e.deleted)throw new NotFound('Sınav bulunamadı.');
 const fmt=(iso:string)=>new Date(iso).toLocaleString('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'});
 if(e.closed===true)throw new Forbidden('Bu sınav öğretmeni tarafından kapatıldı.');
 if(e.opensAt&&now<Date.parse(e.opensAt))throw new Forbidden('Bu sınav henüz açılmadı; '+fmt(e.opensAt)+' tarihinde açılacak.');
 if(e.closesAt&&now>Date.parse(e.closesAt))throw new Forbidden('Bu sınavın süresi sona erdi.');
}
// Güncellemede artık başvurulmayan görselleri siler (aynı sınavın assets/ klasörü; yalnız yeni tanımda geçmeyenler).
// Saklanan sürümlerin (exams/{id}/versions/) görselleri de kullanımda sayılır; geri alınan sürüm görsellerini kaybetmez.
export async function pruneAssets(id:string,exam:unknown){const texts=[JSON.stringify(exam)];for(const o of (await bucket().list({prefix:`exams/${id}/versions/`,limit:1000})).objects){const v=await bucket().get(o.key);if(v)texts.push(JSON.stringify(await v.json()));}const used=new Set(texts.flatMap(t=>[...t.matchAll(/action=asset&key=([a-f0-9-]{36})/g)].map(m=>m[1])));const rows=await bucket().list({prefix:`exams/${id}/assets/`,limit:1000});await removeKeys(rows.objects.map(o=>o.key).filter(k=>!used.has(k.split('/').pop()!)));}
export async function saveExamState(e:any){const summary=examSummary(e);await bucket().put(`exams/${e.id}/definition.json`,JSON.stringify(e));await bucket().put(`owned/${e.owner}/${e.id}`,JSON.stringify(summary),{customMetadata:{summary:JSON.stringify(summary)}});}

// Sonuç listeleme: kayıtlar `attempts/` altında; hafif özet customMetadata.s içindedir (eski kayıtlar için tam kayıttan türetilir).
async function attemptObjects(id:string,max:number){const out:{key:string;customMetadata?:any}[]=[];let after:string|undefined,truncated=false;for(;;){const page=await bucket().list({prefix:`exams/${id}/attempts/`,limit:1000,after,include:['customMetadata']} as any);out.push(...page.objects);if(out.length>=max){truncated=page.truncated||out.length>max;out.length=Math.min(out.length,max);break;}if(!page.truncated||!page.objects.length)break;after=page.objects[page.objects.length-1].key;}return {objects:out,truncated};}
export async function listAttempts(id:string,max=5000):Promise<{rows:AttemptRow[];truncated:boolean}>{const {objects,truncated}=await attemptObjects(id,max),rows:AttemptRow[]=[];for(let i=0;i<objects.length;i+=50){const chunk=await Promise.all(objects.slice(i,i+50).map(async o=>{try{if(o.customMetadata?.s)return JSON.parse(o.customMetadata.s) as AttemptRow;const full=await bucket().get(o.key);return full?attemptSummary(await full.json()):null;}catch{return null;}}));rows.push(...chunk.filter((r):r is AttemptRow=>!!r));}return {rows,truncated};}
export async function loadAttempts(id:string,max=3000){const {objects}=await attemptObjects(id,max),out:any[]=[];for(let i=0;i<objects.length;i+=50){const chunk=await Promise.all(objects.slice(i,i+50).map(async o=>{try{return await (await bucket().get(o.key))?.json<any>();}catch{return null;}}));out.push(...chunk.filter(Boolean));}return out;}

// Sürüm geçmişi: her güncelleme/geri almadan önce önceki tanım (cevap anahtarıyla, yalnız öğretmene açık) saklanır; son VERSION_LIMIT sürüm tutulur.
// Kaynak PDF sürümlenmez (yalnız en son yüklenen).
export const VERSION_LIMIT=10;
const versionKey=(id:string,n:number)=>`exams/${id}/versions/${String(n).padStart(6,'0')}.json`;
export async function snapshotVersion(id:string,old:any){await bucket().put(versionKey(id,old.version||1),JSON.stringify(old));const rows=await bucket().list({prefix:`exams/${id}/versions/`,limit:1000});const keys=rows.objects.map((o:any)=>o.key as string).sort();for(const k of keys.slice(0,Math.max(0,keys.length-VERSION_LIMIT)))await (bucket() as any).delete(k);}
export async function listVersions(id:string){const rows=await bucket().list({prefix:`exams/${id}/versions/`,limit:1000}),out:{version:number;title:string;subject?:string;count:number;updated?:string}[]=[];for(const o of rows.objects){const v=await bucket().get(o.key);if(!v)continue;const e=await v.json<any>();out.push({version:e.version||1,title:e.title,subject:e.subject,count:e.questions.length,updated:e.updated||e.created});}return out.sort((a,b)=>b.version-a.version);}
export async function readVersion(id:string,n:number){const o=await bucket().get(versionKey(id,n));if(!o)throw new NotFound('Sürüm bulunamadı.');return await o.json<any>();}

// Kalıcı silme (GERİ ALINAMAZ): sınavın tüm kayıtları (PDF, görseller, sürümler, sonuçlar, belirteçler, kilitler) ve liste kaydı silinir.
// Tanım ve liste kaydı en son silinir; yarıda kalırsa sınav hâlâ "silinmiş" görünür ve işlem yeniden denenebilir.
export async function purgeExam(id:string,e:any){const b=bucket() as any,definition=`exams/${id}/definition.json`;for(let round=0;round<200;round++){const rows=await b.list({prefix:`exams/${id}/`,limit:1000});const keys=rows.objects.map((o:any)=>o.key as string).filter((k:string)=>k!==definition);if(!keys.length)break;await removeKeys(keys);}await b.delete(definition);await b.delete(`owned/${e.owner}/${id}`);}

// "Sınavlarım" listesi: öğretmenin özetleri (owned/) sayfa sayfa okunur (en çok OWNED_SCAN_LIMIT), silinmişler ayrılır, ad/derse göre aranır,
// yeniden eskiye sıralanır ve istenen sayfa döner. (Eski davranış anahtar sırasıyla rastgele ilk 100 kaydı alıyordu.)
export const OWNED_SCAN_LIMIT=5000,EXAM_PAGE_SIZE=24,EXAM_PAGE_MAX=100;
export async function ownedSummaries(who:string){const all:any[]=[];let after:string|undefined,scanned=0,truncated=false;for(;;){const rows=await bucket().list({prefix:`owned/${who}/`,limit:1000,after,include:['customMetadata']} as any);for(const o of rows.objects){const x=JSON.parse((o as any).customMetadata?.summary||'{}');if(x.id&&x.created)all.push(x);}scanned+=rows.objects.length;if(scanned>=OWNED_SCAN_LIMIT){truncated=rows.truncated;break;}if(!rows.truncated||!rows.objects.length)break;after=rows.objects[rows.objects.length-1].key;}return {all,truncated};}
export async function listOwnedExams(who:string,opt:{deleted:boolean;q?:string;page?:unknown;pageSize?:unknown}){const {all,truncated}=await ownedSummaries(who);const needle=(opt.q||'').trim().toLocaleLowerCase('tr');const rowsOut=all.filter(x=>!!x.deleted===opt.deleted&&(!needle||`${x.title||''} ${x.subject||''}`.toLocaleLowerCase('tr').includes(needle))).sort((a,b)=>b.created.localeCompare(a.created)||b.id.localeCompare(a.id));const size0=Math.floor(Number(opt.pageSize)),pageSize=size0>=1?Math.min(size0,EXAM_PAGE_MAX):EXAM_PAGE_SIZE,pages=Math.max(1,Math.ceil(rowsOut.length/pageSize)),page0=Math.floor(Number(opt.page)),page=Math.min(pages,page0>=1?page0:1);const exams=await Promise.all(rowsOut.slice((page-1)*pageSize,page*pageSize).map(async x=>{const attempts=await (bucket() as any).count?.(`exams/${x.id}/attempts/`);return attempts===undefined?x:{...x,attempts};}));return {exams,total:rowsOut.length,page,pages,pageSize,truncated};}

// PDF kitaplığı: (1) sınavdan bağımsız yüklenen dosyalar pdfs/{sahip}/{uuid}; (2) sınavların kaynak PDF'leri exams/{id}/source.pdf. İkisi de yalnız sahibine açıktır.
export const PDF_LIMIT=100;
const pdfKey=(who:string,id:string)=>`pdfs/${who}/${id}`;
export const cleanPdfName=(v:unknown)=>{const name=String(v||'').replace(/[\p{Cc}<>:"/\\|?*]/gu,' ').replace(/\s+/g,' ').trim().slice(0,150);return /\.pdf$/i.test(name)?name:(name||'belge')+'.pdf';};
export async function checkPdf(file:unknown){if(!(file instanceof File))throw new Error('PDF dosyası seçin.');if(file.size>20*1024*1024)throw new Error('PDF en fazla 20 MB olabilir.');if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw new Error('Geçerli bir PDF yükleyin.');return file;}
export async function addPdf(who:string,file:File){const rows=await bucket().list({prefix:`pdfs/${who}/`,limit:PDF_LIMIT} as any);if(rows.objects.length>=PDF_LIMIT)throw new HttpError(409,'Kitaplıkta en fazla '+PDF_LIMIT+' PDF saklanabilir. Kullanmadığınız dosyaları silin.');const id=crypto.randomUUID(),meta={name:cleanPdfName(file.name),size:String(file.size),created:new Date().toISOString()};await bucket().put(pdfKey(who,id),file.stream(),{httpMetadata:{contentType:'application/pdf'},customMetadata:meta});return {id,...meta,size:file.size};}
export async function readPdf(who:string,id:string){const o=/^[a-f0-9-]{36}$/.test(id)?await bucket().get(pdfKey(who,id)):null;if(!o)throw new NotFound('PDF bulunamadı.');return o;}
export async function deletePdf(who:string,id:string){await readPdf(who,id);await (bucket() as any).delete(pdfKey(who,id));}
export type PdfRow={kind:'library'|'exam';id:string;name:string;size:number;created:string;title?:string};
export async function listPdfs(who:string):Promise<PdfRow[]>{const library=(await bucket().list({prefix:`pdfs/${who}/`,limit:PDF_LIMIT} as any)).objects.map((o:any)=>({kind:'library' as const,id:o.key.split('/').pop()!,name:o.customMetadata.name,size:Number(o.customMetadata.size),created:o.customMetadata.created}));const exams=(await ownedSummaries(who)).all.filter(e=>!e.deleted),source=(id:string)=>`exams/${id}/source.pdf`,sizes:Map<string,{size:number;updatedAt:string}>=await (bucket() as any).sizes(exams.map(e=>source(e.id)));return [...library,...exams.flatMap(e=>{const f=sizes.get(source(e.id));return f?[{kind:'exam' as const,id:e.id,name:e.pdfName||cleanPdfName(e.title),size:f.size,created:f.updatedAt,title:e.title}]:[];})].sort((a,b)=>b.created.localeCompare(a.created));}
export const attachment=(name:string)=>"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));

// Raporlar: öğretmenin silinmemiş sınavlarının sonuç özetleri (soru bazlı ayrıntı yok). days verilirse yalnız son N günün gönderimleri.
export const REPORT_ATTEMPT_LIMIT=20000;
export async function reportData(who:string,days=0){const {all}=await ownedSummaries(who),exams=all.filter(e=>!e.deleted).sort((a,b)=>b.created.localeCompare(a.created)),from=days>0?new Date(Date.now()-days*86400000).toISOString():'';let total=0,truncated=false;const out:{id:string;title:string;subject?:string;created:string;rows:AttemptRow[]}[]=[];for(let i=0;i<exams.length;i+=10){if(total>=REPORT_ATTEMPT_LIMIT){truncated=true;break;}const part=await Promise.all(exams.slice(i,i+10).map(async e=>({e,...await listAttempts(e.id)})));for(const {e,rows,truncated:t} of part){truncated||=t;total+=rows.length;out.push({id:e.id,title:e.title,subject:e.subject,created:e.created,rows:from?rows.filter(r=>r.submitted>=from):rows});}}return {exams:out,truncated};}
export const csvResponse=(body:string,name:string)=>new Response('\uFEFF'+body,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${name}.csv"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
