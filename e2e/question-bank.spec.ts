import { expect, test } from '@playwright/test';
import { login, watchErrors } from './helpers';

// Soru bankası çıktısı: boş E şıkkı, künye satırı, çemberli cevaplar, resimli gövde/şıklar (tests/question-bank-regression.mjs ile aynı PDF).
test('soru bankası çıktısı: yükleme, çemberli cevapları onaylama, yayın ve öğrenci sonucu', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await login(page);
  await page.goto('/');
  await page.locator('input[type=file][accept*="application/pdf"]').setInputFiles('tests/fixtures/question-bank.pdf');
  await expect(page.getByLabel('Çözümleme özeti')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel('Çözümleme özeti')).toContainText('4 şıklı: 12');

  await page.getByText('Toplu cevap anahtarı giriş alanı ve gösterim alanı').click();
  await expect(page.getByText('PDF’de çemberle işaretlenmiş şıklar')).toBeVisible();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Cevapları aktar' }).click();
  await page.getByRole('button', { name: /^8\b/ }).first().click();
  await page.getByRole('button', { name: 'Görsel göster' }).first().click();
  await page.getByRole('button', { name: 'Tüm soruları kontrol ettim' }).click();
  await page.getByRole('button', { name: 'Sınavı paylaş' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sınavınız paylaşılmaya hazır' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  const id = (await dialog.locator('input').first().inputValue()).match(/\?exam=([0-9a-f-]{36})/)![1];

  const student = await browser.newContext(), s = await student.newPage(), studentErrors = watchErrors(s);
  const raw = await (await s.request.get('/api/exams/' + id)).text(), exam = JSON.parse(raw).exam;
  expect(raw).not.toMatch(/answerSuggestion|pdfAnswerKey|pdf-outline-mark|--1--/);
  expect(exam.questions.map((q: any) => q.options.length)).toEqual(Array(12).fill(4));
  await s.goto('/?exam=' + id);
  await s.getByPlaceholder('Sonuçlarda görünecek adınız').fill('Ege Öğrenci');
  await s.getByRole('button', { name: /Sınava başla/ }).click();
  await s.getByRole('button', { name: /^C seçeneği/ }).click();
  await s.getByRole('button', { name: /Sınavı bitir/ }).last().click();
  await s.getByRole('dialog').getByRole('button', { name: 'Bitir ve gönder' }).click();
  await expect(s.locator('.score')).toContainText('8');
  await student.close();
  expect(errors).toEqual([]);
  expect(studentErrors).toEqual([]);
});
