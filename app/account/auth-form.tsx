'use client';
import {useEffect,useState} from 'react';
import {Eye,EyeOff,Clock} from 'lucide-react';
import {api} from '../client-ui';

const post=(url:string,body:unknown)=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
export const passwordHint='En az 12 karakter. Birkaç kelimelik bir cümle hem güçlü hem kolay hatırlanır.';

export function PasswordInput({label,value,onChange,autoComplete,hint,minLength}:{label:string;value:string;onChange:(v:string)=>void;autoComplete:string;hint?:string;minLength?:number}){
 const [show,setShow]=useState(false);
 return <div className="field"><label>{label}<input type={show?'text':'password'} autoComplete={autoComplete} required minLength={minLength} maxLength={256} value={value} onChange={e=>onChange(e.target.value)}/></label>
  <button type="button" className="field-eye" aria-label={show?'Gizle':'Göster'} title={show?'Gizle':'Göster'} onClick={()=>setShow(!show)}>{show?<EyeOff size={16}/>:<Eye size={16}/>}</button>{hint&&<small>{hint}</small>}</div>;
}

// Yalnız uygulama içi adrese dönülür (açık yönlendirme engeli).
function returnPath(){const path=new URLSearchParams(location.search).get('return_to')||'/';return /^\/(?![\/\\])/.test(path)?path:'/';}

export function AuthForm(){
 const [tab,setTab]=useState<'login'|'register'>('login'),[mode,setMode]=useState<string>(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[pending,setPending]=useState(false),[forgot,setForgot]=useState(false);
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[again,setAgain]=useState('');
 useEffect(()=>{if(new URLSearchParams(location.search).get('mode')==='register')setTab('register');api('/api/auth/register').then(d=>setMode(d.mode||'closed')).catch(()=>setMode('closed'));},[]);
 const choose=(t:'login'|'register')=>{setTab(t);setNotice('');setPassword('');setAgain('');setPending(false);};
 async function login(e:React.FormEvent){e.preventDefault();setNotice('');setBusy(true);try{await post('/api/auth/login',{email,password});location.assign(returnPath());}catch(e:any){setNotice(e.message);setPassword('');setBusy(false);}}
 async function register(e:React.FormEvent){e.preventDefault();setNotice('');if(password.length<12){setNotice('Şifre en az 12 karakter olmalı.');return;}if(password!==again){setNotice('Şifreler aynı değil.');return;}setBusy(true);
  try{const d=await post('/api/auth/register',{name,email,password});if(!d.pending){await post('/api/auth/login',{email,password});location.assign(returnPath());return;}setPending(true);setPassword('');setAgain('');}catch(e:any){setNotice(e.message);}setBusy(false);}
 if(pending)return <section className="auth-card auth-done"><Clock size={30}/><h1>Kaydınız alındı</h1><p>Hesabınız yönetici onayı bekliyor. Onaylandığında <b>{email}</b> adresi ve belirlediğiniz şifreyle giriş yapabilirsiniz.</p><button className="btn primary" onClick={()=>choose('login')}>Giriş ekranına dön</button></section>;
 return <section className="auth-card">
  <h1>{tab==='login'?'Hoş geldiniz':'Hesap oluşturun'}</h1><p className="auth-lead">{tab==='login'?'Sınavlarınıza ulaşmak için giriş yapın.':'Sınav hazırlayıp paylaşmak için öğretmen hesabı açın.'}</p>
  <div className="auth-tabs" role="tablist" aria-label="Giriş veya kayıt"><button type="button" role="tab" aria-selected={tab==='login'} onClick={()=>choose('login')}>Giriş yap</button><button type="button" role="tab" aria-selected={tab==='register'} onClick={()=>choose('register')}>Kayıt ol</button></div>
  {notice&&<p className="form-note error" role="alert">{notice}</p>}
  {tab==='login'?<form onSubmit={login} aria-label="Giriş">
   <label>E-posta<input type="email" autoComplete="username" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <PasswordInput label="Şifre" autoComplete="current-password" value={password} onChange={setPassword}/>
   <button className="btn primary" disabled={busy}>{busy?'Giriş yapılıyor…':'Giriş yap'}</button>
   <button type="button" className="link-button" aria-expanded={forgot} onClick={()=>setForgot(!forgot)}>Şifremi unuttum</button>
   {forgot&&<p className="form-note">Yöneticinizden geçici şifre isteyin; giriş yaptıktan sonra Hesabım bölümünden değiştirin. Tek yönetici sizseniz sunucuda <code>pnpm user:reset</code> komutunu çalıştırın.</p>}
  </form>:mode==='closed'?<p className="form-note">Yeni kayıt şu anda kapalı. Hesap için yöneticinize başvurun.</p>:<form onSubmit={register} aria-label="Kayıt">
   <label>Ad soyad<input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>E-posta<input type="email" autoComplete="username" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <PasswordInput label="Şifre" autoComplete="new-password" minLength={12} hint={passwordHint} value={password} onChange={setPassword}/>
   <PasswordInput label="Şifre (tekrar)" autoComplete="new-password" value={again} onChange={setAgain}/>
   {mode==='approval'&&<p className="form-note">Hesabınız yönetici onayından sonra kullanıma açılır.</p>}
   <button className="btn primary" disabled={busy||!mode}>{busy?'Gönderiliyor…':'Hesap oluştur'}</button>
  </form>}
  <p className="auth-foot">Öğrenci misiniz? Hesap gerekmez; öğretmeninizin paylaştığı sınav bağlantısını açın.</p>
 </section>;
}
