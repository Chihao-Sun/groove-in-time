import fs from 'node:fs/promises';
const root=new URL('../',import.meta.url),output=new URL('dist/',root);
await fs.rm(output,{recursive:true,force:true});await fs.mkdir(output,{recursive:true});
const files=(await fs.readdir(new URL('public/',root))).filter(n=>/\.(html|css|js|json|mp3|m4a|png|webp)$/.test(n));
for(const name of files)await fs.copyFile(new URL('public/'+name,root),new URL(name,output));
const html=await fs.readFile(new URL('index.html',output),'utf8');
for(const required of ['app.js','studio.css','galaxy.js','goodbye-nebula.webp','goodbye-planet.webp','goodbye-to-your-light.m4a','goodbye-analysis.json','kieran-avatar-source.png','featured.mp3'])if(!files.includes(required))throw Error('Missing '+required);
if(!html.includes('Goodbye to Your Light')||!html.includes('Kieran'))throw Error('Missing default song credits');
console.log(`Built and verified static Site: ${files.length} assets; full audio served as separate files.`);
