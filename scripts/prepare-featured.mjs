// Offline preparation: original master stays byte-identical. Only derived controls ship.
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {analyzeElements,phraseGestures} from '../public/sound-motion.js';
const [audio,stemDir,moodFile]=process.argv.slice(2);if(!audio||!stemDir)throw Error('Usage: node scripts/prepare-featured.mjs AUDIO STEM_DIRECTORY [MOOD_JSON]');
const ffmpeg=process.env.GROOVE_FFMPEG||'ffmpeg';
function decode(file){const b=execFileSync(ffmpeg,['-v','error','-i',file,'-ac','1','-ar','16000','-f','f32le','pipe:1'],{maxBuffer:100_000_000});return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4);}
const master=decode(audio),stems=Object.fromEntries(['drums','bass','vocals','other'].map(n=>[n,analyzeElements(decode(path.join(stemDir,n+'.wav')),16000)]));
const elements=stems.drums;
elements.bass=stems.bass.bands.low.energy;
elements.voice=stems.vocals.bands.body.energy;
elements.voiceSustain=stems.vocals.bands.body.sustain;
// Symmetric half-second filtering anticipates the next vocal entrance and
// releases a low glide slowly instead of snapping out on the first syllable.
elements.voicePresence=elements.voiceSustain.slice();
for(let i=1;i<elements.voicePresence.length;i++)elements.voicePresence[i]=elements.voicePresence[i-1]+.02*(elements.voicePresence[i]-elements.voicePresence[i-1]);
for(let i=elements.voicePresence.length-2;i>=0;i--)elements.voicePresence[i]=elements.voicePresence[i+1]+.02*(elements.voicePresence[i]-elements.voicePresence[i+1]);
elements.presence=stems.other.bands.body.sustain.map((v,i)=>Math.max(v,stems.bass.bands.low.sustain[i],stems.vocals.bands.body.sustain[i]));
elements.bands.body.sustain=stems.other.bands.body.sustain;
elements.phrases=[...phraseGestures(stems.vocals.bands.body.energy,stems.vocals.centroid,elements.hopSeconds,'voice'),...phraseGestures(stems.other.bands.body.sustain,stems.other.centroid,elements.hopSeconds,'accompaniment')].sort((a,b)=>a.time-b.time);
elements.centroid=stems.other.centroid;
elements.glideTurns=[];const seenQuiet=new Set();
for(const v of stems.vocals.bands.body.events){
 if(v.time<6)continue;const drums=elements.bands.low.events,last=drums.findLastIndex(d=>d.time<v.time),before=drums[last]?.time??0,next=drums[last+1]?.time??elements.duration??master.length/16000;
 const previous=stems.vocals.bands.body.events.filter(o=>o.time<v.time).at(-1);
 if(v.time-before>2&&next-v.time>2&&(!previous||v.time-previous.time>1.2)&&!seenQuiet.has(last)){elements.glideTurns.push({time:v.time,yaw:Math.PI});seenQuiet.add(last);}
}
elements.source='Demucs htdemucs 4-stem analysis';
elements.duration=master.length/16000;
const sha=createHash('sha256').update(fs.readFileSync(audio)).digest('hex');
const result={schema:1,master_sha256:sha,duration:elements.duration,separation:{tool:'demucs',version:'4.1.0',model:'htdemucs',sources:['drums','bass','vocals','other'],note:'Estimated source separation, not original studio multitracks.'},elements,mood:moodFile?JSON.parse(fs.readFileSync(moodFile,'utf8')):null};
const json=JSON.stringify(result,(_,v)=>typeof v==='number'?Math.round(v*10000)/10000:v);
fs.writeFileSync(new URL('../public/featured-analysis.json',import.meta.url),json);
console.log(JSON.stringify({sha,duration:result.duration,events:Object.fromEntries(Object.entries(elements.bands).map(([n,b])=>[n,b.events.length])),phrases:elements.phrases.length,accents:elements.accents,bytes:json.length,mood:!!result.mood}));
