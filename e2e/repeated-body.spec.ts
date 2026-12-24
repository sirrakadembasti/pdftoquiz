import { expect, test } from '@playwright/test';
import { login, watchErrors } from './helpers';

// Özet "sorun yok" diyorsa önizleme de uyarısız açılmalı; sayfa kenarındaki soru satırları öğrenciye eksiksiz gitmeli.
test('Tekrarlanan satırlı PDF: önizleme engelsiz açılır, yayınlanır, çözülür ve sonuç raporlanır', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page), title = 'E2E kurum ' + Date.now();
  await login(page);
  await page.goto('/');
  await page.locator('input[type=file][accept*="application/pdf"]').setInputFiles('tests/fixtures/repeated-body.pdf');
  await expect(page.getByLabel('Çözümleme özeti')).toContainText(/14\s+soru/, { timeout: 60_000 });
  await page.getByRole('textbox', { name: 'Sınav adı' }).fill(title);
  await page.getByRole('button', { name: 'Önizle', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sınava başla' })).toBeVisible();
  await page.getByRole('button', { name: 'Sınava başla' }).click();
  await expect(page.getByText('Karara göre aşağıdakilerden hangisi').first()).toBeVisible();
  await page.getByRole('button', { name: 'Önizlemeyi kapat' }).click();
  // Kapaktan gelen iki bölümde numaralar kesintisizdir (1–7, 8–14): sıralı anahtar bölümler boyunca eşleşmeli.
  await page.getByText('Toplu cevap anahtarı giriş alanı ve gösterim alanı').click();
  await page.getByLabel('Cevap anahtarını yapıştır').fill('ABCDABCDABCDAB');
  await page.getByRole('button', { name: 'Eşleşmeyi önizle' }).click();
  await page.getByRole('button', { name: 'Önizlenen anahtarı uygula' }).click();
  await page.getByRole('button', { name: 'Tüm soruları kontrol ettim' }).click();
  await page.getByRole('button', { name: 'Sınavı paylaş' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sınavınız paylaşılmaya hazır' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  const id = (await dialog.locator('input').first().inputValue()).match(/\?exam=([0-9a-f-]{36})/)![1];

  const student = await browser.newContext(), s = await student.newPage(), studentErrors = watchErrors(s);
  const exam = (await (await s.request.get('/api/exams/' + id)).json()).exam;
  expect(exam.questions[1].options[3]).toMatch(/Hizmetleri\s+Müdürlüğü$/);
  expect(exam.questions[3].text).toMatch(/Genel Müdürlüğüne[\s\S]*biri değildir\?$/);
  expect(exam.questions[13].text).toContain('Ders | Kredi | Sınıf');
  await s.goto('/?exam=' + id);
  await s.getByPlaceholder('Sonuçlarda görünecek adınız').fill('Deniz Öğrenci');
  await s.getByRole('button', { name: /Sınava başla/ }).click();
  await s.getByRole('button', { name: /^A seçeneği/ }).click();
  await s.getByRole('button', { name: /Sınavı bitir/ }).last().click();
  await s.getByRole('dialog').getByRole('button', { name: 'Bitir ve gönder' }).click();
  await expect(s.locator('.score')).toContainText('7');
  await student.close();
  const report = await (await page.request.get('/api/reports')).json();
  expect(JSON.stringify(report.participants)).toContain('Deniz Öğrenci');
  expect(errors).toEqual([]);
  expect(studentErrors).toEqual([]);
});
