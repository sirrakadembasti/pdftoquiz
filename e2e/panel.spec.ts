import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createExam, watchErrors } from './helpers';

test('Demo hesabı: giriş ekranından tek tıkla girilir; raporlar, katılımcı yanıtı, PDF ve yazdırılabilir rapor dolu gelir', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/account');
  await page.waitForLoadState('networkidle');
  const box = page.getByRole('region', { name: 'Demo hesabı' });
  await expect(box).toContainText('demo@local.test');
  await box.getByRole('button', { name: 'Demo hesabıyla gir' }).click();
  await page.waitForURL(u => u.pathname === '/');
  await page.getByRole('button', { name: 'Raporlar' }).click();
  await expect(page.getByRole('region', { name: 'Genel istatistik' })).toContainText('14');
  await page.getByRole('tab', { name: 'Katılımcılara göre' }).click();
  await page.getByLabel('Katılımcı ara').fill('ayşe');
  await page.getByRole('button', { name: 'Ayşe Demir geçmişini aç' }).click();
  await expect(page.getByRole('dialog')).toContainText('2 sınav');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Sınavlara göre' }).click();
  await page.getByRole('button', { name: 'Demo: Matematik denemesi sonuçlarını aç' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Can Yıldız yanıtlarını gör' }).click();
  await expect(page.getByRole('dialog')).toContainText('Can Yıldız — Yanıtları');
  await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(5);
  await page.getByRole('button', { name: '← Sonuçlara dön' }).click();
  const href = await page.getByRole('link', { name: 'Yazdırılabilir rapor' }).getAttribute('href');
  await page.goto(href!);
  await expect(page.getByRole('heading', { name: 'Demo: Matematik denemesi' })).toBeVisible();
  await expect(page.getByRole('table').first().locator('tbody tr')).toHaveCount(8);
  await page.goto('/');
  await page.getByRole('button', { name: 'PDF’lerim' }).click();
  await expect(page.getByRole('listitem', { name: 'demo-matematik.pdf' })).toBeVisible();
  // Demo PDF gerçek dönüştürücüden geçer.
  await page.getByRole('listitem', { name: 'demo-matematik.pdf' }).getByRole('button', { name: 'Sınav hazırla' }).click();
  await expect(page.getByRole('heading', { name: 'Sorular 5' })).toBeVisible({ timeout: 40000 });
  expect(errors).toEqual([]);
});

test('Kendi hesabı: kayıt olan onaysız girer; PDF yükler, sınavı çoğaltır, başlayan öğrenciyi görür, yanıtları indirir, PDF siler', async ({ page, browser }) => {
  const errors = watchErrors(page), email = 'kayit-' + Date.now() + '@example.test', password = 'Kayit-e2e-sifre-2026';
  await page.goto('/account?mode=register&return_to=/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/yönetici/i)).toHaveCount(0);
  await page.getByLabel('Ad soyad').fill('Deniz Kayıt');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByLabel('Şifre (tekrar)').fill(password);
  await page.getByRole('button', { name: 'Hesap oluştur' }).click();
  await expect(page.getByRole('link', { name: /Deniz Kayıt/ })).toBeVisible();

  await page.getByRole('button', { name: 'PDF’lerim' }).click();
  await expect(page.getByText('Henüz PDF yok.')).toBeVisible();
  await page.getByLabel('Kitaplığa PDF yükle').setInputFiles({ name: 'ünite.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 deneme') });
  const row = page.getByRole('listitem', { name: 'ünite.pdf' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'ünite.pdf dosyasını sil' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Kalıcı olarak sil' }).click();
  await expect(row).toHaveCount(0);

  const id = await createExam(page, 'Panel sınavı');
  const context = await browser.newContext(), student = await context.newPage();
  await student.goto('/?exam=' + id);
  await student.getByLabel('Adınız ve soyadınız').fill('Yarım Öğrenci');
  const started = student.waitForResponse(r => r.url().includes('action=start'));
  await student.getByRole('button', { name: /başla/i }).click();
  await started;
  await context.close();
  await page.getByRole('button', { name: /Sınavlarım/ }).click();
  await page.getByTitle('Sınavı çoğalt').click();
  await expect(page.getByRole('heading', { name: 'Panel sınavı (kopya)' })).toBeVisible();
  const card = page.locator('.saved-card').filter({ has: page.getByRole('heading', { name: 'Panel sınavı', exact: true }) });
  await expect(card).toContainText('0 sonuç');
  await card.getByTitle('Öğrenci sonuçları').click();
  await expect(page.getByRole('region', { name: 'Göndermeyenler' })).toContainText('Yarım Öğrenci');
  await expect(page.getByRole('region', { name: 'Göndermeyenler' })).toContainText('Devam ediyor');

  const origin = new URL(page.url()).origin, post = (q: string, data: object) => page.request.post('/api/exams/' + id + q, { headers: { Origin: origin }, data });
  const token = (await (await post('?action=start', {})).json()).token;
  expect((await post('', { name: 'Biten Öğrenci', answers: { q1: 0, q2: 1 }, token })).status()).toBe(200);
  await page.keyboard.press('Escape');
  await card.getByTitle('Öğrenci sonuçları').click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Yanıtlar CSV' }).click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  expect(csv).toContain('Biten Öğrenci');
  expect(csv).toMatch(/;50;A;B/);
  expect(errors).toEqual([]);
});
