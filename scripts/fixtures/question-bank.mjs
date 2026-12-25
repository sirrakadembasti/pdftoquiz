// tests/fixtures/question-bank.pdf üreteci: anonim, sentetik, dijital metinli bir "soru bankası çıktısı". Taşıdığı yapı sinyalleri:
// her sorunun üstünde "[ --1-- ]" künyesi, hep boş basılan e) şıkkı, ilk gövde satırından aşağı kaymış numara, şık harfini saran cevap çemberi,
// alt simge, cümlenin yalnız bir bölümünü çizen alt çizgi, geniş satır aralığı, ilk sorunun içine yazılmış ortak tablo, resimli gövde ve resimli şıklar.
// Kullanım: node scripts/fixtures/question-bank.mjs [çıktı.pdf]  (Playwright Chromium gerekir; çıktı repoya eklenir, testler bu dosyayı okur)
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const opts = t => ['birinci', 'ikinci', 'üçüncü', 'dördüncü'].map(n => `${n} ${t}`);
// low: numara gövdenin ilk satırından 5pt aşağıda; under: [satır, başlangıç, bitiş]; step: satır aralığı; picture: gövde ya da şık resmi.
export const questions = [
  {stem: ['Örnek deponun giriş kapısı hangi', 'yöne açılır?'], options: opts('yön'), answer: 2},
  {stem: ['Aşağıdakilerden hangisi raf düzeninin', 'özelliklerinden değildir ve sayılmaz?'], options: opts('özellik'), answer: 0, under: [1, 'özelliklerinden '.length, 'özelliklerinden değildir'.length]},
  {stem: ['kutu = 7;', 'raf = kutu + 2;', 'Buna göre raf kaç olur?'], options: ['7', '9', '2', '14'], answer: 1, low: true},
  {stem: ['Hangi kutu türü en ağırdır?'], options: opts('kutu'), answer: 3, low: true},
  {stem: ['(10011){2} sayısının onluk karşılığı kaçtır?'], options: ['(17){10}', '(18){10}', '(19){10}', '(20){10}'], answer: 2},
  {stem: ['Yandaki şekil hangi parçayı gösterir?'], options: opts('parça'), answer: 1, picture: 'stem'},
  {stem: ['Uzun süre bekleyen ürünlerin taşınması', 'sırasında en önce yapılması gereken iş', 'aşağıdakilerden hangisidir?'], options: opts('iş'), answer: 0, step: 23},
  {stem: ['Aşağıdaki şekillerden hangisi kapalıdır?'], options: ['', '', '', 'Hiçbiri'], answer: 3, picture: 'options'},
  {stem: ['Ağırlığı 20 den büyük ürün hangisidir?'], options: ['Masa', 'Kalem', 'Defter', 'Silgi'], answer: 0, shared: true},
  {stem: ['Rafı B olan ürün hangisidir?'], options: ['Masa', 'Kalem', 'Defter', 'Silgi'], answer: 1},
  {stem: ['Sayımın son adımı hangisidir?'], options: opts('adım'), answer: 2},
  {stem: ['Etiketin rengi neyi belirtir?'], options: opts('anlam'), answer: 3},
];
export const shared = {from: 9, to: 10, lead: '9 - 10 arasındaki soruları aşağıdaki tabloya göre yanıtlayınız.', rows: [['urun', 'agirlik', 'raf'], ['Masa', '25', 'A'], ['Kalem', '1', 'B'], ['Defter', '3', 'C']]};
export const label = '[ --1-- ]';

const W = 595, H = 842, STEP = 14, pages = [];
const esc = t => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replace(/\{(\d+)\}/g, '<span style="font-size:7pt;position:relative;top:3pt">$1</span>');
const put = (p, x, y, html) => (pages[p] ||= []).push(`<div style="left:${x}pt;top:${y}pt">${html}</div>`);
const ring = (p, x, y) => (pages[p] ||= []).push(`<svg style="left:${x - 4}pt;top:${y - 2}pt" width="19pt" height="18pt" viewBox="0 0 19 18"><ellipse cx="9.5" cy="9" rx="9" ry="8.4" fill="none" stroke="black" stroke-width="1"/></svg>`);
const image = (shape, w, h) => {const c = document.createElement('canvas'); c.width = w * 4; c.height = h * 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 6; x.strokeRect(12 + shape * 8, 10, c.width - 24 - shape * 16, c.height - 20); return c.toDataURL();};
const picture = (p, x, y, w, h, shape) => (pages[p] ||= []).push(`<img data-shape="${shape}" data-w="${w}" data-h="${h}" style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt">`);
function build() {
  questions.forEach((q, i) => {
    const p = Math.floor(i / 6), x = i % 6 < 3 ? 45 : 315; let y = 70 + (i % 3) * 250;
    const step = q.step || STEP;
    put(p, x + 20, y - 15, label); put(p, x, y + (q.low ? 5 : 0), `${i + 1}.`);
    if (q.shared) { put(p, x + 20, y, shared.lead.split(' aşağıdaki')[0]); put(p, x + 20, y + STEP, 'aşağıdaki' + shared.lead.split(' aşağıdaki')[1]); y += 34; shared.rows.forEach((r, k) => r.forEach((c, j) => put(p, x + 20 + [0, 70, 140][j], y + k * 15, c))); y += 66; }
    q.stem.forEach((t, k) => { const u = q.under?.[0] === k ? q.under : null; put(p, x + 20, y + k * step, u ? `${esc(t.slice(0, u[1]))}<span data-u>${esc(t.slice(u[1], u[2]))}</span>${esc(t.slice(u[2]))}` : esc(t)); }); y += q.stem.length * step;
    if (q.picture === 'stem') { picture(p, x + 40, y + 2, 70, 34, 1); y += 42; }
    const gap = q.picture === 'options' ? 26 : 17; y += 5;
    [...q.options, ''].forEach((o, k) => { const top = y + k * gap; put(p, x + 20, top, `${'abcde'[k]})`); if (o) put(p, x + 36, top + 1, esc(o)); else if (k < 4) picture(p, x + 38, top - 2, 44, 20, k); if (k === q.answer) ring(p, x + 20, top); });
  });
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><style>@page{size:${W}pt ${H}pt;margin:0}body{margin:0;font:11pt/${STEP}pt Arial}section{position:relative;width:${W}pt;height:${H}pt;overflow:hidden;break-after:page}section:last-child{break-after:auto}div,svg,img{position:absolute;white-space:pre}[data-u]{text-decoration:underline}</style>${pages.map(p => `<section>${p.join('')}</section>`).join('')}<script>const image=${image};for(const i of document.images)i.src=image(+i.dataset.shape,+i.dataset.w,+i.dataset.h);</script>`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {chromium} = await import('@playwright/test');
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage(); await page.setContent(build(), {waitUntil: 'load'}); await page.waitForTimeout(300);
  await page.pdf({path: process.argv[2] || path.join(root, 'tests/fixtures/question-bank.pdf'), preferCSSPageSize: true, printBackground: true});
  await browser.close();
}
