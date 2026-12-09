// Plan grounded ballet figures from actual phrase boundaries and low-band attacks.
export function planBallet(analysis) {
  const {phrases, bands, accents} = analysis.elements;
  const figures=[];
  let previousTurnEnd=-Infinity;
  for(const phrase of phrases) {
    const start=phrase.time, end=Math.min(phrase.end,analysis.duration-3.2);
    if(end-start<1.65 || start<(figures.at(-1)?.end??-1)+.18)continue;
    if(accents.some(a=>a.time+.95>start && a.time-.24<end))continue;
    const strong=bands.low.events.filter(e=>e.time>=start&&e.time<end&&e.strength>.65);
    const turning=start-previousTurnEnd>5 && strong.length>=3 && Math.abs(phrase.direction)>.42;
    let type;
    if(turning)type='turn';
    else if(phrase.strength>.50 && (phrase.direction<-.12 || strong.length<2))type='balance';
    else if(phrase.strength>.45 && phrase.direction>.24)type='cross';
    else continue;
    if(type==='turn')previousTurnEnd=end;
    figures.push({start,end,type,side:phrase.direction<0?-1:1});
  }
  return figures;
}
const ease=x=>x*x*(3-2*x);
const mix=(a,b,w)=>a+(b-a)*w;
export function applyBallet(pose,figures,time,reduced) {
  if(pose.ending||pose.accent)return;
  const f=figures?.find(f=>time>f.start && time<f.end);
  if(!f)return;
  const p=(time-f.start)/(f.end-f.start);
  const envelope=ease(Math.min(1,p/.27,(1-p)/.3));
  const gain=envelope*(reduced?.55:1), free=f.side>0?1:0;
  const leg=pose.feet[free], support=pose.feet[1-free];
  const turn=f.type==='turn', cross=f.type==='cross';
  if(turn) {
    // A complete rotation ends in the original orientation. Reduced motion
    // substitutes a small reversible shoulder turn.
    pose.yaw+=f.side*(reduced?.32*envelope:2*Math.PI*ease(Math.max(0,Math.min(1,(p-.13)/.74))));
  }
  leg.lift=mix(leg.lift,cross?.065:turn?.22:.29,gain);
  leg.al=mix(leg.al,cross?.24:turn?-.08:-.58,gain);
  leg.lat=mix(leg.lat,f.side*(cross?-.13:turn?.12:.24),gain);
  leg.bend=mix(leg.bend,turn?.9:.16,gain);
  support.lift*=1-gain;support.al=mix(support.al,.06,gain);
  pose.hipLat=mix(pose.hipLat,-f.side*.08,gain);
  pose.lean=mix(pose.lean,turn?.025:cross?.12:.24,gain);
  for(let i=0;i<2;i++){
    const h=pose.hands[i],el=pose.elbows[i],side=i?-1:1;
    h.lat=mix(h.lat,side*(turn?.18:cross?.39:.57),gain);
    h.lift=mix(h.lift,turn?.88:i===free?.76:.50,gain);
    el.lat=mix(el.lat,side*(turn?.28:.34),gain);
    el.lift=mix(el.lift,turn?.69:.54,gain);
  }
  pose.contact=pose.feet.map(foot=>foot.lift+pose.rise<.018);
  if(envelope>.3)pose.intent=turn?'收臂单足转身':cross?'交叉换刃滑行':'单脚燕式平衡';
}

// Critical damping preserves velocity at gesture boundaries without oscillation.
// Lower frequencies give the head and arms time to finish a gesture. The
// planted foot and take-off height respond faster to keep contact legible.
export function carryBallet(previous, target, speeds, dt) {
  function follow(id,from,to,rate) {
    const offset=from-to, v=speeds[id]||0, slope=v+rate*offset, decay=Math.exp(-rate*dt);
    speeds[id]=(v-rate*slope*dt)*decay;
    return to+(offset+slope*dt)*decay;
  }
  target.yaw-=2*Math.PI*Math.round((target.yaw-previous.yaw)/(2*Math.PI));
  for(const [key,rate] of Object.entries({lean:9,hip:11,neck:9,head:8,hipLat:10,torsoLat:8,yaw:16,headYaw:7,kneesForward:12,rise:35})){
    target[key]=follow(key,previous[key]||0,target[key]||0,rate);
  }
  for(const part of ['feet','elbows','hands']){
    for(const [i,joint] of target[part].entries()){
      for(const key of Object.keys(joint)){
        const rate=part==='feet'?(key==='lift'?39:17):part==='elbows'?10:8.5;
        joint[key]=follow(part+i+key,previous[part]?.[i]?.[key]||0,joint[key],rate);
      }
    }
  }
  target.contact=target.feet.map(f=>f.lift+target.rise<.018);
  return target;
}
