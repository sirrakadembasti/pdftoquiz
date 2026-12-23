import {randomBytes} from 'node:crypto';
import {db} from './db';
import {createTeacher,passwordHash,passwordMatches} from './local-auth';

type Env=Record<string,string|undefined>;
const SETTING='demoUserId';
export const DEMO_LOCKED='Demo hesabı herkesle paylaşılır; adı ve şifresi değiştirilemez. Kendi hesabınızı oluşturun.';
// .env içinde DEMO_PASSWORD boşsa demo hesabı kapalıdır.
export function demoConfig(env:Env=process.env){const email=(env.DEMO_EMAIL||'demo@local.test').trim().toLowerCase(),password=env.DEMO_PASSWORD||'';return password?{email,password}:null;}
async function demoUser(){const id=await db.setting.get(SETTING);return id?db.user.findUnique({where:{id}}):null;}
export async function isDemoUser(id:string){return await db.setting.get(SETTING)===id;}
// Giriş ekranında gösterilecek bilgi: yalnız hesabı gerçekten bu uygulama açtıysa (aynı e-postalı gerçek hesap açıklanmaz).
export async function demoLogin(env:Env=process.env){const cfg=demoConfig(env),u=cfg&&await demoUser();return cfg&&u&&u.email===cfg.email&&passwordMatches(cfg.password,u.passwordHash)?cfg:null;}
export type DemoResult='disabled'|'invalid'|'conflict'|'ready';
// Her açılışta: hesap yoksa oluşturur, şifreyi .env ile eşitler. Demo kapatılınca herkesin bildiği şifre geçersiz kılınır, oturumlar kapanır; veriler silinmez.
export async function ensureDemo(env:Env=process.env,seed?:(userId:string)=>Promise<void>):Promise<DemoResult>{
 const cfg=demoConfig(env),valid=!!cfg&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cfg.email)&&cfg.password.length>=12&&cfg.password.length<=256;
 let user=await demoUser();
 if(user&&(!valid||user.email!==cfg!.email)){await db.user.update({where:{id:user.id},data:{passwordHash:passwordHash(randomBytes(32).toString('hex'))}});await db.session.deleteMany({where:{userId:user.id}});user=null;}
 if(!cfg)return 'disabled';
 if(!valid)return 'invalid';
 if(!user){const same=await db.user.findUnique({where:{email:cfg.email}});if(same)return 'conflict';user=await createTeacher(cfg.email,'Demo Öğretmen',cfg.password);await db.setting.set(SETTING,user.id);}
 else if(!passwordMatches(cfg.password,user.passwordHash)){await db.user.update({where:{id:user.id},data:{passwordHash:passwordHash(cfg.password)}});await db.session.deleteMany({where:{userId:user.id}});}
 if(seed)await seed(user.id);
 return 'ready';
}
