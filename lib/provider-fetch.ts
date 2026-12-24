import {lookup as dnsLookup,resolve4} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {BlockList,isIP} from 'node:net';

const GEMINI_HOST='generativelanguage.googleapis.com';
const KNOWN_HOSTS=new Set(['api.openai.com','openrouter.ai',GEMINI_HOST]);
const MAX_RESPONSE=10*1024*1024;
type Address={address:string;family:number};

const blocked=new BlockList();
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)blocked.addSubnet(net,bits,'ipv4');
for(const [net,bits] of [['2001::',23],['2001:db8::',32],['2002::',16]] as const)blocked.addSubnet(net,bits,'ipv6');
const globalV6=new BlockList();globalV6.addSubnet('2000::',3,'ipv6');
// Yalnız herkese açık adresler: özel ağ, döngü, bağlantı-yerel (bulut meta verisi) ve tünel aralıkları reddedilir.
export function isPublicAddress(ip:string){const v=isIP(ip);return v===4?!blocked.check(ip,'ipv4'):v===6?globalV6.check(ip,'ipv6')&&!blocked.check(ip,'ipv6'):false;}
async function resolveHost(host:string):Promise<Address[]>{try{return await dnsLookup(host,{all:true});}catch(e:any){if(e?.code!=='ENOTFOUND')throw e;return (await resolve4(host)).map(address=>({address,family:4}));}}
export async function publicAddresses(host:string,resolver=resolveHost){const found=await resolver(host);if(!found.length||found.some(a=>!isPublicAddress(a.address)))throw new Error('Bu adres özel bir ağa çözülüyor; güvenlik nedeniyle bağlanılamaz.');return found;}

// Bağlantı, denetlenen IP'ye sabitlenir: denetimden sonra DNS yanıtını değiştirmek işe yaramaz. Yönlendirme izlenmez.
function pinnedFetch(url:URL,init:RequestInit,addresses:Address[]):Promise<Response>{
 if(init.body!==undefined&&typeof init.body!=='string')throw new TypeError('Yalnız metin istek gövdesi desteklenir.');
 return new Promise((resolve,reject)=>{
  const lookup=((_hostname:string,options:any,callback:any)=>{if(typeof options==='function'){callback=options;options={};}if(options?.all)callback(null,addresses);else callback(null,addresses[0].address,addresses[0].family);}) as any;
  const body=init.body as string|undefined,headers={...init.headers as Record<string,string>,...(body===undefined?{}:{'Content-Length':String(Buffer.byteLength(body))})};
  const request=httpsRequest(url,{method:init.method||'GET',headers,signal:init.signal||undefined,lookup},response=>{
   const chunks:Buffer[]=[];let size=0;
   response.on('data',chunk=>{size+=chunk.length;if(size>MAX_RESPONSE){request.destroy(new Error('Sağlayıcı yanıtı çok büyük.'));return;}chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));});
   response.on('error',reject);
   response.on('end',()=>{
    const out=new Headers(),status=response.statusCode||502;
    for(const [name,value] of Object.entries(response.headers)){if(Array.isArray(value))for(const item of value)out.append(name,item);else if(value!==undefined)out.set(name,String(value));}
    resolve(new Response([204,205,304].includes(status)?null:Buffer.concat(chunks),{status,statusText:response.statusMessage,headers:out}));
   });
  });
  request.on('error',reject);
  if(body!==undefined)request.write(body);
  request.end();
 });
}

export async function providerFetch(input:string|URL|Request,init:RequestInit={}):Promise<Response>{
 const url=new URL(input instanceof Request?input.url:String(input));
 // http yalnız AI_ALLOW_LOCAL ile aiBase'in kabul ettiği döngü adresinde görülür.
 if(url.protocol==='http:'){if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||process.env.AI_ALLOW_LOCAL!=='true')throw new Error('Yerel AI adresi kapalı.');return fetch(input,init);}
 if(!KNOWN_HOSTS.has(url.hostname))return pinnedFetch(url,init,await publicAddresses(url.hostname));
 try{return await fetch(input,init);}catch(error:any){
  if(error?.cause?.code!=='ENOTFOUND'||url.hostname!==GEMINI_HOST)throw error;
  const [address]=await resolve4(url.hostname);if(!address)throw new Error('Gemini DNS çözümlemesi adres döndürmedi.');
  return pinnedFetch(url,init,[{address,family:4}]);
 }
}
