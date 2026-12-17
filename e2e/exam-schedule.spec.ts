import { expect, test } from '@playwright/test';
import { createExam, login, watchErrors } from './helpers';

// Zamanlama: datetime-local yerel saat girer; sunucuya UTC ISO gider, modal yeniden açılınca tarayıcının saat diliminde geri gösterilir.
// Playwright yapılandırması saat dilimini Europe/Istanbul (UTC+3, yaz saati yok) yapar.
test('Zamanlama: yerel saat UTC olarak saklanır, başka saat diliminde dönüştürülerek gösterilir ve öğrenci erişimi zamana uyar', async ({ page, browser }) => {
  test.slow(); // yavaş disklerde ~1 dk sürer; varsayılan 60 sn sınırına çok yakın
  const errors = watchErrors(page);
  await login(page);
  const title = 'E2E zamanlama ' + Date.now();
  const id = await createExam(page, title);

  await page.goto('/');
  await page.getByRole('button', { name: /Sınavlarım/ }).first().click();
  const card = page.locator('.saved-card').filter({ has: page.getByRole('heading', { name: title }) });
  const openAccess = async (p = page) => {
    const c = p.locator('.saved-card').filter({ has: p.getByRole('heading', { name: title }) });
    await c.getByTitle(/Erişim ayarı/).click();
    return p.getByRole('dialog', { name: title + ' — Erişim ayarı' });
  };

  // Gelecekte açılacak sınav: 10:00 (İstanbul) = 07:00 UTC.
  let access = await openAccess();
  await access.getByLabel(/Açılış zamanı/).fill('2030-06-15T10:00');
  await access.getByLabel(/Kapanış zamanı/).fill('2030-06-15T12:30');
  await access.getByRole('button', { name: /Kaydet/ }).click();
  await expect(access).toBeHidden({ timeout: 20_000 }); // PATCH yavaş diskte saniyeler sürebilir (Kaydet düğmesi o sürede devre dışı)
  await expect(card).toContainText('PLANLI');

  const saved = (await (await page.request.get('/api/exams/' + id + '?action=edit')).json()).exam;
  expect(saved.opensAt).toBe('2030-06-15T07:00:00.000Z');
  expect(saved.closesAt).toBe('2030-06-15T09:30:00.000Z');

  // Aynı oturum yeniden açılınca girilen yerel saat aynen görünür.
  access = await openAccess();
  await expect(access.getByLabel(/Açılış zamanı/)).toHaveValue('2030-06-15T10:00');
  await expect(access.getByLabel(/Kapanış zamanı/)).toHaveValue('2030-06-15T12:30');
  await access.getByRole('button', { name: 'Vazgeç' }).click();

  // Başka saat diliminde (New York, Haziran'da UTC-4) aynı an 03:00 / 05:30 görünür.
  const ny = await browser.newContext({ timezoneId: 'America/New_York', locale: 'tr-TR', storageState: await page.context().storageState() });
  const nyPage = await ny.newPage();
  await nyPage.goto('/');
  await nyPage.getByRole('button', { name: /Sınavlarım/ }).first().click();
  const nyAccess = await openAccess(nyPage);
  await expect(nyAccess.getByLabel(/Açılış zamanı/)).toHaveValue('2030-06-15T03:00');
  await expect(nyAccess.getByLabel(/Kapanış zamanı/)).toHaveValue('2030-06-15T05:30');
  await ny.close();

  // Öğrenci henüz açılmamış sınavı açamaz; ileti açılış anını İstanbul saatiyle söyler.
  const student = await browser.newContext();
  const sp = await student.newPage();
  const gate = await sp.request.get('/api/exams/' + id);
  expect(gate.status()).toBe(403);
  expect((await gate.json()).error).toContain('15.06.2030 10:00');
  await sp.goto('/?exam=' + id);
  await expect(sp.getByRole('heading', { name: 'Sınav açılamadı.' })).toBeVisible();

  // Geçmişte bitmiş pencere: süresi dolmuş.
  access = await openAccess();
  await access.getByLabel(/Açılış zamanı/).fill('2020-01-01T09:00');
  await access.getByLabel(/Kapanış zamanı/).fill('2020-01-01T10:00');
  await access.getByRole('button', { name: /Kaydet/ }).click();
  await expect(access).toBeHidden({ timeout: 20_000 }); // PATCH yavaş diskte saniyeler sürebilir (Kaydet düğmesi o sürede devre dışı)
  await expect(card).toContainText('SÜRESİ DOLDU');
  const expired = await sp.request.get('/api/exams/' + id);
  expect(expired.status()).toBe(403);
  expect((await expired.json()).error).toContain('süresi sona erdi');

  // Alanlar temizlenince zamanlama kalkar ve sınav herkese açılır.
  access = await openAccess();
  await access.getByLabel(/Açılış zamanı/).fill('');
  await access.getByLabel(/Kapanış zamanı/).fill('');
  await access.getByRole('button', { name: /Kaydet/ }).click();
  await expect(access).toBeHidden({ timeout: 20_000 }); // PATCH yavaş diskte saniyeler sürebilir (Kaydet düğmesi o sürede devre dışı)
  await expect(card).toContainText('PAYLAŞILDI');
  expect((await sp.request.get('/api/exams/' + id)).status()).toBe(200);
  await student.close();

  expect(errors).toEqual([]);
});
