export const runtime='nodejs';
export const dynamic='force-dynamic';
import {bucket,owner,error,sameOrigin,parseExamForm,examSummary,listOwnedExams} from '../../../lib/server';
import {saveAssets} from '../../../lib/assets';
// ?deleted=1: yalnız silinmiş (geri alınabilir) sınavlar; varsayılan: silinmemişler. ?q= ad/ders araması, ?page= ve ?pageSize= (varsayılan 24, en çok 100); yeniden eskiye.
export async function GET(request:Request){try{const who=await owner();const q=request?new URL(request.url).searchParams:new URLSearchParams();return Response.json(await listOwnedExams(who,{deleted:q.get('deleted')==='1',q:q.get('q')||'',page:q.get('page'),pageSize:q.get('pageSize')}),{headers:{'Cache-Control':'no-store'}});}catch(e){return error(e);}}
export async function POST(request:Request){try{sameOrigin(request);const who=await owner();const {exam:e,pdf}=await parseExamForm(request);
const id=crypto.randomUUID();const created=new Date().toISOString();const normalized=await saveAssets(e,id,who);const exam={...normalized,id,created,owner:who,version:1,hasPdf:!!pdf,pdfName:pdf?pdf.name:undefined};if(pdf)await bucket().put(`exams/${id}/source.pdf`,pdf.stream(),{httpMetadata:{contentType:'application/pdf'}});await bucket().put(`exams/${id}/definition.json`,JSON.stringify(exam));const summary=examSummary(exam);await bucket().put(`owned/${who}/${id}`,JSON.stringify(summary),{customMetadata:{summary:JSON.stringify(summary)}});return Response.json({id,created,version:1},{status:201});}catch(e){return error(e);}}
