import {cookies} from 'next/headers';
import {db} from '../../../../lib/db';
import {activeSessions,cleanName,cookieName,sessionUser} from '../../../../lib/local-auth';
import {sameOrigin,error,Forbidden} from '../../../../lib/server';
import {DEMO_LOCKED,isDemoUser} from '../../../../lib/demo';
const headers={'Cache-Control':'no-store'};
const signedIn=async()=>sessionUser((await cookies()).get(cookieName)?.value);
export async function GET(){const u=await signedIn();return Response.json({user:u?{name:u.name,email:u.email,createdAt:u.createdAt,...(await isDemoUser(u.id)?{demo:true}:{})}:null,...(u?{sessions:await activeSessions(u.id)}:{})},{headers});}
// Profil: yalnız ad değişir; e-posta giriş kimliğidir. Herkesle paylaşılan demo hesabı değiştirilemez.
export async function PATCH(request:Request){try{sameOrigin(request);const u=await signedIn();if(!u)throw new Error('AUTH');if(await isDemoUser(u.id))throw new Forbidden(DEMO_LOCKED);const raw=await request.text();if(raw.length>1000)throw new Error('İstek çok büyük.');const name=cleanName(JSON.parse(raw)?.name);await db.user.update({where:{id:u.id},data:{name}});return Response.json({ok:true,name},{headers});}catch(e){return error(e);}}
