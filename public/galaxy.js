import {orbitEllipse,roll} from './orbit-camera.js';
// Side D keeps the same projected grooves and playback clock as the turntable.
export const galaxyTheme = {
  id: 'galaxy', name: '星云', record: '#201d49', groove: '#7776b7',
  label: '#262346', labelInk: '#f4eaff', trail: '#93f3ff', trailDeep: '#ca9bfa', trailInk: '#14122f'
};

function loadPlate(file) {
  const image = new Image();
  image.src = new URL(file, import.meta.url).href;
  return image;
}
const clouds = loadPlate('./goodbye-nebula.webp');
const planet = loadPlate('./goodbye-planet.webp');
let seed = 35619;
function random() {
  seed = seed * 16807 % 2147483647;
  return seed / 2147483647;
}
const tau = Math.PI * 2;
const stars = Array.from({length: 590}, () => ({
  x: random(), y: random(), depth: random(), size: random() ** 4,
  tone: ['#dad9ff','#fbefe3','#a6dfff','#eecefc'][Math.floor(random()*4)]
}));

export function drawSky(g, width, height, time, mist) {
  g.fillStyle = '#090b23';
  g.fillRect(0,0,width,height);
  const t = time;
  if (clouds.complete && clouds.naturalWidth) {
    const scale = Math.max(width/clouds.width,height/clouds.height)*1.09;
    const w = clouds.width*scale, h = clouds.height*scale;
    g.drawImage(clouds,(width-w)/2 + Math.sin(mist*.095)*width*.026,
      (height-h)/2 + Math.sin(mist*.074)*height*.023,w,h);
  }
  // Nearer particles travel faster from a common vanishing point. Crossfade
  // the depth wrap so a star cannot pop on at the horizon.
  const span = Math.max(width,height*.83);
  for (const star of stars) {
    const phase = (star.depth + t*.065)%1;
    const distance = .1 + phase**1.8 * 1.85;
    const dx = (star.x-.5)*span*1.7, dy = (star.y-.5)*height*1.8;
    const x = width*.62 + dx*distance, y = height*.36 + dy*distance;
    if(x < -5 || y < -5 || x > width+5 || y > height+5) continue;
    g.globalAlpha = (.42+.57*phase)*Math.min(1,phase*12,(1-phase)*18);
    g.fillStyle = star.tone;
    const r = .38 + phase*(.54+star.size*1.22);
    g.beginPath(); g.arc(x,y,r,0,tau); g.fill();
    if(star.size>.85 && phase>.38) {
      g.globalAlpha *= .65;
      g.beginPath();g.moveTo(x,y-r*3.9);g.lineTo(x+r*.4,y-r*.4);
      g.lineTo(x+r*2.7,y);g.lineTo(x+r*.4,y+r*.4);g.lineTo(x,y+r*3.9);
      g.lineTo(x-r*.4,y+r*.4);g.lineTo(x-r*2.7,y);g.lineTo(x-r*.4,y-r*.4);
      g.closePath();g.fill();
    }
  }
  g.globalAlpha=1;
}

export function drawPlanet(g,x,y,r,halo=true) {
  if(halo) {
  const glow=g.createRadialGradient(x,y,r*.7,x,y,r*1.55);
  glow.addColorStop(0,'rgba(192,145,255,.34)');glow.addColorStop(.66,'rgba(143,108,220,.12)');glow.addColorStop(1,'rgba(111,91,198,0)');
  g.fillStyle=glow;g.fillRect(x-r*1.55,y-r*1.55,r*3.1,r*3.1);
  }
  if(planet.complete && planet.naturalWidth)g.drawImage(planet,x-r,y-r,r*2,r*2);
  else {g.beginPath();g.fillStyle='#79608c';g.arc(x,y,r,0,tau);g.fill();}
}

// Soft radial falloffs are cached, while a handful of angular dust lanes
// drift at different speeds above them. Coordinates are in units of ring radius.
const lanes=[
  [.419,.055,'194,181,211',.22],[.476,.032,'225,217,223',.43],
  [.58,.105,'158,176,214',.40],[.655,.044,'222,224,240',.54],
  [.721,.079,'217,193,194',.35],[.773,.039,'243,229,220',.60],
  [.836,.067,'181,197,223',.30],[.905,.040,'201,212,235',.33],
  [.954,.065,'165,178,218',.13]
];
export function paintOrbit(g,s) {
  g.save();g.scale(s,s);g.rotate(roll);
  for(const [r,width,rgb,opacity] of lanes){
    const e=orbitEllipse(r),outer=1+width/r;
    g.save();g.translate(0,e.y);g.scale(e.rx,e.ry);
    const fade=g.createRadialGradient(0,0,1-width/r,0,0,outer);
    for(const [offset,alpha] of [[0,0],[.20,.15],[.42,.85],[.57,1],[.71,.71],[.9,.10],[1,0]]){
      fade.addColorStop(offset,'rgba('+rgb+','+alpha*opacity+')');
    }
    g.fillStyle=fade;g.fillRect(-outer,-outer,2*outer,2*outer);g.restore();
  }
  // Reflected light picks out three rims on the near half of the ring.
  for (const radius of [.478,.66,.788]) {
    const e = orbitEllipse(radius);
    const light = g.createLinearGradient(0,e.y-e.ry,0,e.y+e.ry);
    light.addColorStop(0,'rgba(231,233,249,.04)');
    light.addColorStop(.5,'rgba(231,233,249,.11)');
    light.addColorStop(1,'rgba(246,241,244,.36)');
    g.strokeStyle = light;
    g.lineWidth = Math.max(1.3/s,.003);
    g.beginPath();g.ellipse(0,e.y,e.rx,e.ry,0,0,tau);g.stroke();
  }
  // Sparse ice strata with different widths and spacing, tapering into mist.
  for(let i=0;i<39;i++){
    const t=(i+.34*Math.sin(i*2.7))/39, r=.408+t*.54;
    const e=orbitEllipse(r);
    g.beginPath();g.ellipse(0,e.y,e.rx,e.ry,0,0,tau);
    g.lineWidth=Math.max(.9/s,.0014+.0018*(.5+.5*Math.cos(i*3.3)));
    g.strokeStyle='rgba(233,224,232,'+(.045+.10*(.5+.5*Math.sin(i*1.91)))+')';
    g.stroke();
  }
  g.restore();
}

export function paintDriftingDust(g,r,phase,near) {
  g.save();g.rotate(roll);g.beginPath();
  g.rect(-1.1*r,near?0:-r,2.2*r,r);g.clip();g.lineCap='round';
  for(let i=0;i<30;i++){
    const rad=.48+(i*.137087 % .46),e=orbitEllipse(rad);
    const a=i*2.39996-phase*(1.28-.55*rad);
    const length=.13+.34*(.5+.5*Math.sin(i*4.8));
    const offset=Math.sin(a*.95+i)*r*.0025;
    const px=t=>Math.cos(t)*r*e.rx+offset,py=t=>(e.y+Math.sin(t)*e.ry)*r-offset;
    const grad=g.createLinearGradient(px(a),py(a),px(a+length),py(a+length));
    grad.addColorStop(0,'rgba(218,219,237,0)');grad.addColorStop(.48,'rgba(236,225,227,.38)');
    grad.addColorStop(1,'rgba(211,218,239,0)');
    g.strokeStyle=grad;g.lineWidth=Math.max(.9,r*(.0018+.0012*(i%3)));
    g.beginPath();g.ellipse(offset,e.y*r-offset,e.rx*r,e.ry*r,0,a,a+length);g.stroke();
  }
  g.restore();
}
