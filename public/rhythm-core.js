import { analyzeElements } from './sound-motion.js';
export const ANALYSIS_RATE = 16000;
export const PCM_BUDGET = 150_000_000;
export const MAX_SECONDS = 900;
export const MIN_SECONDS = 0.12;
export const MAX_FILE_BYTES = 40_000_000;
export const pcmBytes = buffer => buffer ? buffer.length * buffer.numberOfChannels * 4 : 0;

export function memoryPlan(seconds, existing = 0) {
  if (!Number.isFinite(seconds) || seconds < MIN_SECONDS) throw new Error('音频太短，请选择至少 0.12 秒的文件');
  if (seconds > MAX_SECONDS) throw new Error('请选择 15 分钟以内的歌曲');
  for (const rate of [32000, 24000, 16000, 12000, 8000, 6000]) {
    // Reserve stereo forward + reverse plus the candidate analysis copy.
    if (seconds * rate * 2 * 2 * 4 + seconds * Math.min(rate, ANALYSIS_RATE) * 4 + existing <= PCM_BUDGET) return { rate, estimatedBytes: seconds * rate * 16 };
  }
  throw new Error('这首歌曲超出可用音频内存，请选择更短的文件');
}

export function assertPCMAllocation(candidate, existing = 0, analysisBytes = 0) {
  const total = pcmBytes(candidate) * 2 + existing + analysisBytes;
  if (total > PCM_BUDGET) throw new Error('音频超出内存预算，请选择更短的文件');
  if (candidate.duration < MIN_SECONDS || candidate.duration > MAX_SECONDS) throw new Error('请选择 0.12 秒到 15 分钟的音频');
  return total;
}

export function safeOffset(offset, duration, tail = 0.01) {
  return Math.max(0, Math.min(Number.isFinite(offset) ? offset : 0, Math.max(0, duration - tail)));
}

export class LatestRequest {
  constructor() { this.generation = 0; }
  begin() { return ++this.generation; }
  current(id) { return id === this.generation; }
}

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const quantile = (a, q) => { const b = [...a].sort((x,y)=>x-y); return b[Math.min(b.length-1,Math.floor(b.length*q))] || 0; };

/** Pure PCM analysis. No catalog metadata or demo BPM is used. */
export function analyzePCM(samples, sampleRate = 8000) {
  const hop = Math.max(1, Math.round(sampleRate / 100)), window = Math.max(hop * 2, 256);
  const count = Math.ceil(samples.length / hop), rms = new Float32Array(count), low = new Float32Array(count), high = new Float32Array(count);
  let lp = 0, prev = 0;
  const alpha = 1 - Math.exp(-2*Math.PI*180/sampleRate);
  // Non-overlapping energy frames followed by smoothing; linear complexity in samples.
  for(let f=0;f<count;f++) {
    let e=0,l=0,h=0,n=0;
    for(let i=f*hop;i<Math.min(samples.length,(f+1)*hop);i++) {
      const v=samples[i]; lp += alpha*(v-lp); const d=v-prev; prev=v;
      e+=v*v;l+=lp*lp;h+=d*d;n++;
    }
    rms[f]=Math.sqrt(e/Math.max(n,1));low[f]=Math.sqrt(l/Math.max(n,1));high[f]=Math.sqrt(h/Math.max(n,1));
  }
  const peak = Math.max(0.00001, quantile(rms,0.95));
  const novelty = new Float32Array(count);
  for(let i=2;i<count;i++) {
    const rise=(a)=>Math.max(0,Math.log(1+40*a[i])-Math.log(1+40*a[i-2]));
    novelty[i]=rise(low)*1.5+rise(high)*0.6+rise(rms)*0.4;
  }
  const onsets=[];const fluxPeak=Math.max(1e-5,quantile(novelty,0.98));
  let last=-100;
  for(let i=2;i<count-2;i++) {
    const local=[];for(let j=Math.max(0,i-35);j<Math.min(count,i+36);j++)local.push(novelty[j]);
    const threshold=Math.max(0.035,quantile(local,0.6)*1.5+0.015);
    if(novelty[i]>threshold && novelty[i]>=novelty[i-1] && novelty[i]>=novelty[i+1] && i-last>=18 && rms[i]>peak*0.04) {
      onsets.push({time:(i*hop+hop/2)/sampleRate,strength:clamp(novelty[i]/fluxPeak),bass:clamp(low[i]/peak)});last=i;
    }
  }
  const duration=samples.length/sampleRate, fps=sampleRate/hop;
  let best={score:0,lag:0}, candidates=[];
  for(let lag=Math.round(fps*60/180);lag<=Math.round(fps*60/65);lag++) {
    let dot=0,a=0,b=0;
    for(let i=lag;i<count;i++) { dot+=novelty[i]*novelty[i-lag];a+=novelty[i]**2;b+=novelty[i-lag]**2; }
    const corr=dot/Math.max(1e-9,Math.sqrt(a*b));
    const bpm=60*fps/lag;
    // Weak central-tempo preference resolves half/double ambiguity without forcing a tempo.
    const score=corr*(0.9+0.1*Math.exp(-(((bpm-112)/45)**2)));
    candidates.push({lag,score,corr});if(score>best.score)best={lag,score,corr};
  }
  let period=best.lag/fps,phase=0,phaseScore=0;
  if(period>0) {
    // Refine the lag using measured onset intervals near the candidate period.
    const intervals=[];
    for(let i=0;i<onsets.length;i++)for(let j=i+1;j<Math.min(i+5,onsets.length);j++) {
      const d=onsets[j].time-onsets[i].time;
      if(Math.abs(d-period)<period*0.08)intervals.push(d);
    }
    if(intervals.length>3)period=mean(intervals);
    for(let offset=0;offset<period;offset+=1/fps) {
      let score=0;
      for(const o of onsets){const d=Math.abs((o.time-offset)/period-Math.round((o.time-offset)/period))*period;score+=o.strength*Math.exp(-0.5*(d/0.035)**2);}
      if(score>phaseScore){phaseScore=score;phase=offset;}
    }
  }
  const support=phaseScore/Math.max(1e-9,onsets.reduce((s,o)=>s+o.strength,0));
  const confidence=clamp((best.corr||0)*0.6+support*0.4);
  const rhythmic=onsets.length>=5 && duration>=3 && peak>0.002 && confidence>=0.35;
  const beats=[];
  if(rhythmic)for(let t=phase;t<duration;t+=period) {
    const near=onsets.filter(o=>Math.abs(o.time-t)<Math.min(0.1,period*0.2)).sort((a,b)=>Math.abs(a.time-t)-Math.abs(b.time-t))[0];
    beats.push({ time:near?.time??t, strength:near?.strength||0.25, bass:near?.bass||0 });
    if(near)t+=(near.time-t)*0.25;
  }
  let downbeat=0,downScore=-1;
  for(let p=0;p<4;p++){const group=beats.filter((_,i)=>i%4===p);const s=mean(group.map(b=>b.bass+b.strength*0.3));if(s>downScore){downScore=s;downbeat=p;}}
  const energy=Array.from(rms,x=>clamp(x/peak));
  const barEnergy=Array.from({length:Math.ceil(beats.length/4)},(_,bar)=>{
    const t0=beats[Math.min(beats.length-1,bar*4+downbeat)]?.time||0,t1=beats[Math.min(beats.length-1,(bar+1)*4+downbeat)]?.time||duration;
    return mean(energy.slice(Math.floor(t0*fps),Math.max(Math.floor(t0*fps)+1,Math.floor(t1*fps))));
  });
  return {elements:analyzeElements(samples,sampleRate),version:3,duration,hopSeconds:hop/sampleRate,bpm:rhythmic?60/period:null,period:rhythmic?period:null,confidence:rhythmic?confidence:Math.min(confidence,0.34),mode:rhythmic?'beat':onsets.length?'onset':'quiet',beats,onsets,downbeat,energy,barEnergy,low:Array.from(low,x=>clamp(x/peak)),high:Array.from(high,x=>clamp(x/peak)),waveform:Array.from({length:160},(_,i)=>quantile(rms.subarray(Math.floor(i*count/160),Math.max(1,Math.floor((i+1)*count/160))),0.8)/peak),window};
}

export function rhythmAt(analysis, time) {
  if(!analysis)return {index:-1,phase:0,position:0,pulse:0,energy:0,bass:0,high:0,strong:false,phrase:0};
  const events=analysis.mode==='beat'?analysis.beats:analysis.onsets;
  let lo=0,hi=events.length-1,index=-1;
  while(lo<=hi){const m=(lo+hi)>>1;if(events[m].time<=time){index=m;lo=m+1;}else hi=m-1;}
  const current=events[index],next=events[index+1];
  const period=next&&current?next.time-current.time:analysis.period||0.5;
  const phase=current?clamp((time-current.time)/period):0;
  const nearest=Math.min(current?Math.abs(time-current.time):Infinity,next?Math.abs(next.time-time):Infinity);
  const f=Math.max(0,Math.min(analysis.energy.length-1,Math.floor(time/analysis.hopSeconds)));
  return {index,phase,position:Math.max(0,index+phase),pulse:Math.exp(-nearest/0.08),energy:analysis.energy[f]||0,bass:analysis.low[f]||0,high:analysis.high[f]||0,strong:analysis.mode==='beat'&&index>=0&&(index-analysis.downbeat+4)%4===0,phrase:Math.floor(Math.max(0,index-analysis.downbeat)/16)};
}
