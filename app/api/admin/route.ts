import {createHash} from 'node:crypto';
import {statSync} from 'node:fs';
import {db,databasePath} from '../../../lib/db';
import {activeSessions,addUser,passwordHash,registrationSetting,REGISTRATION_MODES,revokeOtherSessions,temporaryPassword} from '../../../lib/local-auth';
import {error,HttpError,NotFound,requireAdmin,sameOrigin} from '../../../lib/server';
const headers={'Cache-Control':'no-store'};
const ownerHash=(id:string)=>createHash('sha256').update(id).digest('hex');
// Yönetim paneli özeti: hesaplar, kayıt ayarı ve sayılar. Sınav içeriği, cevap anahtarı ve şifre özeti yanıtta yoktur.
export async function GET(){try{const me=await requireAdmin();
 const counts=new Map<string,number>();let exams=0;for(const o of await db.storedObject.ownedSummaries()){let deleted=false;try{deleted=!!JSON.parse(JSON.parse(o.customMetadata||'{}').summary||'{}').deleted;}catch{}if(deleted)continue;exams++;const who=o.key.split('/')[1];counts.set(who,(counts.get(who)||0)+1);}
 const users=await Promise.all((await db.user.findMany()).map(async u=>({id:u.id,name:u.name,email:u.email,role:u.role,status:u.status,createdAt:u.createdAt,lastLoginAt:u.lastLoginAt,exams:counts.get(ownerHash(u.id))||0,sessions:await activeSessions(u.id),self:u.id===me.userId})));
 let databaseBytes=0;try{databaseBytes=statSync(databasePath).size;}catch{}
 return Response.json({users,registration:await registrationSetting(),stats:{users:users.filter(u=>u.status==='active').length,pending:users.filter(u=>u.status==='pending').length,exams,attempts:await db.storedObject.countAttempts(),databaseBytes}},{headers});
}catch(e){return error(e);}}
// {action, ...}: create, approve, reject, disable, enable, role, reset-password, registration.
// Yönetici kendi rolünü/durumunu değiştiremez; böylece en az bir etkin yönetici her zaman kalır.
export async function POST(request:Request){try{sameOrigin(request);const me=await requireAdmin();const raw=await request.text();if(raw.length>4000)throw new Error('İstek çok büyük.');const b=JSON.parse(raw);if(!b||typeof b.action!=='string')throw new Error('İşlem geçersiz.');
 if(b.action==='registration'){if(!REGISTRATION_MODES.includes(b.mode))throw new Error('Kayıt ayarı geçersiz.');await db.setting.set('registration',b.mode);return Response.json({ok:true},{headers});}
 if(b.action==='create'){if(b.role!=='admin'&&b.role!=='teacher')throw new Error('Rol geçersiz.');const password=temporaryPassword();try{await addUser({name:b.name,email:b.email,password,role:b.role,status:'active'});}catch(e:any){if(e?.message==='EMAIL_TAKEN')throw new HttpError(409,'Bu e-posta adresiyle bir hesap zaten var.');throw e;}return Response.json({ok:true,password},{status:201,headers});}
 if(typeof b.id!=='string')throw new Error('Kullanıcı geçersiz.');const u=await db.user.findUnique({where:{id:b.id}});if(!u)throw new NotFound('Kullanıcı bulunamadı.');const where={id:u.id};
 if(u.id===me.userId)throw new Error('Kendi hesabınızı buradan değiştiremezsiniz; "Hesabım" bölümünü kullanın.');
 if(b.action==='approve'){if(u.status!=='pending')throw new Error('Bu hesap onay beklemiyor.');await db.user.update({where,data:{status:'active'}});}
 else if(b.action==='reject'){if(!await db.user.deletePending({id:u.id}))throw new Error('Yalnız onay bekleyen kayıt reddedilebilir.');}
 else if(b.action==='disable'){if(u.status!=='active')throw new Error('Bu hesap etkin değil.');await db.user.update({where,data:{status:'disabled'}});await revokeOtherSessions(u.id);}
 else if(b.action==='enable'){if(u.status!=='disabled')throw new Error('Bu hesap devre dışı değil.');await db.user.update({where,data:{status:'active'}});}
 else if(b.action==='role'){if(b.role!=='admin'&&b.role!=='teacher')throw new Error('Rol geçersiz.');if(u.status!=='active')throw new Error('Yalnız etkin hesabın rolü değiştirilebilir.');await db.user.update({where,data:{role:b.role}});}
 else if(b.action==='reset-password'){if(u.status==='pending')throw new Error('Önce kaydı onaylayın.');const password=temporaryPassword();await db.user.update({where,data:{passwordHash:passwordHash(password)}});await revokeOtherSessions(u.id);return Response.json({ok:true,password},{headers});}
 else throw new Error('İşlem geçersiz.');
 return Response.json({ok:true},{headers});
}catch(e){return error(e);}}
