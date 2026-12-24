export const runtime='nodejs';
export const dynamic='force-dynamic';
import {owner,error,rateLimit,sameOrigin} from '../../../../lib/server';
import {listModels} from '../../../../lib/ai';
import {allowLocalAI,withSavedKey} from '../../../../lib/ai-settings';
import {providerFetch} from '../../../../lib/provider-fetch';
// Sağlayıcının kendi model listesi (GET {adres}/models). Anahtar yalnız bu istekte kullanılır.
export async function POST(request:Request){try{sameOrigin(request);const o=await owner();rateLimit('ai-models',o,30);const raw=await request.text();if(raw.length>5000)throw new Error('İstek çok büyük.');const models=await listModels(await withSavedKey(o,JSON.parse(raw)),providerFetch,request.signal,allowLocalAI());return Response.json({models},{headers:{'Cache-Control':'no-store'}});}catch(e){return error(e);}}
