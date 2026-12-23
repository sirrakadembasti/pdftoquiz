export const runtime='nodejs';
export const dynamic='force-dynamic';
import {attachment,deletePdf,error,owner,readPdf,sameOrigin} from '../../../../lib/server';
type Ctx={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Ctx){try{const o=await readPdf(await owner(),(await params).id);return new Response(o.body,{headers:{'Content-Type':'application/pdf',...(new URL(request.url).searchParams.get('download')==='1'?{'Content-Disposition':attachment((o as any).customMetadata.name)}:{}),'Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'}});}catch(e){return error(e);}}
export async function DELETE(request:Request,{params}:Ctx){try{sameOrigin(request);const {id}=await params;await deletePdf(await owner(),id);return Response.json({id,deleted:true},{headers:{'Cache-Control':'no-store'}});}catch(e){return error(e);}}
