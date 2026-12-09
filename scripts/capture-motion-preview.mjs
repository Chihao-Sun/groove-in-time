// QA only: capture the actual Canvas and AudioContext together. No file upload.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';
const startAt=Number(process.env.GROOVE_CAPTURE_START||34),duration=Number(process.env.GROOVE_CAPTURE_MS||8000),prefix=process.env.GROOVE_CAPTURE_PREFIX||'motion',out=new URL('../evidence/',import.meta.url),browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'});
await page.route('**/app.js',async route=>{const r=await route.fetch();let code=await r.text();code=code.replace('window.__groove = {',`window.__qaStream=()=>{const d=AU.ctx.createMediaStreamDestination();AU.master.connect(d);return d.stream;};window.__groove = {`);await route.fulfill({response:r,body:code});});
try{
 await page.goto(process.env.GROOVE_URL||'http://127.0.0.1:4178/');await page.locator('#btnSound').click();await page.waitForFunction(()=>__groove.state.buffer&&__groove.analysis().separation&&__groove.motion().lyricSource!=='none',null,{timeout:30000});
 await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t/__groove.track().dur*1000;e.dispatchEvent(new Event('input',{bubbles:true}));},startAt);await page.waitForTimeout(100);
 const result=await page.evaluate(async duration=>{
  const c=document.querySelector('#stage'),audio=window.__qaStream(),stream=c.captureStream(60);for(const t of audio.getAudioTracks())stream.addTrack(t);
  const chunks=[],rows=[],rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:4000000}),start=performance.now();
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.start();
  await new Promise(resolve=>{function frame(){const m=__groove.motion();rows.push({at:performance.now()-start,time:m.time,pose:m.pose,src:__groove.audio().src,needle:__groove.state.needleOn,trail:__groove.state.trail});if(performance.now()-start<duration)requestAnimationFrame(frame);else resolve();}frame();});
  await new Promise(resolve=>{rec.onstop=resolve;rec.stop();});const bytes=new Uint8Array(await new Blob(chunks,{type:'video/webm'}).arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));stream.getTracks().forEach(t=>t.stop());return {video:btoa(str),rows};
 },duration);
 await fs.writeFile(new URL(prefix+'-preview.webm',out),Buffer.from(result.video,'base64'));
 const bodyKeys=['hip','neck','head','hipLat','torsoLat','rise'];let maxDelta=0,maxFoot=0;for(let i=1;i<result.rows.length;i++){const a=result.rows[i-1].pose,b=result.rows[i].pose;for(const k of bodyKeys)maxDelta=Math.max(maxDelta,Math.abs(a[k]-b[k]));for(let f=0;f<2;f++)for(const k of ['al','lat','lift'])maxFoot=Math.max(maxFoot,Math.abs(a.feet[f][k]-b.feet[f][k]));}
 const summary={frames:result.rows.length,sourceRange:[result.rows[0].time,result.rows.at(-1).time],maxBodyDeltaPerFrame:maxDelta,maxFootDeltaPerFrame:maxFoot,doubleFootFlight:result.rows.some(r=>r.pose.contact.every(x=>!x)&&r.pose.rise>.4),continuousAudio:result.rows.every(r=>r.src&&r.needle),note:'Live Canvas and AudioContext capture; source served unchanged except an in-memory QA audio tap.'};
 await fs.writeFile(new URL(prefix+'-continuity.json',out),JSON.stringify({summary,rows:result.rows},null,2));console.log(JSON.stringify(summary));
}finally{await browser.close();}
