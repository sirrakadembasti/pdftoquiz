import { expect, test } from '@playwright/test';
import { createExam, login, watchErrors } from './helpers';

// Kalıcı silme: önce yumuşak silme, sonra başlığı yazarak onaylanan geri alınamaz silme.
test('Kalıcı silme: silinmiş sınav başlık yazılınca tamamen kaldırılır', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await login(page);
  const title = 'E2E kalıcı ' + Date.now();
  const id = await createExam(page, title);

  await page.goto('/');
  await page.getByRole('button', { name: /Sınavlarım/ }).first().click();
  const card = page.locator('.saved-card').filter({ has: page.getByRole('heading', { name: title }) });
  await expect(card.getByTitle('Kalıcı sil')).toHaveCount(0); // etkin sınavda kalıcı silme yok
  await card.getByTitle('Sil').click();
  await page.getByRole('dialog', { name: 'Sınavı sil' }).getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(card).toBeHidden({ timeout: 20_000 });

  // Silinenleri göster → kalıcı sil: başlık yazılana kadar düğme kapalıdır.
  await page.getByLabel('Silinenleri göster').check();
  await card.getByTitle('Kalıcı sil').click();
  const dialog = page.getByRole('dialog', { name: 'Sınavı kalıcı olarak sil' });
  const confirm = dialog.getByRole('button', { name: /Kalıcı olarak sil/ });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(title.slice(0, -1));
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(title);
  await expect(confirm).toBeEnabled();
  await confirm.click();
  // Birkaç yazma yapar; yavaş disklerde saniyeler sürebilir.
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  await expect(card).toBeHidden({ timeout: 20_000 });

  expect((await page.request.get('/api/exams/' + id + '?action=edit')).status()).toBe(404);
  expect(errors).toEqual([]);
});
