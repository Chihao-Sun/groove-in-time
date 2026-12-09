import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePCM,rhythmAt,memoryPlan,assertPCMAllocation,safeOffset,PCM_BUDGET } from '../public/rhythm-core.js';

function clicks(bpm,seconds=20){const sr=8000,a=new Float32Array(sr*seconds);for(let t=0.15;t<seconds;t+=60/bpm){const start=Math.floor(t*sr);for(let j=0;j<1200&&start+j<a.length;j++){const x=j/sr;a[start+j]+=Math.sin(2*Math.PI*(55*x+0.7*(1-Math.exp(-40*x))))*Math.exp(-x*35);}}return a;}
test('independent PCM click tempos are inferred rather than supplied as metadata',()=>{
 for(const bpm of [96,112,128]){const a=analyzePCM(clicks(bpm),8000);assert.equal(a.mode,'beat');assert.ok(Math.abs(a.bpm-bpm)<2,JSON.stringify({expected:bpm,actual:a.bpm}));assert.ok(a.confidence>0.35);}
});
test('quiet audio never invents a beat grid',()=>{const a=analyzePCM(new Float32Array(80000),8000);assert.equal(a.bpm,null);assert.equal(a.mode,'quiet');assert.equal(a.beats.length,0);assert.equal(a.onsets.length,0);});
test('choreography query is deterministic at a source position during reverse and seek',()=>{
 const a=analyzePCM(clicks(112),8000),positions=[2,4,8,4,2];const r=positions.map(t=>rhythmAt(a,t));assert.deepEqual(r[0],r[4]);assert.deepEqual(r[1],r[3]);assert.ok(r[2].position>r[1].position);assert.ok(r[1].position>r[0].position);
});
test('15-minute plan includes existing audio and both stereo copies',()=>{const p=memoryPlan(900,10_000_000);assert.ok(p.estimatedBytes+900*4000*4+10_000_000<=PCM_BUDGET);assert.ok(p.rate<=12000);});
test('unknown duration and oversize/undersize audio reject before allocation',()=>{for(const d of [NaN,Infinity,0.01,901])assert.throws(()=>memoryPlan(d));const candidate={length:900*48000,numberOfChannels:2,duration:900};assert.throws(()=>assertPCMAllocation(candidate,0));});
test('actual channel count is rechecked after decoding',()=>{const mono={length:1_000_000,numberOfChannels:1,duration:50};assert.equal(assertPCMAllocation(mono),8_000_000);assert.throws(()=>assertPCMAllocation({...mono,numberOfChannels:20}));});
test('source offsets never become negative for tiny buffers',()=>{for(const d of [0.001,0.01,0.09,0.12,2])for(const t of [-100,0,1,Infinity])assert.ok(safeOffset(t,d,0.1)>=0);assert.equal(safeOffset(10,2),1.99);});
