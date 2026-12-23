'use client';
import {useEffect,useState} from 'react';
import {FileText,UserRound,Users,Settings2,ArrowLeft,LogOut} from 'lucide-react';
import {api} from '../client-ui';
import {AuthForm,PasswordInput,passwordHint} from './auth-form';
import {AdminPanel,ROLE} from './admin-panel';

type Tab='profile'|'users'|'app';
const send=(url:string,body:unknown,method='POST')=>api(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
export default function Account(){
 const [ready,setReady]=useState(false),[user,setUser]=useState<any>(null),[sessions,setSessions]=useState<number|null>(null),[tab,setTab]=useState<Tab>('profile'),[notice,setNotice]=useState<{text:string;ok?:boolean}|null>(null),[busy,setBusy]=useState(false);
 const [name,setName]=useState(''),[current,setCurrent]=useState(''),[next,setNext]=useState(''),[again,setAgain]=useState('');
 const fail=(e:any)=>setNotice({text:e.message});
 const refresh=()=>api('/api/auth/me').then(d=>{setUser(d.user);setName(d.user?.name||'');setSessions(typeof d.sessions==='number'?d.sessions:null);}).catch(fail).finally(()=>setReady(true));
 useEffect(()=>{try{if(localStorage.getItem('pdfquiz-theme')==='dark')document.documentElement.dataset.theme='dark';}catch{}const t=new URLSearchParams(location.search).get('tab');if(t==='users'||t==='app')setTab(t);refresh();},[]);
 const choose=(t:Tab)=>{setTab(t);setNotice(null);try{history.replaceState(null,'',t==='profile'?'/account':'/account?tab='+t);}catch{}};
 async function run(work:()=>Promise<void>){setNotice(null);setBusy(true);try{await work();}catch(e){fail(e);}finally{setBusy(false);}}
 const logout=()=>run(async()=>{await send('/api/auth/logout',{});location.assign('/account');});
 const saveName=(e:React.FormEvent)=>{e.preventDefault();return run(async()=>{const d=await send('/api/auth/me',{name},'PATCH');setUser({...user,name:d.name});setName(d.name);setNotice({text:'Profil kaydedildi.',ok:true});});};
 async function changePassword(e:React.FormEvent){e.preventDefault();if(next!==again){setNotice({text:'Yeni şifreler aynı değil.'});return;}if(next.length<12){setNotice({text:'Yeni şifre en az 12 karakter olmalı.'});return;}await run(async()=>{const d=await send('/api/auth/password',{current,next});setCurrent('');setNext('');setAgain('');await refresh();setNotice({text:'Şifre değiştirildi.'+(d.revoked?` Diğer ${d.revoked} oturum kapatıldı.`:''),ok:true});});}
 const revoke=(scope:'others'|'all')=>run(async()=>{const d=await send('/api/auth/sessions',{scope});if(scope==='all'){location.assign('/account');return;}await refresh();setNotice({text:d.revoked?`${d.revoked} diğer oturum kapatıldı.`:'Kapatılacak başka oturum yok.',ok:true});});
 const brand=<a className="brand" href="/" aria-label="Ana sayfa"><span className="brand-icon"><FileText size={22}/></span><span>quiz<span className="brand-dot">.</span><small>PDF TO ONLINE</small></span></a>;
 const note=notice&&<p className={'form-note '+(notice.ok?'ok':'error')} role={notice.ok?'status':'alert'}>{notice.text}</p>;
 if(!ready)return <main className="auth-page">{brand}<p className="form-note">Yükleniyor…</p></main>;
 if(!user)return <main className="auth-page">{brand}{note}<AuthForm/><a className="auth-back" href="/"><ArrowLeft size={14}/> Ana ekrana dön</a></main>;
 const admin=user.role==='admin',active:Tab=admin?tab:'profile';
 const tabs:[Tab,string,React.ReactNode][]=[['profile','Hesabım',<UserRound size={17} key="i"/>],...(admin?[['users','Kullanıcılar',<Users size={17} key="i"/>],['app','Uygulama',<Settings2 size={17} key="i"/>]] as [Tab,string,React.ReactNode][]:[])];
 return <div className="account-shell"><header className="account-top">{brand}<div className="row-actions"><a className="btn primary" href="/">Sınavlarıma git</a><button className="btn" disabled={busy} onClick={logout}><LogOut size={14}/> Çıkış yap</button></div></header>
  <div className="account-body"><nav className="account-nav" aria-label="Hesap ve yönetim">{tabs.map(([id,label,icon])=><button key={id} aria-current={active===id?'page':undefined} onClick={()=>choose(id)}>{icon} {label}</button>)}</nav>
  <main className="account-main"><h1>{active==='profile'?'Hesabım':active==='users'?'Kullanıcı yönetimi':'Uygulama yönetimi'}</h1>{note}
  {active!=='profile'?<AdminPanel section={active}/>:<>
   <section className="panel-card" aria-label="Profil"><h2>Profil</h2><p>{user.email} · {ROLE[user.role as keyof typeof ROLE]||'Öğretmen'}</p><form className="stack-form" onSubmit={saveName} aria-label="Profil bilgileri"><label>Ad soyad<input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><button className="btn primary" disabled={busy||name.trim()===user.name}>Kaydet</button></form></section>
   <section className="panel-card"><h2>Şifre</h2><form className="stack-form" onSubmit={changePassword} aria-label="Şifre değiştir">
    <PasswordInput label="Mevcut şifre" autoComplete="current-password" value={current} onChange={setCurrent}/>
    <PasswordInput label="Yeni şifre" autoComplete="new-password" minLength={12} hint={passwordHint} value={next} onChange={setNext}/>
    <PasswordInput label="Yeni şifre (tekrar)" autoComplete="new-password" value={again} onChange={setAgain}/>
    <button className="btn primary" disabled={busy}>Şifreyi değiştir</button><p className="form-note">Şifre değişince bu cihaz dışındaki tüm oturumlar kapanır.</p></form></section>
   <section className="panel-card" aria-label="Oturumlar"><h2>Oturumlar</h2><p>{sessions===null?'Etkin oturum sayısı okunamadı.':`${sessions} etkin oturum (bu cihaz dahil).`} Oturumlar 7 gün sonra kendiliğinden sona erer.</p>
    <div className="row-actions"><button className="btn" disabled={busy} onClick={()=>revoke('others')}>Diğer oturumları kapat</button><button className="btn" disabled={busy} onClick={()=>revoke('all')}>Tüm oturumlardan çık</button></div></section>
  </>}</main></div></div>;
}
