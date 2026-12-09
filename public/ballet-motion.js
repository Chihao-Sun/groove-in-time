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
  // Soften the standing knee and lift the chest between featured figures.
  const lift = reduced ? .5 : 1;
  pose.hip += .035*lift;
  pose.neck += .072*lift;
  pose.head += .09*lift;
  pose.lean *= .78;
  pose.kneesForward *= .80;
  for (let i=0; i<2; i++) {
    const side=i ? -1 : 1;
    pose.hands[i].lat += side*.09*lift;
    pose.elbows[i].lat += side*.055*lift;
    pose.elbows[i].lift += .065*lift;
  }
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
  // Travel over the planted skate. The sternum follows the pelvis while the
  // eyes follow the leading arm. A turn gathers the arms in front of the ribs.
  pose.hipLat=mix(pose.hipLat,support.lat*.83,gain);
  pose.torsoLat=mix(pose.torsoLat,support.lat*.68,gain);
  pose.lean=mix(pose.lean,turn?.025:cross?.095:.20,gain);
  pose.neck=mix(pose.neck,turn?.79:.755,gain);
  pose.head=mix(pose.head,turn?.995:.962,gain);
  pose.headYaw+=f.side*(turn?.10:.23)*gain;
  support.bend=mix(support.bend,cross?.54:.26,gain);
  const gather=turn ? Math.sin(Math.PI*p)**2 : 0;
  for(let i=0;i<2;i++){
    const h=pose.hands[i],el=pose.elbows[i],side=i?-1:1;
    const balance=f.type==='balance';
    const leading=balance ? side!==f.side : side===f.side;
    const reach=leading ? (balance ? .52 : .34) : -.15;
    const span=balance && leading ? .29 : (cross ? .52 : .55);
    h.al=mix(h.al,mix(reach,.32,gather),gain);
    h.lat=mix(h.lat,side*mix(span,.13,gather),gain);
    h.lift=mix(h.lift,mix(leading?.82:.62,.64,gather),gain);
    el.al=mix(el.al,mix(reach*.43,.16,gather),gain);
    el.lat=mix(el.lat,side*mix(.11+(span-.11)*.55,.27,gather),gain);
    el.lift=mix(el.lift,mix(leading?.76:.69,.60,gather),gain);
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
