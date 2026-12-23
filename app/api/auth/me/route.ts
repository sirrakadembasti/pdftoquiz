import {cookies} from 'next/headers';
import {db} from '../../../../lib/db';
import {activeSessions,cleanName,cookieName,sessionUser} from '../../../../lib/local-auth';
import {sameOrigin,error} from '../../../../lib/server';
const headers={'Cache-Control':'no-store'};
const signedIn=async()=>sessionUser((await cookies()).get(cookieName)?.value);
export async function GET(){const u=await signedIn();return Response.json({user:u?{name:u.name,email:u.email,role:u.role,createdAt:u.createdAt}:null,...(u?{sessions:await activeSessions(u.id)}:{})},{headers});}
// Profil: yalnız ad değişir; e-posta giriş kimliğidir, rol ve durum yalnız yönetim panelinden değişir.
export async function PATCH(request:Request){try{sameOrigin(request);const u=await signedIn();if(!u)throw new Error('AUTH');const raw=await request.text();if(raw.length>1000)throw new Error('İstek çok büyük.');const name=cleanName(JSON.parse(raw)?.name);await db.user.update({where:{id:u.id},data:{name}});return Response.json({ok:true,name},{headers});}catch(e){return error(e);}}
