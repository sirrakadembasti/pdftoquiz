# Yapay zekâ kod ajanları için proje rehberi (AGENTS.md)

Bu belge, pdftoquiz üzerinde geliştirme yapacak yapay zekâ kod ajanları (ve yeni geliştiriciler) için yazıldı: uygulamanın ne yaptığı, nerede ne olduğu, hangi kuralların bozulmaması gerektiği, nasıl test edildiği ve bilinen tuzaklar. Son güncelleme: 24 Aralık 2026, soru bankası çıktısı (çemberli cevap, boş E şıkkı) desteği (açık işler ve devam sırası: [docs/YOL-HARITASI.md → "Devam rehberi"](docs/YOL-HARITASI.md)). Her bilgi kodu okuyarak ya da komut çalıştırarak doğrulandı; doğrulanmayanlar açıkça "doğrulanmadı" diye işaretlidir.

Diğer belgeler: kısa başlangıç [README](README.md) · kurulum/sunucu/hesap/yedek [docs/KURULUM-ISLETIM.md](docs/KURULUM-ISLETIM.md) · test ve PDF/OCR ayrıntısı [docs/GELISTIRICI-REHBERI.md](docs/GELISTIRICI-REHBERI.md) · `/llm` paneli [docs/LLM-MANAGER.md](docs/LLM-MANAGER.md).

## 1. Uygulama ne yapar?

Öğretmen bir PDF sınavı yükler; uygulama **tarayıcıda** PDF.js ile metni/konumları okur (taranmış sayfalarda Tesseract OCR, `tur+eng`), soruları ve A–E şıklarını ayırır, soru/şık görsellerini kırpar. Öğretmen düzenler, cevap anahtarını işler, isteğe bağlı AI ile kalite kontrolü yapar ve sınavı yayınlar. Öğrenci paylaşım bağlantısıyla (`/?exam=<uuid>`) sınavı çözer; puanlama **sunucuda** yapılır.

İki rol: **öğretmen** (hesap ve oturum gerekir) ve **öğrenci** (hesapsız, yalnız bağlantı). Uygulama kişiseldir: hesaplar arasında rol, yönetici ve onay **yoktur** (kullanıcı kararı); kayıt olan hemen girer ve yalnız kendi PDF, sınav ve sonuçlarını görür. İsteğe bağlı, herkesçe bilinen bir demo hesabı vardır. Yerel SQLite'lıdır, harici hizmet gerektirmez.

## 2. Hızlı komutlar

| Komut (`pnpm …`) | Ne yapar |
|---|---|
| `dev` | `next dev --hostname 127.0.0.1 --port 3000` (Turbopack). Bir klasörde aynı anda **tek** dev sunucusu çalışır. |
| `build` | `scripts/build.mjs`: önce lisans envanterini üretir, `next build --webpack`, sonra standalone çıktıyı tamamlar. |
| `start` | `scripts/serve.mjs`: `.next/standalone/server.js`'i `127.0.0.1:3000`'de başlatır (önce `build`). |
| `typecheck` | `tsc --noEmit --incremental false`. ESLint **yoktur**; statik denetim yalnız `tsc`. |
| `test` | Politika + lisans denetimi + 41 regresyon dosyası (aşağıda §10). |
| `test:server` | Gerçek üretim sunucusu + SQLite (önce `build`). |
| `test:e2e` | Playwright ile gerçek Chromium'da uçtan uca testler (`e2e/`; önce `build` ve bir kez `pnpm exec playwright install chromium`). |
| `user:add` / `user:reset` | Öğretmen ekle (etkileşimli, rastgele şifre) / şifre sıfırla. |
| `backup` | SQLite anlık yedeği. |
| `reference` / `test:ocr` | Gerçek referans PDF'lerle dönüşüm simülasyonu / OCR ölçümü. |

Paket yöneticisi pnpm 11.25.0 (`package.json` → `packageManager`). Bu geliştirme bilgisayarına özgü kurulum sorunları için §12'ye bakın.

## 3. Mimari bir bakışta

```
Tarayıcı (ağır iş burada)                          Sunucu (ince)
┌─────────────────────────────────────┐        ┌──────────────────────────────┐
│ app/page.tsx  (tek sayfa, 8 görünüm)│  fetch │ Next.js API rotaları         │
│  PDF.js + Tesseract.js (WASM, local)│ ─────► │  /api/exams  /api/auth  /ai  │
│  lib/pdf-import, pdf-layout, hybrid │        │ lib/server, local-auth       │
│  IndexedDB (taslak), localStorage   │        │ SQLite (libSQL) tek dosya    │
└─────────────────────────────────────┘        │  data/quiz.db                │
         ▲ AI anahtarı yalnız sekme belleğinde └──────────────────────────────┘
```

- **Çerçeve:** Next.js 16.4 App Router, React 19, Tailwind 4, TypeScript 5.9. `output: 'standalone'`. `package.json` Next 16.4.6 ister; temiz `pnpm install --frozen-lockfile` sonrası kurulu sürüm de 16.4.6'dır. **Next 16 önceki sürümlerden farklı olabilir**; API'ye dokunmadan önce `node_modules/next/dist/docs/` altındaki ilgili rehberi okuyun.
- **Veritabanı:** ORM yok. `lib/db.ts`, `@libsql/client`'ı sarmalayan küçük bir `db` nesnesi (`db.user`, `db.session`, `db.loginLimit`, `db.storedObject`…) ve şema tek kaynak olarak dosyanın içinde; ilk sorguda `ensureDatabase()` tabloları oluşturur (ayrı migrasyon adımı gerekmez).
- **Depolama:** `lib/storage.ts` bir "kova" (bucket) taklidi yapar; her şey `StoredObject` tablosunda anahtar/değer olarak durur (§5).
- **Sunucu tarafı küçük tutuldu:** PDF işleme, OCR ve düzenleme istemcide; sunucu yalnızca kayıt, yetki, puanlama, görsel/PDF dağıtımı ve AI isteği aktarımı yapar.

## 4. Dizin haritası

| Yol | Rol |
|---|---|
| `app/page.tsx` (~35 KB) | Tek sayfa uygulama: `Home` bileşeni (ortak durum ve öğrenci/panel işleyicileri) ve görünümlerin JSX'i; düzenleyici görünümü `EditorView`'a taşındı. Görünümler: `home, processing, editor, intro, quiz, result, loading, unavailable`. Bileşenler aşağıdaki modüllere taşındı (Aşama 5, madde 23). |
| `app/editor-view.tsx` | `EditorView`: düzenleyici görünümünün JSX'i (`Home`'dan birebir taşındı, ~24 KB, hâlâ tek büyük JSX). Props: `ReturnType<typeof useEditor>` ve `Home`'un ortak durumu (exam, setExam, q, current, busy, notify, summary, edit, addQuestion, publish, openPreview…). |
| `app/use-editor.ts` | `useEditor` kancası: düzenleyiciye ait durum ve işleyiciler (PDF dönüşümü `importPDF`, AI `hybridRepair`/`rerunHybrid`/`testAI`, kırpma `beginCrop`/`cropTo`, `exportDiagnostics`/`exportJSON`) ve `blank()`. `Home` ile paylaşılan durum (exam, busy, view, notify…) `EditorContext` olarak parametre gelir. |
| `app/student-flow.tsx` | Öğrenci akışı görünümleri (`StudentIntro`, `StudentQuiz`, `StudentResult`) ve `SectionNavigation`; durum `Home`'da kalır, props ile gelir. Testlerdeki derleme listelerinde `app/page.tsx`'ten önce yer alır. |
| `app/exam-panel.tsx` | Öğretmen paneli: `ExamCard`, `AccessModal`, `DeleteModal`, `ResultsModal` (öğrenci araması, yanıt ayrıntısı, göndermeyenler, CSV'ler), `VersionsModal`, `PurgeModal`. |
| `app/pdf-panel.tsx`, `app/reports-panel.tsx`, `app/report/page.tsx` | "PDF'lerim" kitaplığı; "Raporlar" (tüm sınavlar/katılımcılar, dönem, CSV, yazdırma); tek sınavın yazdırılabilir raporu (`/report?exam=<uuid>`). |
| `app/editor-parts.tsx` | Düzenleyici bileşenleri: `PDFView`, `SourceBadge`, `HybridReview`, `OptionImagePreview`, `BulkAnswers`, `AIUsageCard`. Testler bunları doğrudan `app/editor-parts.js` üzerinden yükler. |
| `app/ai-settings.tsx` | "AI dönüşüm ayarları" penceresi (sağlayıcı/adres/model listeleri + elle giriş, model getirme, bağlantı testi, hatırla/sil). Durum `useEditor`'dadır. |
| `app/client-ui.tsx` | Arayüz modüllerinin ortak yardımcıları: `api` (zaman aşımlı `fetch` + Türkçe hata iletileri), `Modal` ve `loadScript` (PDF.js/Tesseract betiklerini bir kez yükler). |
| `app/account/page.tsx`, `auth-form.tsx` | Girişsizken giriş/kayıt sekmeleri ve demo hesabı kutusu (`AuthForm`; `?mode=register`). Girişliyken "Hesabım" (ad, şifre, oturumlar; demo hesabında ad/şifre kilitli). |
| `lib/demo.ts`, `lib/demo-data.ts` | Demo hesabının açılışta kurulması/kapatılması ve örnek içerik (`instrumentation.ts` çağırır). |
| `app/api/**` | `exams` (GET liste, POST kaydet), `exams/[id]` (GET sınav/sonuç/pdf/görsel/düzenle, POST sonuç gönder), `pdfs`, `pdfs/[id]`, `reports`, `auth/{login,logout,me,register,password,sessions}`, `ai`, `health`, `llm/[...slug]`. |
| `app/llm/[[...slug]]/route.js`, `app/actions/llm.js`, `llm.js`, `.llm-manager.json`, `instrumentation.ts` | LLM Manager bağlantısı ve açılışta ilk hesap oluşturma (§9). |
| `lib/quiz.ts` | **Çekirdek alan modeli**: `Question`, `Exam`, `Section` tipleri; `parsePages`, `validateExam`, `examIssues` (yayın kapısı), `grade`, `studentExam` (öğrenci görünümü), görsel koruma. |
| `lib/pdf-import.ts` | Dönüşüm orkestrasyonu (`convertPDF`) ve tuval/görsel yardımcıları (kırpma, kırmızı mürekkep, OCR boşluk kurtarma). |
| `lib/pdf-layout.ts` | Satır/sütun/okuma sırası, şık dizisi onarımı, numara boşluğu, sayfa sınıflandırma. Saf mantık, test edilmesi en kolay modül. |
| `lib/hybrid.ts`, `lib/ai.ts`, `lib/provider-fetch.ts`, `lib/ai-catalog.ts`, `lib/ai-settings.ts` | Kalite kapısı + AI önerileri; AI isteği, adres doğrulama (`aiBase`), model listesi ve kullanım sayacı; IP'ye sabitlenen bağlantı ve Gemini DNS yedeği; sağlayıcı kataloğu; hesapta şifreli AI ayarı. |
| `lib/answer-key.ts`, `lib/answer-key-ocr.ts` | Cevap anahtarı ayrıştırma/uygulama; görsel anahtarın OCR'ı. |
| `lib/db.ts`, `lib/storage.ts`, `lib/local-auth.ts`, `lib/session.ts`, `lib/server.ts`, `lib/assets.ts`, `lib/initial-account.ts` | Sunucu tarafı: veri, kova, parola/oturum, `currentUser()`, yetki (`owner()`, `sameOrigin()`), görsel kaydı, ilk hesap. |
| `lib/student-question.tsx`, `question-text-editor.tsx`, `manual-option-tools.tsx`, `editor-*.ts`, `manual-option*.ts`, `draft-storage.ts`, `conversion-diagnostics.ts`, `question-quality.ts` | Öğrenci soru bileşeni, düzenleyici araçları, IndexedDB taslağı, tanılama paketi, uyarı sınıfları. |
| `public/vendor/` | Çevrimdışı çalışan PDF.js (cmaps, fontlar, wasm) ve Tesseract (worker, LSTM çekirdekleri, `tur`/`eng` dil modelleri), ~25 MB. |
| `tests/` | 41 `*-regression.mjs` + `local-server.mjs`, `standalone-packaging.mjs`, `fixtures/` (sentetik PDF), `reference/` (3 gerçek sınav PDF'i). `fixtures/scanned-sections.pdf` taranmış, iki sütunlu, kapak tablolu, 2×2 şıklı ve dört sütun anahtarlı anonim sınavdır; `scripts/fixtures/scanned-sections.mjs` ile yeniden üretilir ve `scanned-sections-regression.mjs` onu gerçek OCR hattından geçirir (bulduğu açıklar: docs/YOL-HARITASI.md madde 25). |
| `scripts/` | build/serve/yedek/hesap, test koşucuları, `licenses.mjs`, OCR ve tanılama araçları (`scripts/ocr/`), `windows/*.cmd`. |
| `docs/` | Üç rehber (`KURULUM-ISLETIM`, `GELISTIRICI-REHBERI`, `LLM-MANAGER`), `lisanslar/` (otomatik üretilir — elle düzenlemeyin), `tail-comparison.json` (test girdisi). |

## 5. Veri modeli

**Tablolar** (`lib/db.ts`): `User(id,email,name,passwordHash,createdAt)` (PR #26 sonrası açılmış veritabanlarında kullanılmayan `role/status/lastLoginAt` sütunları kalmış olabilir; okunmaz), `AppSetting(key,value)` (`demoUserId`), `Session(tokenHash,userId,expiresAt)`, `LoginLimit(key,count,expiresAt)`, `StoredObject(key,data BLOB,contentType,customMetadata,updatedAt)`.

**`StoredObject` anahtar şeması** (asıl veri burada):

| Anahtar | İçerik |
|---|---|
| `exams/{id}/definition.json` | Tam `Exam` (cevaplar dahil, yalnız sunucuda). `owner` alanı = öğretmenin hash'i. Sunucunun yönettiği alanlar (`parseExamForm` istemciden gelenleri siler): `version` (1'den başlar, her PUT'ta artar), `updated`, `closed`, `opensAt`, `closesAt`, `deleted` (ISO; yumuşak silme). |
| `exams/{id}/source.pdf` | Kaynak PDF (yalnız öğretmene açık). |
| `exams/{id}/assets/{uuid}` | Soru/şık/yönerge görselleri. Güncel tanımda **ya da saklanan sürümlerde** geçen görseller silinmez (`pruneAssets`). |
| `exams/{id}/versions/{000001}.json` | Sürüm geçmişi: her PUT/geri alma öncesi önceki tam tanım (cevap anahtarıyla, yalnız sahibine açık); son 10 sürüm (`VERSION_LIMIT`). Kaynak PDF sürümlenmez. |
| `exams/{id}/attempts/{uuid}.json` | Öğrenci sonucu (tam kayıt: soru bazlı `details` ve anahtar dahil, yalnız sunucuda). `customMetadata.s` hafif özet (`attemptSummary`: ad, puan, D/Y/B, süre, `version`, bölüm puanları), `customMetadata.c` ad kilidinin anahtarı (sonuç silinince serbest bırakılır). Özeti olmayan eski kayıtlar tam kayıttan türetilir. En fazla 5000 sonuç listelenir (analiz için 3000). |
| `owned/{ownerHash}/{id}` | Öğretmenin sınav özeti (`examSummary`: başlık, sayı, `version`, durum alanları); "Sınavlarım" listesi. `GET /api/exams` silinmişleri gizler, `?deleted=1` yalnız silinmişleri verir; en fazla `OWNED_SCAN_LIMIT` (5000) özet taranır. |
| `exams/{id}/tokens/{hash}` | Deneme belirteci; `customMetadata`: `exp`, `st` ve ad verildiyse `n` (ad), `dl` (süre sonu). Gönderimde silinir; adlı ve gönderilmemiş belirteç "göndermedi" listesi için `ABANDONED_DAYS` (7) gün daha tutulur (süresi geçmiş belirteç yine de kullanılamaz). |
| `ai-settings/{ownerHash}` | Öğretmenin hatırlattığı AI ayarı; `secret` AES-256-GCM (AAD: hesap + adres), anahtar dosyası veritabanının yanındaki `ai-encryption.key`. |
| `pdfs/{ownerHash}/{uuid}` | Sınavdan bağımsız yüklenen PDF (`customMetadata`: ad, boyut, tarih); hesap başına en çok 100. |

`ownerHash` = `SHA-256(userId)` (`lib/server.ts` → `owner()`).

**`Exam` / `Question`** (`lib/quiz.ts`): temel alanlar `title, subject, duration, questions[], sections[]`; `Question` temel olarak `id, number, sectionId, text, textMarks, options[], correct (null = anahtar yok), page, image, optionImages[], reviewed, warnings[], provenance` ve görüntü korumasına, kırpma onayına ve gösterim tercihine ait yaklaşık 50 alan daha. `correct === null` olan soru puanlanmaz (`grade` yalnız anahtarı olan sorulardan puan hesaplar).

**Tarayıcı tarafı depolar:** IndexedDB `pdfquiz/draft` (düzenleme taslağı, `lib/draft-storage.ts`), localStorage `pdfquiz-theme` ve `attempt-<id>` (öğrencinin devam eden yanıtı). AI anahtarı hiçbirinde saklanmaz (isteğe bağlı kayıt yalnız sunucuda, şifreli).

**Sınır değerleri (kodda doğrulandı):** PDF 20 MB / 100 sayfa, 300 soru, 1200 görsel, sınav JSON'u 24 MiB, form gövdesi 48 MB, sonuç gövdesi 50 KB, AI isteği 6 MiB, AI sayfa görseli 5 MB.

## 6. API yüzeyi

| Rota | Yetki | Not |
|---|---|---|
| `GET /api/exams` | öğretmen | Kendi sınav özetleri, **sayfalı** (`listOwnedExams`): `?page=` (varsayılan 1, aşırı değer son sayfaya kenetlenir), `?pageSize=` (varsayılan 24, en çok 100), `?q=` ad/ders araması (büyük/küçük harf ve Türkçe harf duyarsız), `?deleted=1`. Yeniden eskiye sıralı. Yanıt: `{exams, total, page, pages, pageSize, truncated}`; her sınavda `attempts` (sonuç sayısı). |
| `POST /api/exams` | öğretmen + `sameOrigin` | Yeni sınav (yeni UUID/bağlantı, `version: 1`). `parseExamForm` boyut sınırlarını, `validateExam` yayın kapısını ve `%PDF-` sihirli baytını uygular; görseller `saveAssets` ile kalıcılaşır. |
| `PUT /api/exams/{id}` | yalnız sahibi + `sameOrigin` | **Aynı bağlantıyı günceller**: kimlik, `created`, sonuçlar, kapatma/zamanlama korunur; `version` artar. İstemci yüklediği `exam.version`'ı gönderir; arada başka yerden güncelleme olduysa `409`. PDF gönderilmezse kaynak PDF korunur. Aynı sınavın görselleri kopyalanmadan yeniden kullanılır, yeni tanımda ve saklanan sürümlerde geçmeyenler silinir (`pruneAssets`). Önceki tanım `versions/` altına saklanır. Silinmiş sınav `404`. |
| `GET /api/exams/{id}?action=versions` | yalnız sahibi | Saklanan sürümler (numara, tarih, başlık, soru sayısı; cevap anahtarı yok), `current`, `limit`. |
| `POST /api/exams/{id}?action=restore-version` | yalnız sahibi + `sameOrigin` | `{version, baseVersion?}`: seçilen sürümü YENİ sürüm olarak yazar (kimlik, `created`, kapatma/zamanlama, kaynak PDF korunur; geri almadan önceki hâl de saklanır). Geçersiz sürüm `400`, olmayan `404`, eski `baseVersion` `409`, silinmiş sınav `404`. |
| `DELETE /api/exams/{id}` | yalnız sahibi + `sameOrigin` | **Yumuşak silme**: `deleted` yazılır; liste ve öğrenci bağlantısı (görünüm/start/gönderim) `404` verir, veri ve sonuçlar saklanır, öğretmen sonuç/düzenleme erişimi sürer. |
| `DELETE /api/exams/{id}?action=purge` | yalnız sahibi + `sameOrigin` | **Kalıcı silme (geri alınamaz)**: yalnız önceden silinmiş (yumuşak) sınavda ve gövdede `{title}` sınav başlığıyla aynen eşleşirse; `exams/{id}/` altındaki her şey (tanım, PDF, görseller, sürümler, sonuçlar, belirteçler, kilitler) ve `owned/` liste kaydı silinir (`purgeExam`; tanım en son, yarıda kalırsa yeniden denenebilir). Aksi halde `400`. |
| `PATCH /api/exams/{id}` | yalnız sahibi + `sameOrigin` | `{closed?, opensAt?, closesAt?, restore?}` (başka alan `400`). Silinmiş sınav yalnız `restore:true` kabul eder. Bitiş > başlangıç olmalı; `null` ayarı kaldırır. |
| `GET /api/exams/{id}` | herkes | Öğrenci görünümü (`studentExam`): cevap anahtarı, kaynak görsel, öğretmen alanları **yok**. `assertOpen`: silinmiş `404`; kapalı, henüz açılmamış (`opensAt`) veya süresi dolmuş (`closesAt`) sınav açıklamalı `403`. |
| `?action=results\|pdf\|edit` | yalnız sahibi | Sonuçlar, kaynak PDF, tam düzenleme verisi. `results`: `page`, `pageSize` (≤200, varsayılan 50), `sort` (submitted/name/score/seconds), `dir`, `q` (ad araması; istatistiği daraltmaz); yanıtta özet satırları, `open` (adını yazıp başlayan ama göndermeyenler: `active`/`expired`), `total/pages`, tüm sonuçlardan `stats` (ortalama, medyan, en düşük/yüksek, bölüm ortalamaları) ve `versions`; soru bazlı ayrıntı/anahtar **yoktur**. `results&format=csv`: tüm sonuçlar (`&kind=answers`: öğrenci × soru yanıt tablosu; `analysis&format=csv`: soru analizi), UTF-8 BOM, `;` ayırıcı, ondalık virgül (Excel TR), formül enjeksiyonuna karşı `=`, `+`, `-`, `@` başlangıçlı hücrelere `'` eklenir (`csvCell`). |
| `?action=analysis` | yalnız sahibi | Soru analizi (`questionAnalysis`): şık dağılımı, doğru oranı, ayırt edicilik (üst/alt %27, en az 6 sonuç), uyarılar (çok zor/kolay, düşük/negatif ayırt edicilik, anahtar şüpheli). Her sonucun kendi sürümündeki durumu sayılır. |
| `DELETE /api/exams/{id}?action=result&id=` | yalnız sahibi + `sameOrigin` | Tek sonucu siler (geri alınamaz) ve ad kilidini serbest bırakır; öğrenci aynı adla yeniden gönderebilir. |
| `?action=asset&key=` | görsel öğrenciye açıksa herkes, değilse sahibi | Erişim, `studentExam` çıktısındaki izinli URL listesine bakılarak kararlaştırılır. |
| `POST /api/exams/{id}?action=start` | herkes + `sameOrigin` | Tek kullanımlık **deneme belirteci** verir (hash'i `exams/{id}/tokens/` altında, süre = sınav süresi + 15 dk). IP + sınav başına hız sınırı (`ATTEMPT_LIMIT_PER_10MIN`, varsayılan 60/10 dk; sayaç süreç belleğindedir). |
| `POST /api/exams/{id}` | herkes + `sameOrigin` + belirteç | Öğrenci sonucu. Belirteç zorunlu ve atomik harcanır (`consumeAttempt`); aynı ad (+ IP; büyük/küçük harf ve boşluk fark etmez) ile ikinci gönderim `409` ile reddedilir (`claimSubmission`, `exams/{id}/submitted/`); belirteçten sınav süresi + 2 dk geçmişse `400`; sonuç kaydına `started` ve `seconds` yazılır. `answers` soru kimliklerine göre süzülür; ad `<`/`>` içeremez. Yanıtta `correct` hiçbir zaman yok; soru bazlı `details` (durum) **yalnız sınavda `showDetails: true` ise** gelir (varsayılan kapalı: yalnız toplam ve bölüm sayıları). |
| `POST /api/auth/login`, `logout`, `GET me` | — | scrypt, 7 gün oturum, kilit e-posta+IP çifti başına 15 dk'da 8 hatalı giriş (e-posta başına tüm IP'lerden 60), hatalı denemede artan gecikme, `sameOrigin`. |
| `PATCH /api/auth/me` | oturum + `sameOrigin` | `{name}`: yalnız görünen ad değişir. |
| `GET/POST /api/auth/register` | herkes (POST: `sameOrigin` + IP başına 10/10 dk) | `GET` → `{open, demo}`; `demo` yalnız `.env`'de tanımlı ve hesabı uygulama açtıysa `{email,password}` (bilerek herkese açık). `POST {name,email,password}`: onaysız, hemen etkin hesap. Aynı e-posta `409`, `REGISTRATION_ENABLED=false` ise `403`. |
| `GET/POST /api/pdfs`, `GET/DELETE /api/pdfs/{id}` | öğretmen (değiştirenlerde `sameOrigin`) | Kitaplık + sınavların kaynak PDF'leri (`kind: library\|exam`); yükleme 20 MB, `%PDF-` denetimi; `?download=1` dosya adıyla indirir. Başkasının dosyası `404`. |
| `GET /api/reports` | öğretmen | Tüm (silinmemiş) sınavların `totals`, `distribution`, `exams`, `participants` özeti; `?days=N`; `?format=csv&kind=results\|exams\|participants`. Katılımcı ada göre birleştirilir (`personKey`). En çok 20000 sonuç. |
| `GET /api/exams/{id}?action=result&id=` | yalnız sahibi | Tek katılımcının soru soru yanıtı ve doğru cevap (`attemptDetail`; sonucun verildiği sürümün tanımıyla). |
| `POST /api/exams/{id}?action=duplicate` | yalnız sahibi + `sameOrigin` | Bağımsız kopya (görseller ve PDF dahil, sonuçsuz, **kapalı**). |
| `DELETE /api/exams/{id}?action=pdf` | yalnız sahibi + `sameOrigin` | Yalnız kaynak PDF'yi siler; sınav ve sonuçlar kalır. |
| `POST /api/auth/password` | oturum + `sameOrigin` | `{current, next}`: mevcut şifre doğrulanır (kullanıcı başına 5 hatalı deneme/15 dk → 429, artan gecikme), yeni şifre 12–256 karakter ve eskisinden farklı olmalı; başarıda **geçerli oturum dışındaki tüm oturumlar kapanır**. |
| `POST /api/auth/sessions` | oturum + `sameOrigin` | `{scope:'others'}` geçerli oturumu korur, `{scope:'all'}` hepsini kapatır ve çerezi siler. `GET /api/auth/me` etkin oturum sayısını (`sessions`) da verir. Oturum listesi/cihaz adı yoktur (şema yalnız token özeti, kullanıcı ve bitiş tutar). |
| `POST /api/ai` | öğretmen + `sameOrigin` | Kullanıcının anahtarıyla seçtiği sağlayıcıya istek aktarır (§8); `saved:true` ise kayıtlı anahtarı sunucu ekler. |
| `POST /api/ai/models` | öğretmen + `sameOrigin` | `{base, key}` ya da `{base, saved:true}` → `{models}`; hesap başına 30/10 dk. |
| `GET/PUT/DELETE /api/ai/settings` | öğretmen (değiştirenlerde `sameOrigin`) | Katalog + kayıtlı ayar (anahtar yerine yalnız `hasKey`); demo hesabında `PUT` 403. |
| `GET /api/health` | herkes | `SELECT 1` + `user.count()`. |
| `/llm`, `/api/llm/*` | Basic auth (`LLM_ADMIN_*`) | LLM Manager paketine devredilir (§9). |

Hata yanıtları `error(e)` (`lib/server.ts`) ile üretilir: `'AUTH'` → 401 ("giriş yapın"); `NotFound` → 404 (olmayan/geçersiz sınav, PDF, görsel); `Forbidden` → 403 (başka öğretmenin sonuç/PDF/düzenleme/kaynak görseli); `HttpError(status)` → kendi durumu (409, 429…); bilerek fırlatılan düz `Error` (Türkçe doğrulama iletisi) ve bozuk JSON (`SyntaxError`) → 400; **beklenmeyen hata türleri** (`TypeError`, veritabanı hataları vb.) → ayrıntısız genel ileti + 500, ayrıntı yalnız sunucu günlüğüne (`console.error`) yazılır. Yani istemciye gidecek bir doğrulama iletisi için düz `Error`, durum kodu gereken yer için `HttpError` alt sınıfı kullanın; `new TypeError(...)` gibi türleri doğrulama için fırlatmayın. Başka kaynaktan gelen (ya da `Origin`/`Sec-Fetch-Site` olmayan) değiştiren istek `sameOrigin` ile `Forbidden` → 403 alır; auth rotaları (`login`, `logout`, `password`, `sessions`) `Forbidden`'ı kendi catch'lerinde ayrıca 403'e çevirir (yoksa 400/500 olurdu). `/llm` ve `/api/llm`, `LLM_ADMIN_PASSWORD` yokken 503 döner (`llm.js`).

## 7. PDF dönüşüm hattı (istemci)

`convertPDF(doc, opts)` (`lib/pdf-import.ts`): sayfa sayfa okur → dijital metinse PDF.js öğeleri, taranmışsa Tesseract (OEM 1/LSTM, PSM 11, 144 DPI, `tur+eng`) → `pdf-layout.ts` ile satır/sütun/okuma sırası → `parsePages` (`quiz.ts`) ile soru ve şık ayrıştırma → kapak/yönerge/cevap anahtarı sayfalarını sınıflandırıp dışarıda bırakma (`excludedBlocks`) → soru ve şık görsellerini kırpma → uyarılar (`warnings`, `provenance`).

Önemli ilkeler (bozmayın):
- **Belgeye özgü sabitleme yok:** soru numarası, dosya adı veya cümleye bağlı kural eklenmez; genel geometri sinyali + belirsizlik kapısı + sentetik regresyon birlikte eklenir.
- **Otomatik metin düzeltmesi yok.** Eksik şık, PDF cevap anahtarı ve AI önerileri **öğretmen onayı olmadan uygulanmaz**; manuel alanlar AI'ya karşı kilitlidir.
- Kırmızı mürekkep/kalem izi tespiti ve işaretsiz "güvenli kopya" üretimi (`eraseRedPixels`, `studentImage`, `imageProtection`) öğrenciye cevap sızmasını önler.
- AI **yalnız** kalite kapısı bulunan alanlara, kullanıcı çağrı tahminini onayladıktan sonra gider (`hybrid.ts`); yerel sonuç hata durumunda korunur. Modlar: "Otomatik / Yerel-önce / AI-önce".
- **Kenar bandındaki soru satırları** (`isBodyLine`, `pdf-layout.ts`): aynı kalıp satır birden çok sayfada kenar bandına düşse de soruya bağlıysa (üstte aynı sütunda numara/şık, altta normal aralıkla bitişik satır) üst/alt bilgi sayılmaz; böyle bir satır yine de silinirse soru uyarı alır.
- **Kaymış numara** (`joinOffsetNumbers`): numara gövdenin ilk satırından biraz aşağı basılmışsa kutuları örtüşen ikisi tek satırdır; aksi halde ilk satır önceki soruya kayar. `attachScripts` alt/üst simgeyi Unicode olarak yerine bağlar; `underlinedWords` öğenin yalnız çizili kelimelerini işaretler.
- **Belge geneli kapılar** (yalnız tamamı dijital PDF, `convertPDF` başında): `dropQuestionLabels` soruların en az %60'ının üstünde yinelenen künyeyi ("[ --1-- ]"), `dropUnusedOption` en az %90'ı boş basılmış E şıkkını düşürür (yanında resim varsa boş sayılmaz). İkisi de sınav uyarısı yazar; tek tük boş şık eskisi gibi uyarılı kalır.
- **Çemberli cevap** (`answerMarks`, `renderWithoutMarks`, `pdf-import.ts`): şık harfini saran eğrisel, dolgusuz vektör yol cevap işaretidir (harflerin %40'ından fazlası çemberliyse biçimdir). Yalnız öneri olur (`answerSuggestion.source: 'pdf-outline-mark'`, `pdfAnswerKey.source: 'pdf-option-marks'`), öğretmen onaylamadan uygulanmaz. Öğrenci görseli üreten **her yeni çizim** `renderWithoutMarks` kullanmalıdır; yoksa cevap sızar. Taranmış sayfadaki siyah çember algılanmaz.
- **Dijital PDF'te resim:** gövdedeki resim soruyu görsel gösterime alır (`questionDisplay: 'image'`), şıktaki resim `FIGURE_OPTIONS` uyarısı verir; vektörle çizilmiş şekiller algılanmaz. Hiçbir soruya yerleşmeyen satırlar `unplacedLines` ile sınav uyarısı olur.
- **Ortak bilgi** (`takeSharedPassages`, `applySharedPassages`): "47-50. soruları … göre" başlığı soru sayılmaz; altındaki metin/tablo aralıktaki her soruya eklenir ve uyarı taşır. Yönerge ilk sorunun içine yazılmışsa ("24. 24 - 28 arasındaki soruları…") tablonun son satırında ayrılır; tablo yoksa bölünmez, diğer sorular uyarı alır.
- **Özet = önizleme kapısı:** metin olarak gösterilen şıkkın boş olması, görseli olsa da eksiktir (`warningClasses`, `solutionSummary`, `examIssues` aynı kural).
- **Numara boşluğu kapısı** (`gapBoundaryWarnings`, `pdf-layout.ts`): bölüm içinde numara dizisinde boşluk varsa (1 → 6) boşluktan önceki soru, onaylanana kadar `BOUNDARY` sayılan "başka soru içeriği içerebilir" uyarısı alır; böylece sessiz yanlış eşleşme "sorunsuz" görünmez. Beklenen sayı kapak metninden (`Soru Sayısı: N`, `Toplam soru sayısı N`, ilk 3 sayfa) da okunur; tablo başlığındaki ilk hücre toplam sanılmaz.
- **Noktasız numara birleştirme** (`mergeDetachedNumbers`, `pdf-layout.ts`): OCR bazen kalın numaranın noktasını okumaz ve numarayı metinden ayrı bir satır verir ("10" + "Visual Basic'te …"). Yalnız taranmış (`ocrGeometry` var) soru sayfalarında; sütunda komşu numaralı sorular arasına sıra olarak oturan, aynı hizada ≥4 karakterlik, kod görünümsüz bir metin satırının solundaki çıplak 1–3 haneli satır, bir sonraki işarete kadar ≥2 şık satırı varsa "N." işaretçisi sayılır. Birleşen soru "numara sıradan çıkarıldı" (`NUMBER_INFERENCE`) uyarısı alır.
- **Harfsiz şık çıkarımı** (`inferUnlabeledChoices`, `repairOptionSequence` içinde): OCR şık harflerini hiç okumayıp satırları yalnız ")" ile başlatırsa, tek sütunda hizalı 3–`maxChoices` satır (harfli olanlar konumlarıyla uyuşmalı, satır arası ≤ .12) harfini konumdan alır; mevcut "Sıra çıkarımı" uyarısı onaya bağlı kalır. En az 2 harfli satır varsa eski onarım yolu çalışır.
- **Numarasız grup çıkarımı** (`assignGroupNumbers`, `pdf-layout.ts`): OCR art arda birden çok numarayı hiç okumazsa (örn. 2–5 ve 7–9) sütun "şık koşusu (≥3 şık satırı) + >1,9 satır boşluğu" ile gruplara bölünür; **en az 2** numarasız grup, komşu numaralar arasındaki boşlukla TAM eşleşirse (ve her grupta ≥3 şık satırı varsa) numaralar sırayla çıkarılır, soru "komşu numaralar ve şık koşusu geometrisinden çıkarıldı (numara sıradan çıkarıldı)" uyarısı taşır. **Tek numaralık boşluk bilinçli olarak dışarıda**: mevcut politikada yalnız öğretmen önerisi olarak yer tutucuya bağlanır (`inferOCRQuestionBoundary`, `tests/phase3d2-regression.mjs`).
- **Kapak tablosundan bölümler** (`tableSections`, `assignSectionRanges`, `pdf-layout.ts`): okul dersi olmayan derslerde kapaktaki "DERS ADI / SAYFA" tablosu ve "Her ders için N soru" cümlesi bölüm üretir (SAYFA sütununa göre sıralı; sayfa eksik/tekrarlı veya "Soru Sayısı" ile çelişirse bölüm yok). Sayfalarda bölüm başlığı yoksa ve numaralar belge boyunca sürekliyse sorular numara aralığından bölümlenir; `Section.firstNumber` bölümün ilk numarasıdır (varsayılan 1). Numara kapıları, özet, cevap anahtarı satırları ve AI kapsamı bu aralığı kullanır (`sectionRange`). Atama dönüşümün sonunda (sıralamadan önce) yapılır; sayfa analizi bölümsüz çalışır. Başlıklı/yeniden başlayan numaralı sınavlar eskisi gibi çalışır.
- **Taranmış cevap anahtarı sayfası** (`keyNumberColumns`, `pdf-layout.ts`; `recoverAnswerKeyColumns`, `pdf-import.ts`; `columnKeyInfo`, `quiz.ts`): tam sayfa OCR tek harfleri düşürür; "cevap anahtarı" sınıflı, OCR okumalı sayfada tam sayfadan <6 cevap çıkarsa numara sütunlarının bantları harf beyaz listesiyle (PSM 6) ayrıca okunur, yalnız "N. X" satırları kabul edilir, çelişen numara çıkarılır, harf düzeltmesi yapılmaz. Sonuç yine `pdfAnswerKey` olarak öğretmen onayına bırakılır (otomatik uygulanmaz); `readOCRPage` varsayılan beyaz listeyi boşaltır.
- **Izgara şıklar** (`splitOptions`, `inferGridChoices`, `pdf-layout.ts`): satır içi şıklarda harfi okunamayan ayırıcılar ("A) x ) y") ayrı şık sayılır; harfli/harfsiz (")") şık parçaları tam `maxChoices` adet ve düzenli bir ızgara (2×2, 1×4; satır-büyük-sütun) oluşturur, harfli olanlar konumlarıyla uyuşursa eksik harfler konumdan çıkarılır ("Sıra çıkarımı" uyarısı, onaya bağlı). Tek sütun yerleşim eski yoldadır (`inferUnlabeledChoices`, `repairOptionSequence`).
- Dönüşüm süreleri (referans PDF'ler, yerel hat): dijital 9–16 sayfa 14–31 sn, taranmış 12 sayfa ~94 sn.

## 8. AI (kalite kontrolü) — LLM Manager'dan bağımsız

`/api/ai` → `requestAI` (`lib/ai.ts`): adres serbesttir ama `aiBase` yalnız genel bir HTTPS alan adını kabul eder (IP, yerel ad, kimlik bilgisi, sorgu reddedilir); `providerFetch` alan adını çözer, özel ağa çözülüyorsa reddeder ve bağlantıyı denetlenen IP'ye sabitler; yönlendirme izlenmez. `AI_ALLOW_LOCAL=true` yalnız `http://localhost`/`127.0.0.1`/`[::1]` adreslerini açar. Anahtar tarayıcıdan gelir (`payload.key`) ya da öğretmen "hatırla" dediyse sunucuda şifreli kayıttan eklenir; kayıtlı anahtar yalnız kaydedildiği adrese gider. Anthropic adresine `response_format`/`temperature` gönderilmez. `providerFetch`, yalnız Gemini adresi `ENOTFOUND` verirse `dns.resolve4` ile yeniden dener. İstek zaman aşımı 65 sn.

## 9. LLM Manager (`/llm`) ve ilk hesap

- Paket `@sirrakadembasti/llm-manager` (GitHub, lock'ta sabit commit). `/llm` paneli ve `/api/llm` Basic auth ile korunur; parola `.env` → `LLM_ADMIN_PASSWORD` (yoksa `AUTH_NOT_CONFIGURED`). Profiller ve şifreli anahtarlar `LLM_DATA_DIR` (varsayılan `data/`) içinde; `LLM_USAGE_LOG=true` ile aylık sayaç. **Uygulamanın hiçbir işlevi bu paneli kullanmaz**; `app/actions/llm.js` içindeki Server Action öğretmen yetkisi bağlanana kadar bilerek kapalı. Ayrıntı: [docs/LLM-MANAGER.md](docs/LLM-MANAGER.md).
- **İlk öğretmen hesabı:** `instrumentation.ts` (Node çalışma zamanı) her sunucu açılışında `lib/initial-account.ts → ensureInitialTeacher()` çağırır: hesap yoksa ve `INITIAL_ADMIN_PASSWORD` (12–256 karakter) doluysa `INITIAL_ADMIN_EMAIL` (varsayılan `admin@local.test`) ile hesap oluşturulur; geçersiz değerde yalnız uyarı yazılır, sunucu açılır. Hesap bir kez oluşunca `.env` değerleri yok sayılır; giriş her zaman veritabanına bakar.

## 10. Test düzeni (bir şey değiştirmeden önce okuyun)

- **Standart paket** `pnpm test` → `scripts/run-tests.mjs`: (1) `check-test-policy.mjs` (`skip` yasak; `lib/db.ts`'i yükleyen test kendi `process.env.DATABASE_URL`'ini ayarlamalı), (2) `licenses.mjs --check`, (3) sabit **liste**deki dosyalar sırayla (`--test`, `tail` hariç). Toplam **373 test**; 41 dosya, yaklaşık yarısı saf mantık, kalanı React/SSR ve API akışı.
- **Yeni test dosyasını `scripts/run-tests.mjs` içindeki `suites` listesine eklemek zorunludur;** dosya adı `tests/<ad>-regression.mjs` olmalı. Listede olmayan dosya sessizce çalışmaz.
- **Kaynak, TypeScript'ten anlık derlenir:** testler `typescript.transpileModule` ile `lib/*.ts` ve `app/**/*.tsx`'i `.test-tmp/qa/modules/` altına CommonJS yazar; bağımlılıklar test dosyası içinde mock'lanır: derleme çıktısındaki `lib/session.js` yerine `global.__qaUser` döndüren bir stub, `lib/storage.js` yerine bellek kovası yazılır (bu dosyalar `.test-tmp/` altında üretilir, kaynakta yoktur). Modül eklerseniz test dosyalarındaki derleme listesine (`for (const name of [...])`) eklemeniz gerekebilir.
- **Gerçek DB yok:** `test` tüm testlere `.test-tmp/run-tests/quiz.db` verir; sunucu testi (`test:server`) sistem geçici klasöründe DB kurar. Gerçek `data/quiz.db`'ye dokunan test yazmayın.
- **Belgeye özgü kabul katmanı** (`test:acceptance`, `RUN_REAL_ACCEPTANCE=1`) standart sayıma girmez; dört `*_REFERENCE_*` yolu ister ve eski bir belgenin içeriğine bağlıdır. `tests/reference/` PDF'leri standart pakete dahil değildir; `pnpm reference` bunları gerçek hattan geçirir (son sonuç: üçü de 50/50 soru).
- **Tarayıcı testleri** (`pnpm test:e2e`, `playwright.config.ts`, `e2e/*.spec.ts`): Playwright 1.65 + Chromium. `scripts/e2e-server.mjs` standalone sunucuyu 3292 portunda, her koşuda silinip yeniden oluşturulan `.test-tmp/e2e/server/quiz.db` ve test öğretmeniyle (`INITIAL_ADMIN_*`) açar. Testler tek işçide sırayla çalışır ve aynı veritabanını paylaşır: hesap testi şifreyi değiştirip `finally` içinde geri alır. Giriş formu React bağlanmadan doldurulursa boş gönderilir, `login()` bu yüzden `networkidle` bekler. Konsol hataları ve CSP ihlalleri testi düşürür. Sayfa kendi yönlendirmesini yaparken (`location.assign`) `page.goto` çağırmayın; gezinme `ERR_ABORTED` ile kesilir.
- **CI:** `.github/workflows/ci.yml`, `main`'e push ve her PR'da `windows-latest` üzerinde `pnpm install --frozen-lockfile`, `typecheck`, `test`, `build`, `test:server`, Chromium kurulumu ve `test:e2e` çalıştırır; tarayıcı testi kalırsa izler `playwright-results` artefaktı olarak yüklenir.
- **Mobil, canlı AI, çift tıklamalı `.cmd`, harici sunucu dağıtımı doğrulanmadı**; React/SSR testleri tarayıcı doğrulaması yerine geçmez.

## 11. Kod stili ve değişiklik kuralları

- **Yoğun, çok uzun satırlı kod:** özellikle `app/page.tsx` ve `lib/*.ts` içinde tek satırda yüzlerce karakterlik fonksiyonlar vardır. Biçimlendirici/otomatik yeniden yazım **çalıştırmayın**; küçük, hedefli düzenleme yapın (benzersiz bir dize ile) ve ardından `tsc` + ilgili test dosyasını çalıştırın.
- **Dil:** arayüz metni, hata mesajları, commit ve belgeler **Türkçe**; test adları Türkçe. Yeni kullanıcı mesajı ekliyorsanız aynı üslubu koruyun.
- `any` yaygındır; ESLint yoktur. Tür hatası kapısı `pnpm typecheck`'tir. Kullanılmayan tanım bırakmayın (`tsc --noUnusedLocals --noUnusedParameters` şu an temiz).
- Bağımlılık eklemeden önce gerekçe arayın; ekleyecekseniz `pnpm-lock.yaml` ve `docs/lisanslar` güncellenmeli (`pnpm build` ya da `node scripts/licenses.mjs` yazar, `test` denetler).
- `docs/lisanslar/**` ve `pnpm-lock.yaml` **elle düzenlenmez**.
- Commit biçimi: `feat:`/`fix:`/`docs:`/`chore:` önekleri (Conventional Commits), Türkçe veya İngilizce kısa açıklama.

## 12. Ortam tuzakları

- **Geliştirme bilgisayarı (21 Kasım 2026 doğrulaması, Windows 11):** Node 22.23.2 ve pnpm 11.25.0 PATH'te; ağ serbest. `pnpm install --frozen-lockfile`, `pnpm test` (lisans denetimi dahil), `build`, `test:server` ve `test:e2e` çalışır. Komutlar Bash (Git Bash) ya da PowerShell'den koşulabilir. Makinede başka projelerin geliştirme sunucuları da çalışıyor olabilir (ör. 3000, 3300, 5000, 5173 portları); bu projenin test portları `test:server` için 3291, `test:e2e` için 3292'dir. Elle başlatılmış bir `scripts/e2e-server.mjs` açık kalırsa `.test-tmp/e2e/server/quiz.db` kilitli kalır ve sonraki `test:e2e` `EBUSY` ile açılamaz; o süreci kapatın. **Eski bilgisayar notu (16–20 Kasım):** kısıtlı ağlı başka bir makinede `pnpm` PATH'te yoktu (`D:\dnm\use-node.ps1`), `dns.lookup` bozuktu ve `node_modules` kilitten gerideydi; o makinede `pnpm test` lisans denetiminde durur, testler `node --test tests/*-regression.mjs` ile koşulurdu.
- **`.env` yükleme önceliği:** süreçte tanımlı ortam değişkeni `.env` değerini ezer (boş dize bile). Test/deney yaparken `INITIAL_ADMIN_*` gibi değerleri açıkça verin.
- **Derleme:** `next build --webpack`; `next.config.ts` üretim derlemesinde webpack önbelleğini kapatır (Windows/pnpm symlink sorunu). Windows'ta standalone çıktısının bağımlılık bağlantılarını `scripts/standalone-links.mjs` tamamlar; yalnız `next build` çağırmayın, `pnpm build` kullanın. `@libsql/*` ve llm-manager `serverExternalPackages` içindedir.
- Bu `AGENTS.md` elle yazılmıştır. `next.config.ts` içinde `agentRules: false` olduğundan `next dev` bu dosyaya Next.js'in kendi kural bloğunu eklemez; dosyada o bloğun işaretleri (`<!-- BEGIN:nextjs-agent-rules -->`) bulunmaz, bu yüzden silinmez.
- `next-env.d.ts` çalışan `next dev` tarafından yeniden yazılır (`.next/dev/...` yolları); commit'e almayın (`git checkout -- next-env.d.ts`).
- `node_modules` kilit dosyasından geride kalırsa `build`/`licenses` `docs/lisanslar/DEPENDENCIES.md` içine yanlış sürüm yazabilir; önce `pnpm install --frozen-lockfile` çalıştırın, beklenmeyen lisans değişikliğini commit etmeyin.
- `pnpm add` `package.json` içindeki bağımlılık listelerini alfabetik olarak yeniden sıralar; ilgisiz satır değişikliği bırakmamak için yeni satırı elle ekleyip `pnpm install` ile kilidi güncelleyin. Bağımlılıklar tam sürüme sabitlenir (`^` yok; istisna mevcut `zod`).
- Git dışı yerel veri: `.env`, `data/` (gerçek `quiz.db`, LLM profilleri/anahtarı), `backups/`, `.next/`, `.test-tmp/`. Bunları commit etmeyin, içeriklerini günlüğe/çıktıya yazmayın.

## 13. Değişmezler (güvenlik ve veri bütünlüğü)

1. Öğrenciye giden hiçbir yanıt `correct`, cevap anahtarı, kaynak PDF veya işaretsiz olmayan kaynak görseli taşımamalıdır (`studentExam`, `?action=asset` izin listesi, sonuç yanıtında `correct` temizliği). Bu mantığa dokunan her değişiklik regresyon testi gerektirir.
2. Rol yoktur: hiçbir hesap başkasının verisine erişemez. Demo şifresi herkesçe bilindiğinden demo hesabına ek yetki verilmez; `DEMO_PASSWORD` boşken bilinen şifre çalışmamalıdır. Öğretmen işlemleri `owner()` ile sahiplik kontrolü yapar; başka öğretmenin görseli kopyalanamaz (`saveAssets`).
3. Değiştiren her istek `sameOrigin` ile doğrulanır: `Origin` varsa uygulamanın adresiyle eşleşmeli; yoksa `Sec-Fetch-Site` `same-origin`/`none` olmalı, aksi halde `403` ile reddedilir. İstemci IP'si yalnız `TRUST_PROXY=true` iken (güvenilir ters vekilin eklediği son `X-Forwarded-For` girdisi) kullanılır; kapalıyken tüm istemciler tek anahtar sayılır.
3a. Öğrenci sonucu yanıtı toplam puanı verir; her gönderim bir tahmin sinyali olduğundan belirteç + hız sınırı kaldırılmamalıdır. Güvenlik başlıkları (CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`) `next.config.ts` içindedir; yeni dış kaynak/worker eklerseniz CSP'yi güncelleyin.
4. AI adresi serbest olduğundan SSRF kapıları (`aiBase` + `providerFetch` IP denetimi/sabitleme, yönlendirme yasağı) gevşetilmemelidir. Kayıtlı AI anahtarı hiçbir yanıtta geri verilmez, başka adrese gönderilmez, demo hesabında saklanmaz.
5. Yayın kapısı (`examIssues`/`validateExam` ve arayüzdeki paylaşım onayı): kodda doğrulanan engeller — hiç soru olmaması, `OKUNAMADI` yer tutucusu, eksik/belirsiz şık görseli, gövde sınırı bulunamaması, komşu alana taşan kırpma, kalem izi çakışması, güvenli kopya onayı beklemesi, renkli işaret gizlemenin kapalı olması, geçersiz şık sayısı. Arayüz ayrıca doğru cevapların tamamlanmasını ve açık onayı ister. Kapıyı gevşeten değişiklikler açıkça tartışılmalıdır.

## 14. Bilinen borçlar ve geliştirme fırsatları

- `app/editor-view.tsx` (~24 KB): düzenleyici JSX'i tek bileşen olarak taşındı ama alt bileşenlere bölünmedi (çözümleme özeti, dönüşüm kontrolü, sayfa sınıflandırması, soru listesi, kaynak karşılaştırma); isteğe bağlı iş (docs/YOL-HARITASI.md madde 4). `app/globals.css` (~47 KB) tek dosya. Taranmış belgelerde sentetik fixture'ın bulduğu üç dönüşüm açığı (anahtarın yarısının düşmesi, kapak tablosundan bölüm çıkmaması, sütun sonundaki numarasız sorular) — ilk ikisi kapandı, üçüncü (sütun sonundaki numarasız sorular) bilinçli olarak açık bırakıldı; öncelik sırası: docs/YOL-HARITASI.md "Devam rehberi".
- Güncelleme (PUT), yumuşak silme ve kapatma var; kalıcı silme yalnız silinmiş sınavda, başlık yazılarak (sonuçlar dahil, geri alınamaz). Sürüm geçmişi var (son 10 sürüm, arayüzde "Sürüm geçmişi" penceresi); kaynak PDF sürümlenmez, yalnız en son yüklenen kalır. Sonuç kaydında `version` tutulur. Öğrencinin cihazdaki yarım yanıtı (`attempt-<id>`) soru kimlikleri değişirse yeni sürümle eşleşmeyebilir.
- `POST /api/exams/{id}` (öğrenci sonucu) kimliksizdir; belirteç + IP başına hız sınırı vardır ama sınır tek süreç belleğindedir ve ortak IP'li sınıflarda (NAT) paylaşılır. Süre denetimi yumuşaktır: sorular belirteçsiz okunabildiğinden öğrenci belirteci geç alarak süreyi uzatabilir; sunucu yalnız belirteç yaşını ve kayıtlı süreyi denetler. Aynı ad kuralı aynı adlı iki öğrenciyi (aynı IP'de) engeller. Sınav listesi sayfalıdır (24'lük sayfalar, sunucu tarafı arama) ama her istekte tüm özetler okunur (5000 sınırı); sonuç listesi sayfalı ama her istekte tüm özetler okunur (5000 sınırı) ve analiz tüm tam kayıtları yükler (3000 sınırı); çok büyük sınavlar için indeksli bir sonuç tablosu gerekir. Dışa aktarma yalnız CSV'dir (.xlsx yok).
- E-posta gönderimi yok: e-posta doğrulanmaz, unutulan şifre sunucuda `user:reset` ile sıfırlanır. Arayüzden hesap silinemez. Katılımcılar hesapsızdır; raporlarda aynı adı yazanlar tek kişi sayılır. Oturum listesi (cihaz/son kullanım) yok.
- LLM Manager, uygulama işlevlerine (ör. soru üretme) bağlanmadı; bağlanacaksa `app/actions/llm.js` içindeki yetkilendirme `currentUser()` ile yapılmalı. Panelin token toplamı gizli düşünme tokenlarını saymaz.
- Taranmış belgelerde yoğun öğretmen kontrolü beklenir (grup-36: 50 sorunun 47'sinde uyarı, 6 boş şık).
- ESLint ve Windows dışı platform doğrulaması yok.

## 15. Bir değişiklik yapmadan önce kontrol listesi

1. İlgili modülü ve onu sınayan `tests/*-regression.mjs` dosyasını okuyun (`grep` ile modül adını testlerde arayın).
2. Hedefli düzenleme yapın; uzun satırları yeniden biçimlendirmeyin.
3. `node node_modules/typescript/bin/tsc --noEmit --incremental false` (veya `pnpm typecheck`).
4. İlgili dosyayı çalıştırın: `node --test tests/<ad>-regression.mjs`; sonra tüm paketi (`node --test tests/*-regression.mjs` ya da `pnpm test`).
5. Sunucu/yetki/derleme değiştiyse `pnpm build` ve `pnpm test:server`.
6. Öğrenci verisi, kimlik veya depolama mantığına dokunduysanız §13'ü yeniden okuyun ve test ekleyin.
7. Yeni test dosyasını `suites` listesine ekleyin; yeni `.env` değişkenini `.env.example` ve ilgili rehbere yazın.
8. Belgeyi güncel tutun: davranış değiştiyse README/KURULUM-ISLETIM/GELISTIRICI-REHBERI/bu belge.

## 16. Çalışma akışı ve pratikte doğrulanmış notlar (21 Kasım 2026)

Bu belge yapay zekâ kod ajanları için tek kaynaktır (Claude Code bu ortamda AGENTS.md'yi kendiliğinden yükler; ayrı bir CLAUDE.md tutulmaz). Yeni oturumda önce [docs/YOL-HARITASI.md](docs/YOL-HARITASI.md) → "Devam rehberi" okunur.

- **Akış:** Yanıtlar, commit, PR ve belgeler Türkçe. Her iş ayrı dalda (`feat/`, `fix/`, `refactor/`, `test/`, `docs/`), Conventional Commits ile commit edilir ve PR açılır. Commit, push, PR ve `main`'e birleştirme (merge commit, `gh pr merge N --merge`) kullanıcı onayıyla yapılır; PR'dan ve birleştirmeden sonra CI sonucu (`gh run watch <id> --exit-status`) takip edilip bildirilir.
- **Hata düzeltme:** Önce hatayı yeniden üreten test yazılır. Ara sıra kalan bir testte neden kanıtlanmadan (ör. saati dondurarak yeniden üretme) düzeltme yapılmaz.
- **Doğrulama:** §15'e ek olarak `tsc` için `--noUnusedLocals --noUnusedParameters` bayrakları kullanılır; arayüz değiştiyse `pnpm test:e2e`, dönüşüm hattı (`lib/pdf-*.ts`, `lib/quiz.ts`) değiştiyse `pnpm reference` de koşulur.
- **Uzun satırlı dosyalarda büyük blok taşıma:** Satırları elle yeniden yazmayın; satırları birebir kopyalayan küçük bir Node betiği kullanın, sınır satırlarını betikte doğrulayın, sonra `tsc --noUnusedLocals` çıktısına göre kullanılmayan import'ları temizleyin.
- **Yeni `app/` modülü:** 6 test dosyasındaki derleme listelerine (`for(const name of [...])`, `app/page.tsx`'ten önce) ve `tests/ui-followup-regression.mjs` içindeki kaynak dosya listesine eklenir. Bu listeleri `sed` ile toplu güncellerken `if(name==='app/page.tsx')` koşullarını ve `readFileSync` çağrılarını da değiştirmediğinizi `git diff` ile denetleyin.
- **Node'da OCR:** `tesseract.js`, `global.document` tanımlıyken yüklenirse tarayıcı sürümünü seçer ve her sayfa `OCR_FAILED` olur; `document` tanımlanmadan `require` edin (bkz. `tests/scanned-sections-regression.mjs`).
- **Zaman varsayımları:** Art arda yapılan işlemler aynı milisaniyeye düşebilir (CI makinesi hızlıdır); zamana göre sıralanan sonuçları sınayan testlerde işlemler arasına kısa bekleme koyun.
