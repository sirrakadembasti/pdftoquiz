export const runtime='nodejs';
export const dynamic='force-dynamic';
import {addPdf,checkPdf,error,listPdfs,owner,PDF_LIMIT,sameOrigin} from '../../../lib/server';
const headers={'Cache-Control':'no-store'};
export async function GET(){try{const files=await listPdfs(await owner());return Response.json({files,limit:PDF_LIMIT,totalBytes:files.reduce((a,f)=>a+f.size,0)},{headers});}catch(e){return error(e);}}
export async function POST(request:Request){try{sameOrigin(request);const who=await owner();if(Number(request.headers.get('content-length'))>21*1024*1024)throw new Error('PDF en fazla 20 MB olabilir.');return Response.json(await addPdf(who,await checkPdf((await request.formData()).get('pdf'))),{status:201,headers});}catch(e){return error(e);}}
