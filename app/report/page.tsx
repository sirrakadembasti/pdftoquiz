'use client';
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { api } from '../client-ui';
import { Distribution } from '../reports-panel';

// Tek sınavın yazdırılabilir raporu: /report?exam=<uuid>. Veriler yalnız sınavın sahibine açık uçlardan gelir.
const num = (n: number | null | undefined) => n === null || n === undefined ? '—' : n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
export default function Report() {
  const [data, setData] = useState<any>(null), [error, setError] = useState('');
  useEffect(() => { (async () => { const id = encodeURIComponent(new URLSearchParams(location.search).get('exam') || ''), base = '/api/exams/' + id; try { const { exam } = await api(base + '?action=edit'), rows: any[] = []; let first: any, page = 1; do { const d = await api(base + '?action=results&sort=score&pageSize=200&page=' + page); first ??= d; rows.push(...d.results); page++; if (page > d.pages) break; } while (true); setData({ exam, rows, stats: first.stats, analysis: rows.length ? await api(base + '?action=analysis') : null }); document.title = exam.title + ' — Sonuç raporu'; } catch (e: any) { setError(e.message); } })(); }, []);
  if (!data) return <main className="report-page">{error ? <p role="alert" className="alert">{error}</p> : <p>Rapor hazırlanıyor…</p>}<a href="/">Çalışma alanına dön</a></main>;
  const { exam, rows, stats, analysis } = data, bands = [0, 0, 0, 0, 0]; for (const r of rows) bands[Math.min(4, Math.floor(r.score / 20))]++;
  return <main className="report-page print-area"><div className="row-actions no-print"><button className="btn primary" onClick={() => window.print()}><Printer size={15} /> Yazdır / PDF olarak kaydet</button><a className="btn" href="/">Çalışma alanına dön</a></div>
    <h1>{exam.title}</h1><p>{exam.subject || 'Genel sınav'} · {exam.questions.length} soru · {exam.duration} dakika · Rapor tarihi: {new Date().toLocaleDateString('tr-TR')}</p>
    {!rows.length ? <p>Henüz sonuç gönderilmedi.</p> : <><dl className="stat-grid"><div><dt>Sonuç</dt><dd>{stats.count}</dd></div><div><dt>Ortalama</dt><dd>{num(stats.mean)}</dd></div><div><dt>Medyan</dt><dd>{num(stats.median)}</dd></div><div><dt>En düşük</dt><dd>{num(stats.min)}</dd></div><div><dt>En yüksek</dt><dd>{num(stats.max)}</dd></div></dl>
      <h2>Puan dağılımı</h2><Distribution values={bands} />
      <h2>Sonuçlar</h2><div className="table-wrap"><table><thead><tr><th>Sıra</th><th>Öğrenci</th><th>Puan</th><th>Doğru</th><th>Yanlış</th><th>Boş</th><th>Gönderim</th></tr></thead><tbody>{rows.map((r: any, i: number) => <tr key={r.id}><td>{i + 1}</td><td>{r.name}</td><td>{num(r.score)}</td><td>{r.correct}</td><td>{r.wrong}</td><td>{r.empty}</td><td>{new Date(r.submitted).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>)}</tbody></table></div>
      <h2>Soru başarısı</h2><div className="table-wrap"><table><thead><tr><th>No</th><th>Soru</th><th>Doğru oranı</th><th>Boş</th></tr></thead><tbody>{analysis.questions.map((q: any, i: number) => <tr key={q.id}><td>{q.number ?? i + 1}</td><td className="wrap">{q.text}</td><td>{q.pCorrect === null ? '—' : '%' + Math.round(q.pCorrect * 100)}</td><td>{q.empty}</td></tr>)}</tbody></table></div></>}
  </main>;
}
