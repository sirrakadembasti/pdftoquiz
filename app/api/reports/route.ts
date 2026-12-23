export const runtime='nodejs';
export const dynamic='force-dynamic';
import {csvResponse,error,owner,reportData} from '../../../lib/server';
import {overview,overviewCsv} from '../../../lib/quiz';
// Öğretmenin tüm sınavlarını kapsayan rapor. ?days=N son N gün; ?format=csv&kind=results|exams|participants dışa aktarma.
export async function GET(request:Request){try{const who=await owner(),q=new URL(request.url).searchParams,days=Math.min(3650,Math.max(0,Math.floor(Number(q.get('days')))||0)),{exams,truncated}=await reportData(who,days);
 if(q.get('format')==='csv'){const kind=q.get('kind')||'results';if(kind!=='results'&&kind!=='exams'&&kind!=='participants')throw new Error('Rapor türü geçersiz.');return csvResponse(overviewCsv(kind,exams),{results:'tum-sonuclar',exams:'sinav-ozeti',participants:'katilimcilar'}[kind]);}
 return Response.json({...overview(exams),truncated},{headers:{'Cache-Control':'no-store'}});}catch(e){return error(e);}}
