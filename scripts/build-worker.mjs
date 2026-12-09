import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),assets={};
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',wav:'audio/wav',mp3:'audio/mpeg',json:'application/json; charset=utf-8'};
for(const name of await fs.readdir(new URL('public/',root))){
 const ext=name.split('.').at(-1);if(!types[ext])continue;if(ext==='wav')continue;
 assets['/'+name]={type:types[ext],base64:(await fs.readFile(new URL('public/'+name,root))).toString('base64')};
}
const proxy='';
const entry=proxy+`\nconst assets=${JSON.stringify(assets)};\nexport default {async fetch(request){
 const url=new URL(request.url);
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 const item=assets[url.pathname==='/'?'/index.html':url.pathname];if(!item)return new Response('Not found',{status:404});
 const bytes=Uint8Array.from(atob(item.base64),c=>c.charCodeAt(0));
 return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':item.type,'Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff'}});
}};\n`;
await fs.rm(new URL('dist/',root),{recursive:true,force:true});
await fs.mkdir(new URL('dist/server/',root),{recursive:true});await fs.mkdir(new URL('dist/.openai/',root),{recursive:true});
await fs.writeFile(new URL('worker/index.js',root),entry);await fs.writeFile(new URL('dist/server/index.js',root),entry);
await fs.copyFile(new URL('.openai/hosting.json',root),new URL('dist/.openai/hosting.json',root));
console.log('Built Sites Worker ESM: '+entry.length+' characters; '+Object.keys(assets).length+' static assets embedded');
