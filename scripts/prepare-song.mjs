// Prepare mixed-audio features locally. No model or remote audio service required.
import fs from 'node:fs';import{execFileSync}from'node:child_process';import{createHash}from'node:crypto';
import{analyzePCM}from'../public/rhythm-core.js';
const[audio,output,original]=process.argv.slice(2);if(!audio||!output)throw Error('Usage: node scripts/prepare-song.mjs AUDIO OUTPUT [ORIGINAL]');
const bytes=execFileSync(process.env.GROOVE_FFMPEG||'ffmpeg',['-v','error','-i',audio,'-ac','1','-ar','16000','-f','f32le','pipe:1'],{maxBuffer:100_000_000});
const analysis=analyzePCM(new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4),16000);
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const data={schema:1,master_sha256:hash(audio),original_sha256:original?hash(original):null,duration:analysis.duration,method:'Local mixed-PCM frequency, onset and phrase analysis; not source separation.',analysis};
fs.writeFileSync(output,JSON.stringify(data,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):typeof v==='number'?Math.round(v*10000)/10000:v));
console.log(JSON.stringify({duration:data.duration,hash:data.master_sha256,bpm:analysis.bpm,events:Object.fromEntries(Object.entries(analysis.elements.bands).map(([k,v])=>[k,v.events.length])),phrases:analysis.elements.phrases.length,bytes:fs.statSync(output).size}));
