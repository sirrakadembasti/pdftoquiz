import {register,registrationMode} from '../../../../lib/local-auth';
import {clientIp,error,HttpError,rateLimit,sameOrigin} from '../../../../lib/server';
const headers={'Cache-Control':'no-store'};
export async function GET(){try{return Response.json({mode:await registrationMode()},{headers});}catch(e){return error(e);}}
// Yeni öğretmen kaydı. Rol ve durum istemciden okunmaz; yanıt yalnız hesabın hemen etkin olup olmadığını bildirir.
export async function POST(request:Request){try{sameOrigin(request);rateLimit('register',clientIp(request),10);const raw=await request.text();if(raw.length>4000)throw new Error('İstek çok büyük.');const b=JSON.parse(raw);const u=await register({name:b?.name,email:b?.email,password:b?.password});return Response.json({ok:true,pending:u.status==='pending'},{status:201,headers});}catch(e:any){
 if(e?.message==='EMAIL_TAKEN')return error(new HttpError(409,'Bu e-posta adresiyle bir hesap zaten var. Giriş yapmayı deneyin.'));
 if(e?.message==='REGISTRATION_CLOSED')return error(new HttpError(403,'Yeni kayıt şu anda kapalı. Hesap için yöneticinize başvurun.'));
 if(e?.message==='REGISTRATION_FULL')return error(new HttpError(429,'Onay bekleyen çok fazla kayıt var. Daha sonra tekrar deneyin.'));
 return error(e);}}
