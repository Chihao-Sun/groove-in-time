import {chromium} from 'playwright';
import fs from 'node:fs/promises';import {fileURLToPath} from 'node:url';
const base=process.env.GROOVE_URL||'http://127.0.0.1:4178/',out=new URL('../evidence/',import.meta.url),checks=[];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
const check=(id,ok,data)=>{checks.push({id,pass:!!ok,data});console.log(id,ok?'PASS':'FAIL');};
async function go(t){await page.evaluate(t=>{const el=document.querySelector('#seek');el.value=t/__groove.track().dur*1000;el.dispatchEvent(new Event('input',{bubbles:true}));},t);await page.waitForFunction(t=>Math.abs(__groove.motion().time-t)<.20,t);}
try{
 await page.goto(base);await page.locator('#trackPicker').selectOption('2');await page.waitForFunction(()=>__groove.state.buffer&&!__groove.track().loading&&__groove.motion().lyricSource!=='none',null,{timeout:45000});
 const analysis=await page.evaluate(()=>({counts:Object.fromEntries(Object.entries(__groove.analysis().elements.bands).map(([k,v])=>[k,v.events.length])),sr:__groove.analysis().elements.sampleRate}));check('actual-song-has-separate-elements',analysis.sr===16000&&Object.values(analysis.counts).every(n=>n>50),analysis);
 const credits=await page.locator('#trackPicker option[value="2"]').textContent();check('original-artist-and-album-visible',credits.includes('rain')&&credits.includes('蛹·夏'),credits);
 await go(34.9);await page.waitForTimeout(80);let m=await page.evaluate(()=>__groove.motion());check('lyric-reach',m.lyric.intents.includes('reach')&&m.pose.intent==='伸手邀请',m);
 await go(37.60);await page.waitForTimeout(80);m=await page.evaluate(()=>({m:__groove.motion(),a:__groove.audio(),s:__groove.state}));check('spin-jump-both-feet-airborne-with-continuous-audio',m.m.pose.rise>.2&&m.m.pose.contact.every(x=>!x)&&m.a.src&&m.s.needleOn,m);
 await page.screenshot({path:fileURLToPath(new URL('featured-semantic-airborne.png',out))});
 const xy=await page.evaluate(()=>__groove.skScreen());await page.screenshot({path:fileURLToPath(new URL('featured-semantic-airborne-detail.png',out)),clip:{x:Math.max(0,xy[0]-130),y:Math.max(0,xy[1]-180),width:280,height:280}});
 await go(38.2);await page.waitForTimeout(30);m=await page.evaluate(()=>__groove.motion());check('jump-lands-back-on-record',m.pose.rise===0&&m.pose.contact.some(Boolean),m);
 await go(42.8);m=await page.evaluate(()=>__groove.motion());check('lyric-hands-together',m.lyric.intents.includes('hold')&&Math.abs(m.pose.hands[0].lat-m.pose.hands[1].lat)<.06,m);
 await go(53.22);await page.waitForTimeout(40);m=await page.evaluate(()=>__groove.motion());check('second-chorus-repeats-same-word-gesture',m.pose.rise>.2&&m.pose.contact.every(x=>!x),m);
 await go(5);await page.waitForTimeout(40);m=await page.evaluate(()=>__groove.motion());check('seeking-back-does-not-continue-a-later-trick',m.pose.rise===0&&m.time<5.3,m);
 await page.locator('#btnSound').click();const paused=await page.evaluate(()=>__groove.motion());await page.waitForTimeout(300);const again=await page.evaluate(()=>__groove.motion());check('pause-freezes-sound-pose',Math.abs(paused.time-again.time)<.002&&JSON.stringify(paused.pose)===JSON.stringify(again.pose),{time:again.time});
 await page.locator('#btnLibrary').click();await page.waitForTimeout(100);let library=await page.evaluate(()=>({count:__groove.catalogue().length,canvases:[...document.querySelectorAll('#motionGrid canvas')].map(c=>({name:c.dataset.motion,width:c.width,height:c.height})),open:document.querySelector('#motionLibrary').open}));check('all-original-motion-previews',library.open&&library.count===16&&library.canvases.every(c=>c.width>0&&c.height>0),library);await page.screenshot({path:fileURLToPath(new URL('motion-library.png',out))});await page.locator('#closeLibrary').click();
 await page.locator('#btnSound').click();await go(5.0);await page.waitForTimeout(100);m=await page.evaluate(()=>__groove.motion());check('intro-two-foot-flow',m.pose.contact.every(Boolean)&&Math.abs(m.pose.flow?.weight)>.1,m);
 await go(12.0);await page.waitForTimeout(80);m=await page.evaluate(()=>__groove.motion());check('quiet-phrase-slow-turn-glide',Math.abs(m.pose.yaw)>2&&m.pose.contact.every(Boolean)&&m.pose.flow?.arc>.25,m);
 await go(15.3);await page.waitForTimeout(100);m=await page.evaluate(()=>__groove.motion());check('accompaniment-front-leg-low-glide',m.pose.flow?.frontLeg>.65&&m.pose.hip<.30&&m.pose.feet[1].al<-.28&&m.pose.hands[0].lift>.60&&m.pose.contact[0],m);
 for(const index of [0,1,2]){await page.evaluate(i=>__groove.selectTrack(i),index);await page.waitForFunction(i=>__groove.track().index===i&&!__groove.track().loading,index);const duration=await page.evaluate(()=>__groove.track().dur);await go(duration-.08);await page.waitForTimeout(350);const end=await page.evaluate(()=>__groove.motion());check('ending-holds-track-'+index,end.pose.ending&&end.pose.intent==='谢幕定格'&&end.pose.rise<.01,end);}
 await page.locator('#btnReplay').click();await page.waitForTimeout(100);check('replay-clears-ending',!(await page.evaluate(()=>__groove.motion().pose.ending)),await page.evaluate(()=>__groove.motion().time));
 check('no-js-errors',!errors.length,errors);
}catch(e){checks.push({id:'exception',pass:false,error:e.stack});console.error(e.stack);}
finally{await fs.writeFile(new URL(base.startsWith('https')?'featured-public-check.json':'featured-motion-check.json',out),JSON.stringify({base,at:new Date().toISOString(),checks,errors},null,2));await browser.close();}
if(checks.some(c=>!c.pass))process.exitCode=1;
