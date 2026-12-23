# PDF → Online Quiz

Öğretmenlerin PDF sınavlarını, soru ve şık görselleri korunarak paylaşılabilir web sınavlarına dönüştürdüğü Türkçe uygulama. Next.js 16 + React 19 + yerel SQLite; harici hizmet gerektirmez.

## Ne yapar

- PDF'i tarayıcıda yerel olarak sorulara ve şıklara dönüştürür (PDF.js + Tesseract OCR, taranmış sayfalar dahil).
- Öğretmen soruları, görselleri ve cevap anahtarını düzenler; isteğe bağlı AI kalite kontrolü kullanıcının kendi anahtarıyla çalışır.
- Öğrenci sınavı paylaşım bağlantısıyla çözer; puanlama sunucuda yapılır, öğrenciye cevap anahtarı gönderilmez.
- Panelden PDF'ler, sınavlar, katılımcılar ve raporlar yönetilir; sonuçlar, yanıtlar ve soru analizi CSV olarak (Excel'de açılır) indirilir, rapor yazdırılır ya da PDF olarak kaydedilir.

Sınırlar: 20 MB / 100 sayfa PDF, 300 soru, 1200 görsel. Taranmış belgelerde öğretmen kontrolü beklenir.

## Hızlı başlangıç

Node.js 24 LTS (>=22.13) ve pnpm 11.25.0 gerekir (pnpm yoksa: `corepack enable` ya da `npm install -g pnpm@11.25.0`); ilk kurulum internet ister.

```powershell
git clone https://github.com/sirrakadembasti/pdftoquiz.git
cd pdftoquiz
pnpm install
Copy-Item .env.example .env
```

`pnpm dev` ile başlatıp http://localhost:3000/account sayfasını açın. Veritabanı ilk çalıştırmada kendiliğinden oluşur.

### Demo hesabı

Uygulamayı ve paneli örnek sınavlar, PDF'ler ve sonuçlarla denemek için:

| | |
|---|---|
| **E-posta** | `demo@local.test` |
| **Şifre** | `demo12345678` |

Bilgiler `.env` içindeki `DEMO_EMAIL` ve `DEMO_PASSWORD` satırlarından gelir, giriş ekranının altında da görünür ("Demo hesabıyla gir"). Hesap sunucu açılırken oluşturulur. **Uygulamayı internete açarken `DEMO_PASSWORD` satırını boşaltın;** demo hesabı kapanır ve bu şifre geçersiz olur.

### Kendi hesabınız

Aynı sayfadaki **Kayıt ol** sekmesinden ad, e-posta ve en az 12 karakterlik bir şifreyle hesap açın; onay gerekmez, hemen girersiniz. Her hesap yalnız kendi PDF'lerini, sınavlarını ve sonuçlarını görür. Yeni kaydı kapatmak için `REGISTRATION_ENABLED=false` yapın. Şifrenizi unutursanız `pnpm user:reset` yenisini üretir.

## Komutlar

Hepsi `pnpm <komut>` ile çalışır.

| Komut | Ne yapar |
|---|---|
| `dev` | Geliştirme sunucusu (`127.0.0.1:3000`) |
| `build` / `start` | Üretim derlemesi / üretim sunucusu |
| `typecheck` / `test` | Tür denetimi / standart test paketi |
| `test:server` | Gerçek sunucu + SQLite testi (önce `build`) |
| `test:e2e` | Gerçek tarayıcı (Playwright/Chromium) testleri (önce `build` ve bir kez `pnpm exec playwright install chromium`) |
| `user:add` / `user:reset` | Öğretmen ekle / şifre sıfırla |
| `backup` | Veritabanı yedeği |

## Belgeler

| Belge | İçinde ne var |
|---|---|
| [docs/KURULUM-ISLETIM.md](docs/KURULUM-ISLETIM.md) | Ayrıntılı kurulum, üretim/sunucu, hesaplar ve güvenlik, veri ve yedek |
| [docs/GELISTIRICI-REHBERI.md](docs/GELISTIRICI-REHBERI.md) | Test düzeni, PDF/OCR ilkeleri, düzenleyici davranışları, referans PDF'ler, bilinen sınırlar |
| [AGENTS.md](AGENTS.md) | Yapay zekâ kod ajanları ve yeni geliştiriciler için: mimari, dizin haritası, veri modeli, API, test düzeni, değişmezler, tuzaklar |
| [docs/LLM-MANAGER.md](docs/LLM-MANAGER.md) | `/llm` paneli: nedir, nasıl kurulur ve kullanılır |
| [docs/lisanslar/DEPENDENCIES.md](docs/lisanslar/DEPENDENCIES.md) | Bağımlılık sürümleri ve lisansları (otomatik üretilir) |
