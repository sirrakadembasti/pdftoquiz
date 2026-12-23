import {register,registrationOpen} from '../../../../lib/local-auth';
import {demoLogin} from '../../../../lib/demo';
import {clientIp,error,HttpError,rateLimit,sameOrigin} from '../../../../lib/server';
const headers={'Cache-Control':'no-store'};
// Giriş ekranı bilgisi: kayıt açık mı ve (yalnız .env'de tanımlıysa) herkese açık demo hesabı.
export async function GET(){try{return Response.json({open:registrationOpen(),demo:await demoLogin()},{headers});}catch(e){return error(e);}}
export async function POST(request:Request){try{sameOrigin(request);rateLimit('register',clientIp(request),10);const raw=await request.text();if(raw.length>4000)throw new Error('İstek çok büyük.');const b=JSON.parse(raw);await register({name:b?.name,email:b?.email,password:b?.password});return Response.json({ok:true},{status:201,headers});}catch(e:any){
 if(e?.message==='EMAIL_TAKEN')return error(new HttpError(409,'Bu e-posta adresiyle bir hesap zaten var. Giriş yapmayı deneyin.'));
 if(e?.message==='REGISTRATION_CLOSED')return error(new HttpError(403,'Yeni kayıt bu sunucuda kapalı.'));
 return error(e);}}
