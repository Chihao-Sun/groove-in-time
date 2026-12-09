import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
const worker=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
if(typeof worker.default.fetch!=='function')throw Error('Missing fetch export');
const r=await worker.default.fetch(new Request('https://test.local/'));
if(r.status!==200||!(await r.text()).includes('节奏滑行'))throw Error('Missing HTML');
const css=await worker.default.fetch(new Request('https://test.local/studio.css'));if(css.status!==200)throw Error('Missing styles');
console.log('Worker ESM, HTML and asset routing verified');
