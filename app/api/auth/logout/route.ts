import {cookies} from 'next/headers';
import {cookieName,revokeSession} from '../../../../lib/local-auth';
import {sameOrigin,Forbidden} from '../../../../lib/server';
export async function POST(request:Request){try{sameOrigin(request);const jar=await cookies();await revokeSession(jar.get(cookieName)?.value);jar.delete(cookieName);return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});}catch(e){if(e instanceof Forbidden)return Response.json({error:e.message},{status:403});return Response.json({error:'Çıkış tamamlanamadı.'},{status:400});}}
