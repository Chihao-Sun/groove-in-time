import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const evidence=new URL('../evidence/',import.meta.url);await fs.mkdir(evidence,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference'});const page=await context.newPage();
const errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));
const check=(id,ok,actual)=>{checks.push({id,status:ok?'PASS':'FAIL',actual});console.log(JSON.stringify(checks.at(-1)));};
const snap=()=>page.evaluate(()=>({state:__groove.state,rhythm:__groove.rhythm(),resources:__groove.resources(),track:__groove.track(),audio:__groove.audio(),meta:__groove.meta(),move:__groove.move(),status:document.querySelector('#status').textContent}));
try{
 await page.goto('http://127.0.0.1:4178/',{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.__groove);await page.screenshot({path:fileURLToPath(new URL('desktop-before.png',evidence))});
 await page.locator('#sideStrip').click();await page.waitForFunction(()=>__groove.state.buffer&&!__groove.track().loading,null,{timeout:15000});
 let s=await snap();check('first-track-ready',s.track.index===0&&s.rhythm.analysis?.beats>20,s);
 await page.waitForTimeout(2500);s=await snap();check('audio-to-motion-and-trail',s.rhythm.events>=3&&s.rhythm.dots>=3&&s.state.trail>0,s);
 await page.screenshot({path:fileURLToPath(new URL('desktop-playing.png',evidence))});
 await page.locator('#btnSound').click();const p0=await snap();await page.waitForTimeout(350);const p1=await snap();check('pause-is-stable',p1.rhythm.paused&&Math.abs(p1.state.pos-p0.state.pos)<0.005&&p1.resources.context==='suspended',{p0:p0.state.pos,p1:p1.state.pos,context:p1.resources.context});
 await page.locator('#btnSound').click();await page.waitForTimeout(150);
 await page.locator('#sideStrip').click();await page.waitForFunction(()=>__groove.track().index===1&&!__groove.track().loading,null,{timeout:15000});s=await snap();check('second-tempo-analysis',s.rhythm.analysis.bpm>93&&s.rhythm.analysis.bpm<100,s.rhythm.analysis);
 // Fault inject one request in a fresh context so the encoded B cache cannot mask failure.
 const fault=await browser.newContext();const fp=await fault.newPage();let attempts=0,fail=true;
 await fp.route('**/night-lines.mp3',r=>{attempts++;return fail?r.abort('failed'):r.continue();});
 await fp.goto('http://127.0.0.1:4178/');await fp.locator('#sideStrip').click();await fp.waitForFunction(()=>__groove.state.buffer&&!__groove.track().loading);
 await fp.locator('#sideStrip').click();await fp.waitForFunction(()=>!!__groove.resources().failure);let f=await fp.evaluate(()=>({t:__groove.track(),m:__groove.meta(),r:__groove.resources()}));check('failure-preserves-committed-track',f.t.index===0&&f.m.title==='Pocket Groove'&&f.t.dur<36,f);
 fail=false;await fp.locator('#btnRetry').click();await fp.waitForFunction(()=>__groove.track().index===1&&!__groove.track().loading);f=await fp.evaluate(()=>({t:__groove.track(),m:__groove.meta(),r:__groove.resources()}));check('same-track-retry',attempts===2&&f.t.index===1&&!f.r.failure,{attempts,...f});
 await fault.close();
 // Local file import uses the independent generated fixture; rapid selection verifies latest wins.
 const wav=await fs.readFile(new URL('../public/pocket-groove.wav',import.meta.url));
 await page.locator('#fileInput').setInputFiles({name:'Test Artist - My Song.wav',mimeType:'audio/wav',buffer:wav});
 await page.waitForFunction(()=>__groove.track().index===-1&&!__groove.track().loading);s=await snap();check('local-import',s.meta.title==='My Song'&&s.rhythm.analysis.beats>20&&s.resources.pcmBytes<=s.resources.budget,s);
 await page.evaluate(()=>{__groove.selectTrack(1);__groove.selectTrack(0);});await page.waitForFunction(()=>__groove.track().index===0&&!__groove.track().loading);s=await snap();check('latest-song-wins',s.meta.title==='Pocket Groove'&&s.track.index===0,s.resources);
 // Short decoded WAV must reject, preserving the current successful transaction.
 const short=Buffer.alloc(44+160);wav.copy(short,0,0,44);short.writeUInt32LE(short.length-8,4);short.writeUInt32LE(160,40);
 await page.locator('#fileInput').setInputFiles({name:'short.wav',mimeType:'audio/wav',buffer:short});await page.waitForFunction(()=>!!__groove.resources().failure);s=await snap();check('short-file-rejects-with-recovery',s.track.index===0&&s.meta.title==='Pocket Groove'&&!s.resources.pending,s.resources);
 await page.locator('#btnClear').click();await page.evaluate(()=>__groove.pause(true));await page.locator('#btnClear').click();check('clear-capped-trails',(await snap()).state.trail===0,(await snap()).state.trail);await page.evaluate(()=>__groove.pause(false));
 await page.locator('#trackPicker').selectOption('2');await page.waitForFunction(()=>__groove.track().index===2&&!__groove.track().loading,null,{timeout:30000});s=await snap();check('user-master-analyzed',s.meta.title==='蛹'&&s.meta.artist==='rain'&&s.audio.dur>90&&s.rhythm.analysis.onsets>10,s);
 await page.waitForTimeout(1200);await page.screenshot({path:fileURLToPath(new URL('featured-playing.png',evidence))});
 const before=await snap();await page.evaluate(()=>{const end=performance.now()+550;while(performance.now()<end){};});await page.waitForTimeout(100);const after=await snap();check('audio-clock-recovers-after-render-gap',after.resources.clockRecoveries>before.resources.clockRecoveries&&Math.abs((after.state.pos-before.state.pos)-(after.resources.contextTime-before.resources.contextTime))<0.1,{positionDelta:after.state.pos-before.state.pos,audioDelta:after.resources.contextTime-before.resources.contextTime,recoveries:after.resources.clockRecoveries});
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});const mp=await mobile.newPage();await mp.goto('http://127.0.0.1:4178/');await mp.waitForFunction(()=>!!window.__groove);await mp.locator('#sideStrip').click();await mp.waitForFunction(()=>__groove.state.buffer&&!__groove.track().loading);await mp.waitForTimeout(800);await mp.screenshot({path:fileURLToPath(new URL('mobile-playing.png',evidence))});
 const layout=await mp.evaluate(()=>({r:__groove.rhythm(),width:innerWidth,scroll:document.documentElement.scrollWidth,buttons:[...document.querySelectorAll('.bar button,.bar .file,#btnJump,#btnSync,#btnMotion')].map(e=>{const r=e.getBoundingClientRect();return {id:e.id||'file',x:r.x,y:r.y,w:r.width,h:r.height};})}));check('mobile-layout-and-reduced-motion',layout.scroll===layout.width&&layout.r.reduced&&layout.buttons.every(b=>b.x>=0&&b.y>=0&&b.x+b.w<=390.5&&b.y+b.h<=844.5),layout);await mobile.close();
 check('no-runtime-errors',errors.length===0,errors);
}catch(e){errors.push(e.stack);console.error(e.stack);process.exitCode=1;}
finally{await fs.writeFile(new URL('browser-check.json',evidence),JSON.stringify({checks,errors},null,2));await browser.close();}
if(checks.some(c=>c.status==='FAIL'))process.exitCode=1;
