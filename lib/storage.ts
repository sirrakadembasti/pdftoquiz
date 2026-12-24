import {db} from './db';
export const sqliteBucket={
 async put(key:string,value:string|Uint8Array|ReadableStream,options:{httpMetadata?:{contentType?:string};customMetadata?:Record<string,string>}={}){const data=typeof value==='string'?new TextEncoder().encode(value):value instanceof Uint8Array?value:new Uint8Array(await new Response(value).arrayBuffer());const row={data:new Uint8Array(data),contentType:options.httpMetadata?.contentType||null,customMetadata:options.customMetadata?JSON.stringify(options.customMetadata):null};await db.storedObject.upsert({where:{key},create:{key,...row},update:row});},
 async get(key:string){const row=await db.storedObject.findUnique({where:{key}});if(!row)return null;return {key,httpMetadata:{contentType:row.contentType||'application/octet-stream'},customMetadata:JSON.parse(row.customMetadata||'{}'),body:new ReadableStream<Uint8Array>({start(c){c.enqueue(row.data);c.close();}}),json:async<T=any>():Promise<T>=>JSON.parse(new TextDecoder().decode(row.data))};},
 async putIfAbsent(key:string,value:string):Promise<boolean>{return (await db.storedObject.insertIfAbsent({key,data:new TextEncoder().encode(value)}))===1;},
 async delete(key:string):Promise<boolean>{return (await db.storedObject.delete({where:{key}}))===1;},
 async putMany(rows:{key:string;value:Uint8Array;contentType:string}[]){await db.storedObject.insertMany(rows.map(r=>({key:r.key,data:r.value,contentType:r.contentType})));},
 async deleteMany(keys:string[]){await db.storedObject.deleteMany(keys);},
 async count(prefix:string){return db.storedObject.count({prefix});},
 async sizes(keys:string[]){return db.storedObject.sizes(keys);},
 async list({prefix,limit=100,after}:{prefix:string;limit?:number;after?:string;include?:string[]}){const rows=await db.storedObject.findMany({where:{key:{startsWith:prefix}},orderBy:{key:'asc'},take:Math.min(limit,1000)+1,after,select:{key:true,customMetadata:true}});return {truncated:rows.length>limit,objects:rows.slice(0,limit).map(row=>({key:row.key,customMetadata:JSON.parse(row.customMetadata||'{}')}))};}
};
