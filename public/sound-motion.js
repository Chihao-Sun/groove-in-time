// Sound events, not a rotating animation playlist. All coordinates share source time.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const q=(a,p)=>{const s=Array.from(a).sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(s.length*p))]||0;};
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
function fft(re,im){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];}}
  for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);
    for(let i=0;i<n;i+=len){let r=1,v=0;for(let j=0;j<len/2;j++){const k=i+j,l=k+len/2,tr=r*re[l]-v*im[l],ti=r*im[l]+v*re[l];re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;const nr=r*wr-v*wi;v=r*wi+v*wr;r=nr;}}
  }
}
export function analyzeElements(samples,sr){
  const size=2**Math.round(Math.log2(sr*0.064)),hop=Math.max(1,Math.round(sr*.01)),count=Math.ceil(samples.length/hop);
  const names=['low','body','air'],bands=Object.fromEntries(names.map(n=>[n,{energy:new Float32Array(count),flux:new Float32Array(count),events:[]}]));
  const re=new Float64Array(size),im=new Float64Array(size),prev=new Float64Array(size/2),window=Float64Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
  const centroid=new Float32Array(count),total=new Float32Array(count);
  for(let f=0;f<count;f++){
    const start=f*hop-size/2;re.fill(0);im.fill(0);
    for(let j=0;j<size;j++)re[j]=(samples[start+j]||0)*window[j];fft(re,im);
    let sum=0,weighted=0;
    for(let k=2;k<size/2;k++){
      const hz=k*sr/size,mag=Math.hypot(re[k],im[k])/size;
      const band=hz<180?bands.low:hz<2200?bands.body:bands.air;
      band.energy[f]+=mag*mag;band.flux[f]+=Math.max(0,mag-prev[k]);prev[k]=mag;
      sum+=mag;weighted+=mag*hz;
    }
    centroid[f]=sum?weighted/sum:0;
    for(const name of names){bands[name].energy[f]=Math.sqrt(bands[name].energy[f]);total[f]+=bands[name].energy[f]**2;}
    total[f]=Math.sqrt(total[f]);
  }
  const wholePeak=q(total,.97),floor=Math.max(.00012,wholePeak*.018);
  for(const name of names){
    const b=bands[name],peak=q(b.energy,.97),fluxScale=Math.max(q(b.flux,.97),.00001);
    // Do not normalize nonexistent high bands into apparent hats.
    const audible=peak>Math.max(floor,wholePeak*.075),spacing=name==='low'?.23:name==='body'?.16:.085;
    for(let f=3;f<count-3;f++){
      const local=b.flux.subarray(Math.max(0,f-55),Math.min(count,f+56)),threshold=Math.max(fluxScale*.16,q(local,.65)*1.8);
      if(!audible||b.energy[f]<Math.max(floor,total[f]*.11,peak*.11)||b.flux[f]<threshold)continue;
      if(b.flux[f]<b.flux[f-1]||b.flux[f]<b.flux[f+1])continue;
      const event={time:Math.max(0,f*hop/sr),strength:clamp(b.flux[f]/fluxScale),novelty:b.flux[f]/Math.max(.00001,q(local,.90)),energy:clamp(b.energy[f]/peak)};
      const last=b.events.at(-1);
      if(last&&event.time-last.time<spacing){if(event.strength>last.strength)b.events[b.events.length-1]=event;}else b.events.push(event);
    }
    const raw=Array.from(b.energy);let fast=0,slow=0;
    b.energy=raw.map(v=>{const x=audible?clamp(v/Math.max(peak,.00001)):0;fast+=(x-fast)*(x>fast?.45:.12);return fast;});
    b.sustain=raw.map(v=>{const x=audible?clamp(v/Math.max(peak,.00001)):0;slow+=(x-slow)*.035;return slow;});
    delete b.flux;
  }
  // A jump needs a locally exceptional compound accent, never a bar number.
  const accents=[];
  for(let index=0;index<bands.low.events.length;index++){
    const e=bands.low.events[index],prior=bands.low.events.slice(0,index).filter(p=>e.time-p.time<6);
    const body=bands.body.events.find(b=>Math.abs(b.time-e.time)<.065),air=bands.air.events.find(b=>Math.abs(b.time-e.time)<.065);
    const f=Math.round(e.time*sr/hop),before=bands.low.sustain[Math.max(0,f-65)]||0,after=bands.low.sustain[Math.min(count-1,f+15)]||0;
    const exceptional=!prior.length||e.novelty>Math.max(...prior.map(p=>p.novelty))*1.4;
    if(exceptional&&e.strength>.8&&e.novelty>1.45&&body?.strength>.6&&air?.strength>.48&&after-before>.12&&(!accents.length||e.time-accents.at(-1).time>2.5))accents.push({time:e.time,strength:e.strength});
  }
  return {version:4,sampleRate:sr,hopSeconds:hop/sr,bands,centroid:Array.from(centroid),accents,phrases:phraseGestures(bands.body.sustain,Array.from(centroid),hop/sr,'accompaniment')};
}
function at(events,t){let l=0,h=events.length-1,i=-1;while(l<=h){const m=(l+h)>>1;if(events[m].time<=t){i=m;l=m+1;}else h=m-1;}return {index:i,event:events[i],next:events[i+1]};}
function pulse(events,t,release){const a=at(events,t),age=a.event?t-a.event.time:Infinity;return {...a,age,value:age<release*6?a.event.strength*smooth(age/.035)*Math.exp(-age/release):0};}
function interp(a,x){const f=Math.floor(x),k=x-f;return (a[f]||0)*(1-k)+(a[f+1]??a[f]??0)*k;}
// Gesture windows come from audible phrases and swells, never a metronome or
// a shuffled move list. The same source position always yields the same pose.
export function phraseGestures(energy,centroid,hop,kind='voice'){
  const curve=[];let level=0;for(const x of energy){level+=(x-level)*(1-Math.exp(-hop/.14));curve.push(level);}
  const windows=[];
  if(kind==='voice'){
    const floor=Math.max(.12,q(curve,.85)*.28);let start=-1,last=-1;
    for(let i=0;i<=curve.length;i++){
      if(i<curve.length&&curve[i]>floor){if(start<0)start=i;last=i;}
      if(start>=0&&(i===curve.length||(i-last)*hop>.48)){
        if((last-start)*hop>.45)windows.push([Math.max(0,start-Math.round(.2/hop)),Math.min(curve.length-1,last+Math.round(.4/hop))]);start=-1;
      }
    }
  }else{
    const radius=Math.round(1.6/hop);let last=-radius;
    for(let i=radius;i<curve.length-radius;i++){
      if((i-last)*hop<1.5||curve[i]<.12||curve[i]<curve[i-1]||curve[i]<curve[i+1])continue;
      let left=i,right=i;for(let j=i-radius;j<i;j++)if(curve[j]<curve[left])left=j;
      for(let j=i+1;j<=i+radius;j++)if(curve[j]<curve[right])right=j;
      if(curve[i]-Math.max(curve[left],curve[right])<.065)continue;
      windows.push([left,right]);last=i;
    }
  }
  return windows.map(([a,b])=>{
    const mid=(a+b)>>1,mean=arr=>arr.reduce((s,v)=>s+v,0)/Math.max(1,arr.length),bright=clamp((mean(centroid.slice(a,b+1))-300)/2600);
    const slope=(mean(centroid.slice(mid,b+1))-mean(centroid.slice(a,mid+1)))/1100;
    const padding=Math.max(0,(2.6-(b-a)*hop)/2);
    return {time:Math.max(0,a*hop-padding),end:b*hop+padding,releaseAt:b*hop,kind,strength:curve.slice(a,b+1).reduce((m,x)=>Math.max(m,x),0),brightness:bright,direction:Math.tanh(slope*2)+(bright-.42)*.7};
  });
}
export function elementsAt(analysis,t){
  const a=analysis?.elements;if(!a)return {low:0,body:0,air:0,lowHit:0,bodyHit:0,airHit:0,sustain:0,brightness:0,stepIndex:-1,stepAge:99,nextStep:null,accent:null};
  const f=clamp(t/a.hopSeconds,0,a.centroid.length-1),lp=pulse(a.bands.low.events,t,.105),bp=pulse(a.bands.body.events,t,.085),hp=pulse(a.bands.air.events,t,.055);
  const ac=at(a.accents,t+.16).event;
  return {presence:a.presence?interp(a.presence,f):interp(a.bands.body.sustain,f)+interp(a.bands.low.sustain,f),low:interp(a.bands.low.energy,f),body:interp(a.bands.body.energy,f),air:interp(a.bands.air.energy,f),bass:interp(a.bass||a.bands.low.sustain,f),voice:a.voice?interp(a.voice,f):0,lowHit:lp.value,bodyHit:bp.value,airHit:hp.value,sustain:interp(a.bands.body.sustain,f),brightness:clamp((interp(a.centroid,f)-300)/2600),stepIndex:lp.index,stepAge:lp.age,nextStep:lp.next,bodyIndex:bp.index,airIndex:hp.index,accent:ac&&t-ac.time<.84?ac:null};
}

export function moodAt(analysis,t){
  const a=analysis?.mood;if(!a?.segments?.length)return {label:'随声音舒展',arousal:.5,warmth:.5,tension:0,estimated:false};
  const segments=a.segments,position=clamp(t/8,0,segments.length-1),i=Math.floor(position),k=smooth(position-i),from=segments[i].scores,to=segments[i+1]?.scores||from;
  const scores=from.map((v,j)=>v+(to[j]-v)*k),order=scores.map((v,j)=>({v,j})).sort((a,b)=>b.v-a.v);
  return {label:order[0].v-order[1].v>.06?a.labels[order[0].j]:'混合情绪',arousal:clamp(scores[2]*.7+scores[4]+scores[5]*.8),warmth:clamp(scores[1]+scores[0]*.5),tension:clamp(scores[5]+scores[3]*.3),estimated:true,scores};
}

// Conservative, inspectable Chinese intent rules. Negated phrases are excluded.
export function lyricIntent(text=''){
  const clauses=text.split(/[，。！？；,;!？\n]/),matches=[];
  const rules=[['spin',/旋转|转圈|盘旋/],['jump',/跳跃|跃起|跳起|飞翔|飞起来|腾空/],['reach',/抓住.*手|牵.*手|伸.*手/],['hold',/十指紧扣|相拥|拥抱/],['heart',/心动/],['gaze',/相望|凝望|望着/],['release',/放空|放纵|自由/],['sink',/下沉|沉下|坠落|低头/],['still',/等待|静止|停下/]];
  for(const clause of clauses)for(const [action,rx]of rules){const m=rx.exec(clause);if(m&&!/(?:不|别|勿|未|没有|不要|不再)[^，。！？；]{0,5}$/.test(clause.slice(0,m.index)))matches.push(action);}
  return [...new Set(matches)];
}
export function parseLRC(text){
  if(text.length>200000)throw Error('歌词文件过大');let offset=Number(/\[offset:([+-]?\d+)\]/i.exec(text)?.[1]||0)/1000;
  const lines=[];for(const line of text.split(/\r?\n/)){const stamps=[...line.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)],words=line.replace(/\[[^\]]*\]/g,'').trim();if(!words)continue;
    for(const m of stamps){const time=Number(m[1])*60+Number(m[2])+offset;if(Number(m[2])<60&&time>=0)lines.push({time,text:words,intents:lyricIntent(words)});}}
  lines.sort((a,b)=>a.time-b.time);if(!lines.length)throw Error('需要带 [分:秒] 时间的 LRC 歌词');return lines.slice(0,3000);
}
export function lyricAt(lines,t){const a=at(lines||[],t);return a.event&&t<Math.min(a.event.end??a.event.time+8,a.next?.time??Infinity)?a.event:null;}

export function soundPoseAt(analysis,t,{reduced=false,lyric=null}={}){
  const e=elementsAt(analysis,t),mood=moodAt(analysis,t),gain=reduced?.25:1,hit=e.lowHit*gain,snap=e.bodyHit*gain,tick=e.airHit*gain;
  const side=e.stepIndex%2===0?-1:1,shift=side*.085*Math.exp(-e.stepAge/.26)*gain;
  // Feet move only around detected low-band attacks. There is no synthetic gait clock.
  const feet=[-1,1].map((s,i)=>({al:.03,lat:s*.09,lift:0,bend:.7+hit*.55,toe:i===(e.airIndex%2+2)%2?tick*.07:0}));
  if(e.stepIndex>=0){for(let foot=0;foot<2;foot++){
    const index=e.stepIndex-((e.stepIndex-foot+2)%2),event=analysis.elements.bands.low.events[index];if(!event)continue;
    const age=t-event.time,shape=smooth(age/.035)*Math.exp(-age/.25);
    feet[foot].al+=(.08-.30*(1-Math.exp(-age/.08)))*Math.exp(-age/.30)*gain;feet[foot].lat+=(foot?1:-1)*.16*shape*event.strength*gain;
  }}
  if(e.nextStep){const until=e.nextStep.time-t,near=until>0&&until<.13,prep=near?Math.sin(Math.PI*until/.13):0,i=(e.stepIndex+1)%2;feet[i].lift=.13*prep*gain;if(near)feet[i].al+=.08*(1-until/.13)*gain;}
  const sustain=e.sustain*gain,open=sustain*(.16+.38*e.brightness)*(1-.18*mood.warmth+.15*mood.arousal),roll=(e.brightness-.35)*sustain*.12;
  const hands=[{al:.10+.18*snap,lat:.24+open+tick*.13,lift:.38+open*.6+tick*.23},{al:.05-.18*snap,lat:-.22-open,lift:.38+open*.45+snap*.16}];
  const elbows=[{al:.02+.26*snap,lat:.19+open*.6,lift:.38+snap*.16},{al:-.04-.14*snap,lat:-.18-open*.5,lift:.35+tick*.16}];
  let spec={lean:.08+hit*.19-sustain*.035+mood.tension*.025,hip:.40-hit*.105-e.bass*.025,neck:.66-hit*.12+snap*.03-e.bass*.025,head:.86-hit*.115-snap*.045-e.voice*.028,hipLat:shift,torsoLat:shift+roll,yaw:side*snap*.18,headYaw:side*tick*.24,kneesForward:.5+hit*.45,feet,hands,elbows,rise:0,contact:[true,true],intent:'声音滑行',elements:e,mood};
  // Soft phrases blend weight transfer, sliding crossovers, shoulder/arm arcs,
  // and brief release balances. Raised-cosine envelopes collect both feet
  // between phrases; a drum's preparation retains priority.
  const since=e.stepIndex>=0?e.stepAge:t,until=e.nextStep?e.nextStep.time-t:99;
  const coast=smooth((since-1.1)/.9)*smooth((until-.16)/.6)*smooth(e.presence/.05)*gain;
  if(coast>.001){let flow=0,cross=0,arc=0,balance=0,twist=0,frontLeg=0;const balances=[0,0];
    for(const phrase of analysis.elements.phrases||[]){
      const span=phrase.end-phrase.time,p=(t-phrase.time)/span;if(p<=0||p>=1)continue;
      const envelope=Math.sin(Math.PI*p)**2*phrase.strength,dir=phrase.direction>=0?1:-1;
      flow+=Math.sin(2*Math.PI*p)*envelope*(.45+Math.abs(phrase.direction));
      cross+=dir*envelope*(phrase.kind==='voice'?.32+.35*phrase.brightness:.12);
      arc+=envelope*(phrase.kind==='voice'?.4:.7);twist+=phrase.direction*envelope;
      // A broad accompaniment swell can unfold the collected front-leg pose.
      // Vocal presence gradually gives the body back to the singer's phrase.
      if(phrase.kind==='accompaniment')frontLeg=Math.max(frontLeg,Math.sin(Math.PI*p)**2*smooth((phrase.strength-.55)/.25));
      // At most a short release, not a whole phrase balanced on one skate.
      const release=(t-((phrase.releaseAt??phrase.end)-.85))/.85;
      if(phrase.kind==='voice'&&phrase.strength>.65&&release>0&&release<1){const lift=Math.sin(Math.PI*release)**2*phrase.strength;balances[dir>0?1:0]+=lift;balance=Math.max(balance,lift);}
    }
    flow=Math.tanh(flow);cross=Math.tanh(cross);arc=Math.tanh(arc);twist=Math.tanh(twist);
    feet.forEach((f,i)=>{const s=i?1:-1;f.al+=(s*flow*.11-.05*arc)*coast;f.lat+=(-s*Math.abs(cross)*.24+flow*.035)*coast;f.bend+=(.12*arc+s*.12*flow)*coast;});
    feet.forEach((f,i)=>{f.al-=.16*clamp(balances[i])*coast;f.lift+=.11*clamp(balances[i])*coast;f.bend-=.10*clamp(balances[1-i])*coast;});
    spec.hip+=.018*arc*coast;spec.neck+=.025*arc*coast;spec.hipLat+=flow*.065*coast;spec.torsoLat+=(flow*.04+twist*.025)*coast;
    spec.yaw+=twist*.34*coast;spec.headYaw+=twist*.16*coast;
    hands.forEach((h,i)=>{const s=i?-1:1;h.lat+=s*(.16*arc+.06*Math.abs(flow))*coast;h.al+=(s*twist*.13+arc*.09)*coast;h.lift+=(arc*.12+s*flow*.045)*coast;elbows[i].lift+=arc*.08*coast;});
    spec.flow={weight:flow,cross,arc,balance,coast};spec.intent=balance>.3?'短暂单脚平衡':Math.abs(cross)>.25?'轻交叉滑步':arc>.25?'转肩舒展':'双脚轻滑';
    const turn=at(analysis?.elements?.glideTurns||[],t).event;
    if(turn){spec.yaw+=Math.PI*smooth((t-turn.time)/2.4)*coast;if(t-turn.time<2.4)spec.intent='缓慢转身滑行';}
    const frame=clamp(t/analysis.elements.hopSeconds,0,analysis.elements.centroid.length-1),vocal=interp(analysis.elements.voicePresence||analysis.elements.voiceSustain||analysis.elements.voice||[],frame);
    const k=frontLeg*coast*(1-smooth((vocal-.12)/.36));
    if(k>.001){
      const blend=(from,to)=>from+(to-from)*k;
      for(const [key,value]of Object.entries({lean:.04,hip:.24,neck:.38,head:.56,kneesForward:1}))spec[key]=blend(spec[key],value);
      // Keep the current facing direction; do not manufacture a half-turn.
      const targets=[{al:.02,lat:.03,lift:0,bend:1},{al:-.42,lat:-.07,lift:.04,bend:.2}];
      feet.forEach((f,i)=>{for(const key of Object.keys(targets[i]))f[key]=blend(f[key],targets[i][key]);});
      const arms=[{al:.16,lat:.34,lift:.72},{al:.1,lat:-.12,lift:.32}];
      hands.forEach((h,i)=>{for(const key of Object.keys(arms[i]))h[key]=blend(h[key],arms[i][key]);});
      spec.flow.frontLeg=k;if(k>.35)spec.intent='前抬腿低滑';
    }
  }
  const intents=lyric?.intents||[],age=lyric?t-lyric.time:99,semanticActive=!!lyric&&t<(lyric.end??lyric.time+2);
  // Timed intent stages are short gestures, anchored once to that phrase's real onset.
  if(age<1.35&&intents.includes('reach')){const k=Math.sin(Math.PI*clamp(age/1.35));hands[0]={al:.5*k,lat:.22+.2*k,lift:.4+.25*k};spec.intent='伸手邀请';}
  if(semanticActive&&intents.includes('hold')){hands[0]={al:.22,lat:.02,lift:.49};hands[1]={al:.22,lat:-.02,lift:.49};spec.intent='双手相合';}
  if(semanticActive&&intents.includes('heart')){hands[0]={al:.19,lat:.03,lift:.59};hands[1]={al:.19,lat:-.08,lift:.52};spec.intent='手放心口';}
  if(semanticActive&&intents.includes('gaze')){spec.headYaw=.55*smooth(age/.25);spec.intent='抬头相望';}
  if(semanticActive&&intents.includes('release')){hands[0].lat+=.18;hands[1].lat-=.18;spec.intent='舒展放空';}
  if(semanticActive&&intents.includes('sink')){spec.hip-=.10;spec.neck-=.12;spec.head-=.12;spec.intent='屈膝沉下';}
  if(semanticActive&&intents.includes('still')){feet.forEach(f=>{f.al=.03;f.lift=0;});spec.intent='收住动作';}
  let accent=e.accent;
  const jumpAt=lyric?.jumpAt??(lyric?.time||0)+.16;
  if(lyric)accent=null; // A known vocal gesture is not interrupted by a compound-accent trick.
  if(!reduced&&(intents.includes('spin')||intents.includes('jump'))){
    if(t<jumpAt-.16){spec.yaw=-.35*smooth(age/.6);spec.intent='旋转蓄力';}
    else if(t<jumpAt+.84)accent={time:jumpAt,strength:1,semantic:true,spin:intents.includes('spin')};
  }
  if(!reduced&&accent){
    const d=t-accent.time,flight=clamp(d/.62),height=d>=0&&d<.62?Math.sin(Math.PI*flight)*.62:0,prep=d<0?smooth((d+.16)/.16):d>.62?Math.exp(-(d-.62)/.07):0;
    spec.hip-=prep*.14;spec.neck-=prep*.17;spec.head-=prep*.17;spec.rise=height;
    spec.yaw=(accent.semantic&&!accent.spin?0:Math.PI*2*smooth(flight));spec.intent=height>.02?'腾空旋转':d<0?'蓄力起跳':'落地缓冲';
    feet.forEach((f,i)=>{f.al=-.05;f.lat=(i?1:-1)*(.08+.09*(1-flight));f.lift=height>.02?.08*Math.sin(Math.PI*flight):0;});
    hands[0]={al:.03,lat:.28+height*.3,lift:.55};hands[1]={al:.03,lat:-.28-height*.3,lift:.55};
    spec.accent=accent;
  }else if(!intents.length&&hit>.28)spec.intent='低频落脚';else if(!intents.length&&snap>.3)spec.intent='肩肘切拍';else if(!intents.length&&tick>.35)spec.intent='高频点腕';
  spec.hands=hands;
  const duration=analysis?.duration||analysis?.elements?.duration,span=Math.min(3.2,(duration||0)*.20);
  if(duration&&span>0&&t>duration-span){
    const progress=clamp((t-duration+span)/span),collect=smooth(progress/.35),bow=Math.sin(Math.PI*clamp((progress-.38)/.48)),salute=smooth((progress-.78)/.20);
    spec.ending=true;spec.intent=progress<.35?'收腿减速':progress<.78?'转身致意':'谢幕定格';
    spec.rise*=1-collect;spec.yaw=spec.yaw*(1-collect)+Math.PI*.35*collect;
    spec.hip=spec.hip*(1-collect)+(.42-.04*bow)*collect;spec.neck=spec.neck*(1-collect)+(.67-.12*bow)*collect;spec.head=spec.head*(1-collect)+(.87-.17*bow)*collect;spec.lean=spec.lean*(1-collect)+(.06+.28*bow)*collect;
    feet.forEach((f,i)=>{for(const [k,v]of Object.entries({al:.02,lat:(i?1:-1)*.075,lift:0,bend:.5}))f[k]=f[k]*(1-collect)+v*collect;});
    hands[0]={al:.08,lat:.22+.15*salute,lift:.36+.38*salute};hands[1]={al:.08,lat:-.22,lift:.36};
    spec.hipLat*=1-collect;spec.torsoLat*=1-collect;spec.headYaw*=1-collect;
  }
  spec.contact=feet.map(f=>f.lift+spec.rise<.018);return spec;
}
