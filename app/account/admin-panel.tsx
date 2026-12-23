'use client';
import {useEffect,useState} from 'react';
import {Copy,Plus,Search} from 'lucide-react';
import {api,Modal} from '../client-ui';

type Row={id:string;name:string;email:string;role:'admin'|'teacher';status:'active'|'pending'|'disabled';createdAt:string;lastLoginAt:string|null;exams:number;sessions:number;self:boolean};
type Data={users:Row[];registration:'approval'|'open'|'closed';stats:{users:number;pending:number;exams:number;attempts:number;databaseBytes:number}};
export const ROLE={admin:'Yönetici',teacher:'Öğretmen'} as const;
const STATUS={active:'Etkin',pending:'Onay bekliyor',disabled:'Devre dışı'} as const;
const when=(v:string|null)=>v?new Date(v).toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'}):'Henüz yok';
const size=(n:number)=>n>=1048576?(n/1048576).toLocaleString('tr-TR',{maximumFractionDigits:1})+' MB':Math.ceil(n/1024)+' KB';
const MODES=[['approval','Yönetici onayıyla','Yeni hesap siz onaylayana kadar giriş yapamaz. Önerilen ayar.'],['open','Herkese açık','Kayıt olan herkes hemen öğretmen hesabı kullanır.'],['closed','Kapalı','Hesapları yalnız yönetici oluşturur.']] as const;
type Confirm={title:string;text:string;button:string;body:Record<string,string>;done:string};

export function AdminPanel({section}:{section:'users'|'app'}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const [confirm,setConfirm]=useState<Confirm|null>(null),[creating,setCreating]=useState(false),[secret,setSecret]=useState<{who:string;password:string}|null>(null),[copied,setCopied]=useState('');
 const [form,setForm]=useState({name:'',email:'',role:'teacher'});
 const load=()=>api('/api/admin').then(d=>{setData(d);setError('');}).catch((e:any)=>setError(e.message));
 useEffect(()=>{load();},[]);
 async function act(body:Record<string,string>,done:string,who=''){setBusy(true);setError('');setMessage('');try{const d=await api('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});setConfirm(null);setCreating(false);if(d.password){setCopied('');setSecret({who,password:d.password});}setMessage(done);await load();return true;}catch(e:any){setConfirm(null);setError(e.message);return false;}finally{setBusy(false);}}
 async function create(e:React.FormEvent){e.preventDefault();if(await act({action:'create',...form},'Hesap oluşturuldu.',form.email))setForm({name:'',email:'',role:'teacher'});}
 async function copy(){try{await navigator.clipboard.writeText(secret!.password);setCopied('Kopyalandı.');}catch{setCopied('Kopyalanamadı; şifreyi seçip elle kopyalayın.');}}
 const notes=<>{error&&!creating&&<p className="form-note error" role="alert">{error}</p>}{message&&<p className="form-note ok" role="status">{message}</p>}</>;
 if(!data)return <>{notes}{!error&&<p className="form-note">Yükleniyor…</p>}</>;
 if(section==='app')return <>{notes}
  <section className="panel-card" aria-label="Genel durum"><h2>Genel durum</h2><dl className="stat-grid"><div><dt>Etkin kullanıcı</dt><dd>{data.stats.users}</dd></div><div><dt>Onay bekleyen</dt><dd>{data.stats.pending}</dd></div><div><dt>Sınav</dt><dd>{data.stats.exams}</dd></div><div><dt>Öğrenci sonucu</dt><dd>{data.stats.attempts}</dd></div><div><dt>Veritabanı</dt><dd>{size(data.stats.databaseBytes)}</dd></div></dl></section>
  <section className="panel-card"><h2>Yeni kayıtlar</h2><fieldset className="choice-list" disabled={busy}><legend>Kimler öğretmen hesabı açabilir?</legend>{MODES.map(([value,title,text])=><label key={value} className={data.registration===value?'selected':''}><input type="radio" name="registration" value={value} checked={data.registration===value} onChange={()=>act({action:'registration',mode:value},'Kayıt ayarı kaydedildi.')}/><span><b>{title}</b><small>{text}</small></span></label>)}</fieldset></section>
  <section className="panel-card"><h2>Bakım</h2><p>Veritabanı yedeği sunucuda <code>pnpm backup</code> komutuyla alınır. Yapay zekâ sağlayıcı profilleri ayrı parolalı LLM panelinden yönetilir.</p><div className="row-actions"><a className="btn" href="/llm">LLM panelini aç</a></div></section></>;
 const needle=search.trim().toLocaleLowerCase('tr'),order={pending:0,active:1,disabled:2};
 const rows=data.users.filter(u=>(filter==='all'||u.status===filter)&&(!needle||(u.name+' '+u.email).toLocaleLowerCase('tr').includes(needle))).sort((a,b)=>order[a.status]-order[b.status]);
 return <>{notes}
  <section className="panel-card" aria-label="Kullanıcılar"><div className="panel-head"><h2>Kullanıcılar</h2><button className="btn primary" onClick={()=>{setError('');setCreating(true);}}><Plus size={15}/> Kullanıcı ekle</button></div>
   <div className="user-tools"><label className="user-search"><Search size={15}/><input aria-label="Kullanıcı ara" placeholder="Ad veya e-posta ara" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Duruma göre filtrele" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tüm durumlar</option><option value="pending">Onay bekleyen ({data.stats.pending})</option><option value="active">Etkin</option><option value="disabled">Devre dışı</option></select></div>
   {!rows.length&&<p className="form-note">Bu ölçütlere uyan kullanıcı yok.</p>}
   <ul className="user-list">{rows.map(u=><li key={u.id} aria-label={u.name}>
    <div className="user-main"><b>{u.name}{u.self&&' (siz)'}</b><span>{u.email}</span><small>{u.status==='pending'?'Kayıt: '+when(u.createdAt):`${u.exams} sınav · Son giriş: ${when(u.lastLoginAt)}`}</small></div>
    <div className="user-tags"><span className={'pill '+u.status}>{STATUS[u.status]}</span>{u.status!=='pending'&&<span className="pill">{ROLE[u.role]}</span>}</div>
    {!u.self&&<div className="row-actions">{u.status==='pending'?<><button className="btn primary compact" disabled={busy} onClick={()=>act({action:'approve',id:u.id},`${u.name} onaylandı.`)}>Onayla</button><button className="btn compact" disabled={busy} onClick={()=>setConfirm({title:'Kaydı reddet',text:`${u.name} (${u.email}) kaydı silinecek. Kişi isterse yeniden kayıt olabilir.`,button:'Reddet ve sil',body:{action:'reject',id:u.id},done:'Kayıt reddedildi.'})}>Reddet</button></>:<>
     {u.status==='active'&&<button className="btn compact" disabled={busy} onClick={()=>setConfirm(u.role==='admin'?{title:'Yöneticiliği kaldır',text:`${u.name} artık kullanıcıları ve uygulama ayarlarını yönetemeyecek.`,button:'Yöneticiliği kaldır',body:{action:'role',id:u.id,role:'teacher'},done:'Yöneticilik kaldırıldı.'}:{title:'Yönetici yap',text:`${u.name} tüm kullanıcıları ve uygulama ayarlarını yönetebilecek.`,button:'Yönetici yap',body:{action:'role',id:u.id,role:'admin'},done:'Yönetici yetkisi verildi.'})}>{u.role==='admin'?'Yöneticiliği kaldır':'Yönetici yap'}</button>}
     <button className="btn compact" disabled={busy} onClick={()=>setConfirm({title:'Şifreyi sıfırla',text:`${u.name} için geçici bir şifre üretilecek. Eski şifre geçersiz olur ve açık oturumları kapanır.`,button:'Şifreyi sıfırla',body:{action:'reset-password',id:u.id,who:u.email},done:'Şifre sıfırlandı.'})}>Şifreyi sıfırla</button>
     {u.status==='active'?<button className="btn compact danger" disabled={busy} onClick={()=>setConfirm({title:'Devre dışı bırak',text:`${u.name} giriş yapamayacak ve oturumları kapanacak. Sınavları ve öğrenci bağlantıları çalışmaya devam eder.`,button:'Devre dışı bırak',body:{action:'disable',id:u.id},done:'Hesap devre dışı bırakıldı.'})}>Devre dışı bırak</button>:<button className="btn compact" disabled={busy} onClick={()=>act({action:'enable',id:u.id},'Hesap etkinleştirildi.')}>Etkinleştir</button>}</>}</div>}
   </li>)}</ul></section>
  {confirm&&<Modal title={confirm.title} close={()=>setConfirm(null)}><p>{confirm.text}</p><div className="row-actions"><button className="btn primary" disabled={busy} onClick={()=>act(confirm.body,confirm.done,confirm.body.who)}>{confirm.button}</button><button className="btn" onClick={()=>setConfirm(null)}>Vazgeç</button></div></Modal>}
  {creating&&<Modal title="Kullanıcı ekle" close={()=>setCreating(false)}><form className="stack-form" onSubmit={create} aria-label="Kullanıcı ekle">{error&&<p className="form-note error" role="alert">{error}</p>}<label>Ad soyad<input required minLength={2} maxLength={80} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>E-posta<input type="email" required maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Rol<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="teacher">Öğretmen</option><option value="admin">Yönetici</option></select></label><p className="form-note">Geçici şifre otomatik üretilir ve yalnız bir kez gösterilir.</p><button className="btn primary" disabled={busy}>Hesabı oluştur</button></form></Modal>}
  {secret&&<Modal title="Geçici şifre" close={()=>setSecret(null)}><p>Bu şifreyi {secret.who} hesabının sahibine güvenli bir yoldan iletin. Pencere kapanınca yeniden gösterilmez. İlk girişten sonra değiştirilmesini isteyin.</p><div className="secret"><code>{secret.password}</code><button className="btn compact" onClick={copy}><Copy size={14}/> Kopyala</button></div>{copied&&<p role="status">{copied}</p>}<div className="row-actions"><button className="btn primary" onClick={()=>setSecret(null)}>Tamam</button></div></Modal>}
 </>;
}
