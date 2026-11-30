import { expect, test } from '@playwright/test';
import { createExam, login, watchErrors } from './helpers';

// Sürüm geçmişi: güncelleme önceki tanımı saklar; arayüzden eski sürüme dönülür ve düzenleme verisi geri gelir.
test('Sürüm geçmişi: güncellenen sınavın eski sürümü arayüzden geri yüklenir', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  const original = 'E2E sürüm ' + Date.now(), updated = original + ' (güncel)';
  const id = await createExam(page, original);
  const origin = new URL(page.url()).origin;

  // Sınavı API ile güncelle (sürüm 2); eski tanım sürüm 1 olarak saklanır.
  const edit = await (await page.request.get('/api/exams/' + id + '?action=edit')).json();
  const r = await page.request.put('/api/exams/' + id, { headers: { Origin: origin }, multipart: { exam: JSON.stringify({ ...edit.exam, title: updated }) } });
  expect(r.status(), await r.text()).toBe(200);

  await page.goto('/');
  await page.getByRole('button', { name: /Sınavlarım/ }).first().click();
  const card = page.locator('.saved-card').filter({ has: page.getByRole('heading', { name: updated }) });
  await card.getByTitle('Sürüm geçmişi').click();
  const dialog = page.getByRole('dialog', { name: updated + ' — Sürüm geçmişi' });
  await expect(dialog.getByText('Sürüm 1', { exact: true })).toBeVisible();
  await expect(dialog.getByText(original + ' · 2 soru')).toBeVisible();

  // İki adımlı onay: önce "Bu sürüme dön", sonra "Evet, geri yükle".
  await dialog.getByRole('button', { name: /Bu sürüme dön/ }).click();
  await dialog.getByRole('button', { name: /Evet, geri yükle/ }).click();
  // Geri yükleme birkaç yazma yapar; yavaş disklerde (SQLite fsync) saniyeler sürebilir.
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  const restored = await (await page.request.get('/api/exams/' + id + '?action=edit')).json();
  expect(restored.exam.title).toBe(original);
  expect(restored.exam.version).toBe(3);
  // Geri almadan önceki (güncel) hâl de geçmişte durur.
  const versions = await (await page.request.get('/api/exams/' + id + '?action=versions')).json();
  expect(versions.versions.map((v: any) => v.title)).toEqual([updated, original]);
  expect(errors).toEqual([]);
});
