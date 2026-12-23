// Next.js sunucu başlarken bir kez çağrılır (https://nextjs.org/docs/app/guides/instrumentation).
export async function register(){
  if(process.env.NEXT_RUNTIME!=='nodejs')return;
  try{
    const {ensureInitialTeacher}=await import('./lib/initial-account');
    const result=await ensureInitialTeacher();
    if(result==='created')console.log('İlk öğretmen hesabı .env içindeki INITIAL_ADMIN_* değerleriyle oluşturuldu.');
    if(result==='invalid')console.warn('INITIAL_ADMIN_* değerleri geçersiz (e-posta biçimi veya şifre 12–256 karakter); ilk hesap oluşturulmadı.');
    const {ensureDemo}=await import('./lib/demo'),{seedDemo}=await import('./lib/demo-data');
    const demo=await ensureDemo(process.env,seedDemo);
    if(demo==='ready')console.log('Demo hesabı açık; giriş bilgileri giriş ekranında gösterilir. Herkese açık sunucuda DEMO_PASSWORD satırını boşaltın.');
    if(demo==='invalid')console.warn('DEMO_* değerleri geçersiz (e-posta biçimi veya şifre 12–256 karakter); demo hesabı kapalı.');
    if(demo==='conflict')console.warn('DEMO_EMAIL başka bir hesaba ait; demo hesabı açılmadı.');
  }catch(error){
    console.warn('Başlangıç hesapları kontrol edilemedi:',error instanceof Error?error.message:error);
  }
}
