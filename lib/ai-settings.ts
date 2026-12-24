import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {aiBase} from './ai';
import {sqliteBucket} from './storage';

// Öğretmenin isteyerek hatırlattığı AI ayarları: StoredObject 'ai-settings/{ownerHash}'. API anahtarı AES-256-GCM ile şifrelidir ve hiçbir yanıtta geri verilmez.
export type AISettings={provider:string;name:string;base:string;model:string;strategy:string};
type Stored=AISettings&{secret:string|null};
const KEY_FILE='ai-encryption.key',BROKEN='Kayıtlı API anahtarı çözülemedi. Anahtarı AI ayarlarından yeniden girin.';
export const allowLocalAI=()=>process.env.AI_ALLOW_LOCAL==='true';
// Şifreleme anahtarı veritabanının DIŞINDA, onunla aynı klasörde durur: yalnız veritabanı yedeğini ele geçiren API anahtarını okuyamaz.
function masterKey(){
 const file=resolve(dirname(resolve((process.env.DATABASE_URL||'file:./data/quiz.db').slice(5))),KEY_FILE);
 if(!existsSync(file)){mkdirSync(dirname(file),{recursive:true});try{writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}catch(e:any){if(e.code!=='EEXIST')throw e;}}
 const key=Buffer.from(readFileSync(file,'utf8').trim(),'hex');if(key.length!==32)throw new Error(BROKEN);return key;
}
// Şifreli metin hesaba ve adrese bağlıdır (AAD): başka hesaba ya da başka adrese taşınan kayıt çözülmez.
const aad=(owner:string,base:string)=>Buffer.from(owner+'|'+base);
function seal(secret:string,owner:string,base:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',masterKey(),iv).setAAD(aad(owner,base));const data=Buffer.concat([c.update(secret,'utf8'),c.final()]);return [iv,c.getAuthTag(),data].map(b=>b.toString('base64')).join('.');}
function open(payload:string,owner:string,base:string){try{const [iv,tag,data]=payload.split('.').map(p=>Buffer.from(p,'base64'));const d=createDecipheriv('aes-256-gcm',masterKey(),iv,{authTagLength:16}).setAAD(aad(owner,base));d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');}catch{throw new Error(BROKEN);}}
const at=(owner:string)=>'ai-settings/'+owner;
async function read(owner:string):Promise<Stored|null>{const o=await sqliteBucket.get(at(owner));return o?o.json<Stored>():null;}
export async function getAISettings(owner:string){const s=await read(owner);return s?{provider:s.provider,name:s.name,base:s.base,model:s.model,strategy:s.strategy,hasKey:!!s.secret}:null;}
export async function deleteAISettings(owner:string){await sqliteBucket.delete(at(owner));}
const field=(v:unknown,max:number,label:string,required=false)=>{const s=typeof v==='string'?v.trim():'';if(required&&!s||s.length>max||/[\u0000-\u001f]/.test(s))throw new Error(label+' geçersiz.');return s;};
export async function saveAISettings(owner:string,input:any){
 const base=aiBase(input?.base,allowLocalAI()),key=field(input?.key,1000,'API anahtarı'),old=await read(owner);
 const next:Stored={provider:field(input?.provider,60,'Sağlayıcı',true),name:field(input?.name,80,'Sağlayıcı adı'),base,model:field(input?.model,200,'Model',true),strategy:['automatic','local-first','ai-first'].includes(input?.strategy)?input.strategy:'automatic',secret:key?seal(key,owner,base):old?.base===base?old.secret:null};
 await sqliteBucket.put(at(owner),JSON.stringify(next));return getAISettings(owner);
}
// Kayıtlı anahtar yalnız birlikte kaydedildiği adrese gönderilir.
export async function withSavedKey(owner:string,payload:any){
 if(payload?.saved!==true)return payload;
 const s=await read(owner);if(!s?.secret)throw new Error('Kayıtlı API anahtarı yok. AI ayarlarından anahtar girin.');
 if(aiBase(payload.base,allowLocalAI())!==s.base)throw new Error('Kayıtlı anahtar başka bir adres için. Bu adresin anahtarını yeniden girin.');
 return {...payload,key:open(s.secret,owner,s.base)};
}
