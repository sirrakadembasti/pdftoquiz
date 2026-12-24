export const runtime='nodejs';
export const dynamic='force-dynamic';
import {owner,error,sameOrigin,Forbidden} from '../../../../lib/server';
import {currentUser} from '../../../../lib/session';
import {isDemoUser} from '../../../../lib/demo';
import {aiProviders} from '../../../../lib/ai-catalog';
import {allowLocalAI,deleteAISettings,getAISettings,saveAISettings} from '../../../../lib/ai-settings';
const headers={'Cache-Control':'no-store'};
const demo=async()=>isDemoUser((await currentUser())!.userId);
export async function GET(){try{const o=await owner(),canRemember=!await demo(),allowLocal=allowLocalAI();return Response.json({providers:aiProviders(allowLocal),allowLocal,canRemember,saved:canRemember?await getAISettings(o):null},{headers});}catch(e){return error(e);}}
export async function PUT(request:Request){try{sameOrigin(request);const o=await owner();if(await demo())throw new Forbidden('Demo hesabı herkesle paylaşılır; API anahtarı bu hesapta saklanamaz.');const raw=await request.text();if(raw.length>5000)throw new Error('İstek çok büyük.');return Response.json({saved:await saveAISettings(o,JSON.parse(raw))},{headers});}catch(e){return error(e);}}
export async function DELETE(request:Request){try{sameOrigin(request);await deleteAISettings(await owner());return Response.json({saved:null},{headers});}catch(e){return error(e);}}
