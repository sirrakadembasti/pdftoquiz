import { expect, test } from '@playwright/test';
import { login, watchErrors } from './helpers';

test('Kayıt ve yönetim: yeni öğretmen kaydolur, yönetici onaylar, öğretmen girer ve yönetim bölümünü görmez', async ({ page, browser }) => {
  const errors = watchErrors(page);
  const email = 'kayit-' + Date.now() + '@example.test', password = 'Kayit-e2e-sifre-2026';
  const context = await browser.newContext(), visitor = await context.newPage();
  await visitor.goto('/account');
  await visitor.waitForLoadState('networkidle');
  await visitor.getByRole('tab', { name: 'Kayıt ol' }).click();
  await visitor.getByLabel('Ad soyad').fill('Deniz Kayıt');
  await visitor.getByLabel('E-posta').fill(email);
  await visitor.getByLabel('Şifre', { exact: true }).fill(password);
  await visitor.getByLabel('Şifre (tekrar)').fill('Farkli-e2e-sifre-2026');
  await visitor.getByRole('button', { name: 'Hesap oluştur' }).click();
  await expect(visitor.getByText('Şifreler aynı değil.')).toBeVisible();
  await visitor.getByLabel('Şifre (tekrar)').fill(password);
  await visitor.getByRole('button', { name: 'Hesap oluştur' }).click();
  await expect(visitor.getByRole('heading', { name: 'Kaydınız alındı' })).toBeVisible();

  await login(page);
  await page.getByRole('button', { name: 'Kullanıcılar' }).click();
  const row = page.getByRole('listitem', { name: 'Deniz Kayıt' }).filter({ hasText: email });
  await expect(row).toContainText('Onay bekliyor');
  await row.getByRole('button', { name: 'Onayla' }).click();
  await expect(row).toContainText('Etkin');
  await page.getByRole('button', { name: 'Uygulama' }).click();
  await expect(page.getByRole('region', { name: 'Genel durum' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Yönetici onayıyla/ })).toBeChecked();

  await visitor.getByRole('button', { name: 'Giriş ekranına dön' }).click();
  await visitor.getByLabel('Şifre', { exact: true }).fill(password);
  await visitor.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(visitor.getByRole('link', { name: /Deniz Kayıt/ })).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Yönetim paneli' })).toHaveCount(0);
  await visitor.goto('/account?tab=users');
  await expect(visitor.getByRole('heading', { name: 'Hesabım' })).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Kullanıcılar' })).toHaveCount(0);

  // Yetki kaybı: devre dışı bırakılan öğretmenin açık oturumu kapanır.
  await page.getByRole('button', { name: 'Kullanıcılar' }).click();
  await row.getByRole('button', { name: 'Devre dışı bırak' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Devre dışı bırak' }).click();
  await expect(row).toContainText('Devre dışı');
  await visitor.reload();
  await expect(visitor.getByRole('tab', { name: 'Giriş yap' })).toBeVisible();
  await context.close();
  expect(errors).toEqual([]);
});
