import { expect, test } from '@playwright/test';
import { createExam, login, watchErrors } from './helpers';

// Sınavlarım: 24'lük sayfalar, sayfa düğmeleri ve sunucu tarafı arama.
test('Sınav listesi: sayfalanır ve arama tüm sayfalarda çalışır', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await login(page);
  const tag = 'E2E-liste-' + Date.now();
  // Diğer testlerden kalan sınavlar da sayılır; en az 25 olana kadar ekle.
  const total = async () => (await (await page.request.get('/api/exams?pageSize=1')).json()).total as number;
  let n = 0;
  while ((await total()) < 25) await createExam(page, `${tag}-${String(n++).padStart(2, '0')}`);
  if (n === 0) await createExam(page, `${tag}-00`);
  const count = await total();
  const pages = Math.ceil(count / 24);

  await page.goto('/');
  await page.getByRole('button', { name: /Sınavlarım/ }).first().click();
  const cards = page.locator('.saved-card');
  await expect(cards).toHaveCount(24);
  const pager = page.locator('.result-pages');
  await expect(pager).toContainText(`Sayfa 1 / ${pages} · ${count} sınav`);
  await expect(pager.getByRole('button', { name: 'Önceki' })).toBeDisabled();

  const first = await cards.first().locator('h3').textContent();
  await pager.getByRole('button', { name: 'Sonraki' }).click();
  await expect(pager).toContainText(`Sayfa 2 / ${pages}`);
  await expect(cards).toHaveCount(Math.min(24, count - 24));
  expect(await cards.first().locator('h3').textContent()).not.toBe(first);

  // Arama sunucuda yapılır: ikinci sayfadayken bile tüm sınavlar taranır, sonuç ilk sayfaya döner.
  const target = `${tag}-${n > 3 ? '03' : '00'}`;
  await page.getByPlaceholder('Sınav adı veya ders ara…').fill(target);
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator('h3')).toHaveText(target);
  await expect(pager).toBeHidden();

  await page.getByPlaceholder('Sınav adı veya ders ara…').fill('');
  await expect(cards).toHaveCount(24);
  await expect(pager).toContainText(`Sayfa 1 / ${pages}`);
  expect(errors).toEqual([]);
});
