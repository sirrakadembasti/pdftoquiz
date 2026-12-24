import {PROVIDERS} from '@sirrakadembasti/llm-manager/core';
import type {AIProvider} from './ai';
// Panelde gösterilen sağlayıcılar LLM Manager kataloğundan gelir; uygulama OpenAI uyumlu /chat/completions kullandığı için Gemini adresi uyarlanır.
const defaults:Record<string,string>={openai:'gpt-4o-mini',openrouter:'openai/gpt-4o-mini',google:'gemini-3.8-flash',anthropic:'claude-sonnet-5-6'};
export function aiProviders(allowLocal=false):AIProvider[]{
 return PROVIDERS.filter(p=>p.id!=='custom'&&(allowLocal||p.id!=='ollama')).map(p=>{
  const base=p.id==='google'?p.baseURL+'/openai':p.baseURL,models=[...new Set([defaults[p.id],...(p.models||[])].filter(Boolean))] as string[];
  return {id:p.id,name:p.name,region:p.region||'',base,endpoints:(p.endpoints||[]).map(e=>({name:e.name||e.baseURL,base:e.baseURL})),models};
 });
}
