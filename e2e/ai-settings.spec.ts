import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { login, watchErrors } from './helpers';

// Sahte sağlayıcı: gerçek AI hizmeti çağrılmaz. e2e sunucusu AI_ALLOW_LOCAL=true ile açılır.
const KEY = 'e2e-gizli-anahtar';
let server: Server, base = '';
const seen: { url: string; auth: string; model?: string }[] = [];
test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      seen.push({ url: req.url || '', auth: req.headers.authorization || '', model: raw ? JSON.parse(raw).model : undefined });
      res.setHeader('Content-Type', 'application/json');
      if (req.headers.authorization !== 'Bearer ' + KEY) { res.statusCode = 401; res.end('{"error":{"message":"bad key"}}'); return; }
      res.end(JSON.stringify(req.url === '/v1/models' ? { data: [{ id: 'gorsel-model-2' }, { id: 'gorsel-model-1' }] } : { choices: [{ message: { content: '{"questions":[]}' } }] }));
    });
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
test.afterAll(() => { server.close(); });

test('AI ayarları: katalog, elle giriş, model listesi, bağlantı testi, hatırlama ve silme', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await page.goto('/');
  const open = page.getByRole('button', { name: /AI ayarları/ }), dialog = page.getByRole('dialog', { name: 'AI dönüşüm ayarları' });
  await open.click();
  // Katalog: sağlayıcı seçilince adres ve modeller dolar; birden çok adresi olan sağlayıcı seçenek sunar.
  const provider = dialog.getByRole('combobox', { name: 'Sağlayıcı', exact: true }), address = dialog.getByLabel('API temel adresi'), model = dialog.getByRole('textbox', { name: 'Model', exact: true });
  await expect.poll(() => provider.locator('option').count()).toBeGreaterThan(20);
  await provider.selectOption('anthropic');
  await expect(address).toHaveValue('https://api.anthropic.com/v1');
  await expect(model).not.toHaveValue('');
  await provider.selectOption('qwen');
  await dialog.getByRole('combobox', { name: 'Hazır adresler' }).selectOption({ index: 2 });
  await expect(address).toHaveValue(/dashscope-us/);
  // Özel sağlayıcı: her alan elle yazılır; geçersiz adres sunucuya gitmeden açıklanır.
  await provider.selectOption('custom');
  await dialog.getByLabel('Sağlayıcı adı').fill('Okul sunucusu');
  await address.fill('https://192.168.1.10/v1');
  await dialog.getByLabel('API anahtarı', { exact: true }).fill(KEY);
  await model.fill('elle-model');
  await dialog.getByRole('button', { name: 'Ayarları kullan' }).click();
  await expect(dialog.getByRole('alert')).toContainText('IP adresi veya yerel ağ adı kullanılamaz');
  // Adres değişince yazılan anahtar silinir.
  await address.fill(base);
  await expect(dialog.getByLabel('API anahtarı', { exact: true })).toHaveValue('');
  await dialog.getByLabel('API anahtarı', { exact: true }).fill(KEY);
  await dialog.getByRole('button', { name: 'Modelleri sağlayıcıdan getir' }).click();
  await expect(dialog.getByText('2 model bulundu')).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Model listesi' }).selectOption('gorsel-model-1');
  await expect(model).toHaveValue('gorsel-model-1');
  await dialog.getByRole('button', { name: /Bağlantıyı ve görsel desteğini test et/ }).click();
  await expect(dialog.getByText(/JSON yanıtı doğrulandı/)).toBeVisible();
  // Hatırla: yenilemeden sonra ayar gelir, anahtar tarayıcıya hiç dönmez ama çalışır.
  await dialog.getByLabel(/bu hesapta hatırla/).check();
  await dialog.getByRole('button', { name: 'Ayarları kullan' }).click();
  await expect(dialog).toBeHidden();
  expect(await (await page.request.get('/api/ai/settings')).text()).not.toContain(KEY);
  await page.reload();
  await expect(page.getByRole('button', { name: /Hibrit \(önerilen\)/ })).toBeEnabled();
  await open.click();
  await expect(address).toHaveValue(base);
  await expect(dialog.getByLabel('API anahtarı', { exact: true })).toHaveValue('');
  seen.length = 0;
  await dialog.getByRole('button', { name: /Bağlantıyı ve görsel desteğini test et/ }).click();
  await expect(dialog.getByText(/JSON yanıtı doğrulandı/)).toBeVisible();
  expect(seen).toEqual([{ url: '/v1/chat/completions', auth: 'Bearer ' + KEY, model: 'gorsel-model-1' }]);
  await dialog.getByRole('button', { name: /Kayıtlı ayarları ve anahtarı sil/ }).click();
  await expect(dialog.getByRole('button', { name: /Kayıtlı ayarları/ })).toBeHidden();
  expect((await (await page.request.get('/api/ai/settings')).json()).saved).toBeNull();
  expect(errors).toEqual([]);
});
