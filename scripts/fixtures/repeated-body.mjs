// tests/fixtures/repeated-body.pdf üreteci: anonim, sentetik, dijital metinli bir kurum sınavı. Taşıdığı yapı sinyalleri:
// aynı kalıp cümlelerin ("... göre aşağıdakilerden hangisi", "biri değildir?", "Müdürlüğü") farklı sayfalarda üst/alt kenar bandına düşmesi,
// gerçek üst/alt bilgi, satır sonu tiresi, "13-14. soruları ... tabloya göre" ortak bilgisi ve kapakta ALANLAR / SORU SAYISI tablosu.
// Kullanım: node scripts/fixtures/repeated-body.mjs [çıktı.pdf]  (Playwright Chromium gerekir; çıktı repoya eklenir, testler bu dosyayı okur)
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const topics = ['arşiv', 'bakım', 'eğitim', 'yayın', 'denetim', 'planlama', 'lojistik', 'güvenlik', 'iletişim', 'bütçe', 'personel', 'ulaşım'];
// Her sütunda iki soru: üstteki sorunun gövdesi üst banda, alttakinin son satırları alt banda düşer.
export const questions = topics.map((t, i) => i % 2 === 0
  ? {stem: ['Örnek Kurum Yönetmeliği 1 Numaralı', 'Karara göre aşağıdakilerden hangisi', `${t} biriminin yetkisindedir?`], options: [[`${t} raporu yazmak`], [`${t} planı yapmak`], [`${t} izni vermek`], [`${t} kaydı tutmak`]]}
  : i % 4 === 1
    ? {stem: [`Kurumun ${t} hizmetini aşağıdakilerin`, 'hangisi yürütür?'], options: [[`${t} Kurulu`], [`${t} Bürosu`], [`${t} Şefliği`], [`Merkez ${t} ve Destek Hizmetleri`, 'Müdürlüğü']]}
    : {stem: [`Aşağıdakilerden hangisi ${t} Genel Mü-`, 'dürlüğüne bağlı birimlerden', 'biri değildir?'], options: [[`${t} masası`], [`${t} ekibi`], [`${t} deposu`], [`${t} kulübü`]]});
export const shared = {from: 13, to: 14, rows: [['Ders', 'Kredi', 'Sınıf'], ['Ağ Temelleri', '4', '1'], ['Veri Yapıları', '3', '2']],
  questions: [{stem: ['Kredisi 4 olan ders hangisidir?'], options: [['Ağ Temelleri'], ['Veri Yapıları'], ['İkisi de'], ['Hiçbiri']]}, {stem: ['İkinci sınıf dersi hangisidir?'], options: [['Ağ Temelleri'], ['Veri Yapıları'], ['İkisi de'], ['Hiçbiri']]}]};
export const sections = [['Kurum Mevzuatı', 7], ['Görev Alanı Bilgisi', 7]];

const W = 595, H = 842, STEP = 14, lines = [];
const put = (page, x, y, text) => (lines[page] ||= []).push(`<div style="left:${x}pt;top:${y}pt">${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</div>`);
const block = (page, x, y, number, q) => {
  q.stem.forEach((t, i) => put(page, i ? x + 16 : x, y + i * STEP, i ? t : `${number}. ${t}`)); y += q.stem.length * STEP;
  q.options.forEach((o, i) => { o.forEach((t, k) => put(page, x + (k ? 30 : 16), y + k * STEP, k ? t : `${'ABCD'[i]}) ${t}`)); y += o.length * STEP; });
};
const height = q => (q.stem.length + q.options.reduce((n, o) => n + o.length, 0)) * STEP;
function build() {
  put(0, 200, 150, 'ÖRNEK KURUM GÖREVDE YÜKSELME SINAVI');
  put(0, 60, 300, 'ALANLAR'); put(0, 330, 300, 'SORU SAYISI');
  sections.forEach(([name, count], i) => { put(0, 60, 325 + i * 25, name); put(0, 360, 325 + i * 25, String(count)); });
  put(0, 60, 420, 'Bu kitapçıkta toplam 14 soru vardır. Soruları dikkatle okuyunuz.');
  questions.forEach((q, i) => { const page = 1 + Math.floor(i / 4), x = i % 4 < 2 ? 40 : 315; block(page, x, i % 2 ? .912 * H - height(q) : .062 * H, i + 1, q); });
  put(4, 40, 60, `${shared.from}-${shared.to}. soruları aşağıdaki tabloya göre cevaplayınız.`);
  shared.rows.forEach((r, i) => r.forEach((c, k) => put(4, [40, 150, 220][k], 90 + i * 18, c)));
  shared.questions.forEach((q, i) => block(4, 40, 165 + i * 120, shared.from + i, q));
  for (let p = 1; p < lines.length; p++) { put(p, 40, 22, 'ÖRNEK KURUM SINAVI'); put(p, 540, 22, 'A'); put(p, 40, 812, 'Diğer sayfaya geçiniz.'); put(p, 300, 812, String(p)); }
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><style>@page{size:${W}pt ${H}pt;margin:0}body{margin:0;font:11pt/${STEP}pt Arial}section{position:relative;width:${W}pt;height:${H}pt;overflow:hidden;break-after:page}section:last-child{break-after:auto}div{position:absolute;white-space:pre}</style>${lines.map(p => `<section>${p.join('')}</section>`).join('')}`;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {chromium} = await import('@playwright/test');
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  try { const page = await browser.newPage(); await page.setContent(build()); await page.pdf({path: process.argv[2] || path.join(root, 'tests/fixtures/repeated-body.pdf'), preferCSSPageSize: true}); }
  finally { await browser.close(); }
}
