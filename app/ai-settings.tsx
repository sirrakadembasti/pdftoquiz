'use client';
import { useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { api, Modal } from './client-ui';
import { aiBase, type AIProvider } from '../lib/ai';
import type { Strategy } from '../lib/hybrid';
import type { useEditor } from './use-editor';

export type SavedAI = { provider: string; name: string; base: string; model: string; strategy: Strategy; hasKey: boolean };
export type AIOptions = { providers: AIProvider[]; allowLocal: boolean; canRemember: boolean; saved: SavedAI | null };
// Sunucu listesi alınamazsa (ör. oturum yokken) en az bu üçü ve elle giriş kullanılabilir.
const fallback: AIProvider[] = [
  { id: 'openai', name: 'OpenAI', region: '', base: 'https://api.openai.com/v1', endpoints: [], models: ['gpt-4o-mini'] },
  { id: 'openrouter', name: 'OpenRouter', region: '', base: 'https://openrouter.ai/api/v1', endpoints: [], models: ['openai/gpt-4o-mini'] },
  { id: 'google', name: 'Google Gemini', region: '', base: 'https://generativelanguage.googleapis.com/v1beta/openai', endpoints: [], models: ['gemini-3.8-flash'] },
];

export function AISettings({ editor, close, notify }: { editor: ReturnType<typeof useEditor>; close: () => void; notify: (message: string) => void }) {
  const { ai, setAi, key, setKey, base, setBase, model, setModel, provider, setProvider, providerName, setProviderName, strategy, setStrategy, mode, setMode, aiTesting, aiTestStatus, setAiTestStatus, testAI, savedKey, loadAI } = editor;
  const [remember, setRemember] = useState(!!ai?.saved); const [models, setModels] = useState<string[]>([]); const [listing, setListing] = useState(false); const [listStatus, setListStatus] = useState(''); const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  useEffect(() => { if (!ai) loadAI().then(d => { if (d?.saved) setRemember(true); }); }, []);
  const providers = ai?.providers.length ? ai.providers : fallback, selected = providers.find(p => p.id === provider), endpoints = selected?.endpoints || [];
  const choices = [...new Set([...(selected?.models || []), ...models])], local = base.trim().startsWith('http://'), hasKey = !!key.trim() || savedKey || local, busy = aiTesting || listing || saving;
  const reset = () => { setAiTestStatus(''); setListStatus(''); setError(''); };
  // Yazılan anahtar yalnız girildiği adres içindir: adres değişince silinir, yanlış sağlayıcıya gönderilmez.
  const changeBase = (value: string) => { let before = '', after = ''; try { before = new URL(base).host; after = new URL(value).host; } catch { } if (key && before !== after) setKey(''); setBase(value); setModels([]); reset(); };
  const changeProvider = (id: string) => { setProvider(id); const p = providers.find(x => x.id === id); setProviderName(p ? p.name : ''); changeBase(p?.base || ''); setModel(p?.models[0] || ''); };
  const check = () => { aiBase(base, ai?.allowLocal); if (!model.trim()) throw new Error('Model adını yazın veya listeden seçin.'); if (!hasKey) throw new Error('API anahtarını girin.'); };
  async function fetchModels() { setListing(true); setListStatus('Modeller sağlayıcıdan alınıyor…'); try { aiBase(base, ai?.allowLocal); const d = await api('/api/ai/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base, ...(key.trim() ? { key } : { saved: savedKey }) }) }); setModels(d.models); setListStatus(d.models.length + ' model bulundu. Görsel destekleyen bir model seçin.'); } catch (e: any) { setListStatus(e.message); } finally { setListing(false); } }
  async function forget() { setSaving(true); setError(''); try { await api('/api/ai/settings', { method: 'DELETE' }); setAi(a => a && { ...a, saved: null }); setRemember(false); if (!key.trim() && mode !== 'local') setMode('local'); notify('Kayıtlı AI ayarları ve anahtar silindi.'); } catch (e: any) { setError(e.message); } finally { setSaving(false); } }
  async function apply() {
    setError('');
    try {
      check(); setSaving(true);
      if (remember && ai?.canRemember) { const d = await api('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, name: providerName, base, model, strategy, key }) }); setAi(a => a && { ...a, saved: d.saved }); setBase(d.saved.base); setKey(''); notify('AI ayarları hesabınıza kaydedildi. PDF’nizi yükleyebilirsiniz.'); }
      else notify('AI ayarları bu sekme için hazır. PDF’nizi yükleyebilirsiniz.');
      close();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }
  return <Modal title="AI dönüşüm ayarları" close={close}>
    <p className="subtle">OpenAI uyumlu ve görsel destekleyen bir model kullanın. Listeden seçebilir veya her alanı elle yazabilirsiniz.</p>
    <label>Sağlayıcı<select aria-label="Sağlayıcı" value={selected ? provider : 'custom'} onChange={e => changeProvider(e.target.value)}>{providers.map(p => <option key={p.id} value={p.id}>{p.name}{p.region ? ' · ' + p.region : ''}</option>)}<option value="custom">Özel (elle gir)</option></select></label>
    {!selected && <label>Sağlayıcı adı<input value={providerName} maxLength={80} onChange={e => setProviderName(e.target.value)} placeholder="Örn. Okul AI sunucusu" /></label>}
    {endpoints.length > 1 && <label>Hazır adresler<select aria-label="Hazır adresler" value={endpoints.some(e => e.base === base) ? base : ''} onChange={e => { if (e.target.value) changeBase(e.target.value); }}><option value="">Elle yazılan adres</option>{endpoints.map(e => <option key={e.base} value={e.base}>{e.name}</option>)}</select></label>}
    <label>API temel adresi<input value={base} inputMode="url" spellCheck={false} onChange={e => changeBase(e.target.value)} placeholder="https://…/v1" /></label>
    <label>API anahtarı<input type="password" autoComplete="off" value={key} onChange={e => { setKey(e.target.value); if (!e.target.value.trim() && !savedKey && mode === 'hybrid') setMode('local'); }} placeholder={savedKey ? 'Kayıtlı anahtar kullanılıyor; değiştirmek için yazın' : local ? 'Yerel modelde gerekmez' : ''} /></label>
    <label>Model<input value={model} spellCheck={false} onChange={e => { setModel(e.target.value); setAiTestStatus(''); }} placeholder="Model adını yazın" /></label>
    {choices.length > 0 && <label>Model listesi<select aria-label="Model listesi" value={choices.includes(model) ? model : ''} onChange={e => { if (e.target.value) { setModel(e.target.value); setAiTestStatus(''); } }}><option value="">Elle yazılan model</option>{choices.map(m => <option key={m} value={m}>{m}</option>)}</select></label>}
    <button className="btn" disabled={busy || !base.trim() || !hasKey} onClick={fetchModels}>{listing ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />} Modelleri sağlayıcıdan getir</button>
    {listStatus && <p role="status" className="ai-test-status">{listStatus}</p>}
    <label>Hibrit stratejisi<select aria-label="Hibrit stratejisi" value={strategy} onChange={e => setStrategy(e.target.value as Strategy)}><option value="automatic">Otomatik hedef seçimi (varsayılan)</option><option value="local-first">Yerel-önce</option><option value="ai-first">AI-önce</option></select></label>
    <p className="subtle">Her stratejide kalite kapısı çalışır. Tüm AI onarımları öneri olarak gösterilir; metin ve şıklar yalnız “Öneriyi uygula” onayınızla değiştirilir.</p>
    {ai?.canRemember ? <label className="check-label"><input type="checkbox" checked={remember} disabled={saving} onChange={e => setRemember(e.target.checked)} /> Ayarları ve anahtarı bu hesapta hatırla</label> : ai && <p className="subtle">Demo hesabı herkesle paylaşıldığı için API anahtarı burada saklanamaz; yalnız bu sekmede kullanılır.</p>}
    {ai?.saved && <button className="btn" disabled={busy} onClick={forget}><Trash2 size={16} /> Kayıtlı ayarları ve anahtarı sil</button>}
    <div className="alert"><ShieldCheck size={18} /><p>AI modunda PDF sayfalarının metni ve görüntüleri seçtiğiniz sağlayıcıya gönderilir. Kullanım ücreti sağlayıcınız tarafından alınır. {remember && ai?.canRemember ? 'API anahtarı sunucuda şifreli saklanır ve bir daha gösterilmez.' : 'API anahtarı saklanmaz; sekme kapanınca silinir.'}</p></div>
    <button className="btn" disabled={busy || !hasKey || !model.trim()} onClick={() => { try { check(); testAI(); } catch (e: any) { setAiTestStatus(e.message); } }}>{aiTesting ? <Loader2 className="spin" size={16} /> : <Sparkles size={16} />} Bağlantıyı ve görsel desteğini test et</button>
    {aiTestStatus && <p role="status" className="ai-test-status">{aiTestStatus}</p>}
    {error && <p role="alert" className="ai-test-status">{error}</p>}
    <button className="btn primary" disabled={busy} onClick={apply}>{saving ? <Loader2 className="spin" size={16} /> : <Check size={16} />} Ayarları kullan</button>
  </Modal>;
}
