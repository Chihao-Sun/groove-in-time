// Event ages come from the audible playhead. Seeking or playing backwards
// reconstructs the same flybys without replaying a queue of old beats.
export function sampleFlight(analysis, time, elements) {
  const events = analysis?.elements.bands.low.events;
  let impact = 0, pressure = 0;
  const flybys = [];
  for (let i = elements.stepIndex; events && i >= 0; i--) {
    const hit = events[i], age = time - hit.time;
    if (age > 2.5) break;
    const strength = Math.min(1, Math.max(0, (hit.strength - .39) / .61));
    if (age < 0 || !strength) continue;
    const attack = 1 - Math.exp(-age / .043);
    pressure += strength * attack * Math.exp(-age / .78);
    impact += strength * attack * Math.exp(-age / .21);
    if (age < .83 && strength > .18) flybys.push({id:i, age, strength});
  }
  const drive = Math.min(1, pressure * .63);
  return {drive, impact:Math.min(1,impact), flybys,
    speed:.13 + drive*2.05 + Math.min(1,elements.low)*.26,
    mist:.16 + drive*2.4 + (elements.sustain || 0)*.36};
}

// A slender train of light crosses the character's plane on each strong
// onset. The offset leaves a clear corridor around her silhouette.
export function drawFlybys(g,x,y,u,flight) {
  g.save();
  g.globalCompositeOperation='lighter';
  g.lineCap='round';
  for(const {id,age,strength} of flight.flybys) {
    const p=age/.83, fade=Math.min(1,age/.07,(.83-age)/.26);
    const count=strength>.78?2:1;
    for(let j=0;j<count;j++){
      const seed=id*2.399963+j*1.618;
      const side=id%2 ? 1 : -1;
      const dx=side*(.84+.13*Math.cos(seed));
      const dy=-.22+.16*Math.sin(seed);
      const reach=(.7+p*1.4+p*p*(2.6+strength*1.3))*u;
      const px=x+dx*reach, py=y+dy*reach+(.38*Math.sin(seed*2.3)-.16)*u;
      const length=u*(.04+p*(.52+.74*strength));
      const tail=g.createLinearGradient(px-dx*length,py-dy*length,px,py);
      tail.addColorStop(0,'rgba(154,157,248,0)');
      tail.addColorStop(.72,j%2?'#b0b6ff':'#9ecff2');
      tail.addColorStop(1,'#fff0e3');
      g.globalAlpha=fade*(.28+.46*strength);g.strokeStyle=tail;
      g.lineWidth=Math.max(.85,u*(.022+.019*p));
      g.beginPath();g.moveTo(px-dx*length,py-dy*length);g.quadraticCurveTo(px-dx*length*.5,py-dy*length*.5-u*.018,px,py);g.stroke();
    }
  }
  g.restore();
}
