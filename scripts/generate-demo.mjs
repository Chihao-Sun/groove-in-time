import fs from 'node:fs/promises';
const sr=22050;
const output=new URL('../dist/',import.meta.url);
let seed=1234567;const noise=()=>{seed=(seed*16807)%2147483647;return seed/2147483647*2-1;};
const hz=m=>440*2**((m-69)/12);
function song(bpm,notes){
  const beat=60/bpm,duration=beat*64+0.5,n=Math.ceil(duration*sr),out=new Float32Array(n);
  const add=(t,d,fn)=>{const start=Math.round(t*sr);for(let i=0;i<d*sr&&start+i<n;i++)out[start+i]+=fn(i/sr);};
  for(let b=0;b<64;b++){
    const t=0.12+b*beat,bar=Math.floor(b/4),root=notes[Math.floor(bar/4)%notes.length];
    // Kick on the beat, with alternate quieter accents. Snare on backbeats.
    add(t,0.27,x=>Math.sin(2*Math.PI*(48*x+34*(1-Math.exp(-x*28))/28))*Math.exp(-x*19)*(b%4===0?0.65:0.47));
    if(b%2===1)add(t,0.18,x=>(noise()*0.75+Math.sin(2*Math.PI*170*x)*0.25)*Math.exp(-x*24)*0.30);
    for(let h=0;h<2;h++)add(t+h*beat/2,0.045,x=>noise()*Math.exp(-x*100)*(h?0.055:0.075));
    const bass=hz(root+(b%4===3?7:0));add(t+0.015,beat*0.72,x=>(Math.sin(2*Math.PI*bass*x)+0.23*Math.sin(4*Math.PI*bass*x))*Math.min(1,x/0.008)*Math.exp(-x*5)*0.19);
    if(b%4===0){for(const degree of [0,3,7,10]){const f=hz(root+24+degree);add(t+beat*0.55,beat*1.4,x=>Math.sin(2*Math.PI*f*x)*Math.min(1,x/0.015)*Math.exp(-x*3)*0.025);}}
    if(bar%4===3&&b%2===0){const f=hz(root+36+[0,7,10,7][b%4]);add(t+beat*0.75,beat*0.3,x=>Math.sin(2*Math.PI*f*x)*Math.exp(-x*18)*0.045);}
  }
  let max=0;for(const x of out)max=Math.max(max,Math.abs(x));
  const wav=Buffer.alloc(44+n*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(Math.tanh(out[i]/max*1.15)*28000),44+i*2);
  return wav;
}
for(const [name,bpm,notes]of [['pocket-groove',112,[41,44,46,39]],['night-lines',96,[38,41,43,36]]]){const wav=song(bpm,notes);await fs.writeFile(new URL(name+'.wav',output),wav);console.log(name,wav.length);}
