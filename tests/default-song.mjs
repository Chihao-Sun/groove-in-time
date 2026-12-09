import{chromium}from'playwright';import fs from'node:fs/promises';import{fileURLToPath}from'node:url';
const base=process.env.GROOVE_URL||'http://127.0.0.1:4178/',out=new URL('../evidence/',import.meta.url),checks=[],errors=[];
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const check=(id,pass,data)=>{checks.push({id,pass:!!pass,data});console.log(id,pass?'PASS':'FAIL');};
async function go(p,t){await p.evaluate(t=>{const e=document.querySelector('#seek');e.value=t/__groove.track().dur*1000;e.dispatchEvent(new Event('input',{bubbles:true}));},t);await p.waitForFunction(t=>Math.abs(__groove.motion().time-t)<.2,t);}
try{
 const p=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'});p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.waitForFunction(()=>window.__groove);
 let s=await p.evaluate(()=>({track:__groove.track(),meta:__groove.meta(),title:document.querySelector('#sideTitle').textContent,credits:document.querySelector('.song-credit').textContent,avatar:document.querySelector('.artist-avatar img').complete&&document.querySelector('.artist-avatar img').naturalWidth>0,selected:document.querySelector('#trackPicker').value,time:document.querySelector('#time').textContent}));
 check('new-song-is-selected-before-play',s.track.index===3&&s.meta.title==='Goodbye to Your Light'&&s.title===s.meta.title&&s.selected==='3'&&s.time.startsWith('0:00'),s);
 check('galaxy-on-first-open',await p.evaluate(()=>document.documentElement.classList.contains('galaxy')&&__groove.theme()==='galaxy'));
 check('kieran-credit-and-avatar',s.meta.artist==='Kieran'&&s.credits.includes('作词 Kieran')&&s.credits.includes('作曲 Kieran')&&s.avatar,s);
 await p.screenshot({path:fileURLToPath(new URL(base.startsWith('https')?'goodbye-public-desktop.png':'goodbye-desktop.png',out))});
 await p.locator('#btnSound').click();await p.waitForFunction(()=>__groove.state.buffer&&!__groove.track().loading,null,{timeout:60000});await p.waitForTimeout(1000);
 s=await p.evaluate(()=>({track:__groove.track(),audio:__groove.audio(),resources:__groove.resources(),analysis:{prepared:__groove.analysis().prepared,duration:__groove.analysis().duration,sr:__groove.analysis().elements.sampleRate,counts:Object.fromEntries(Object.entries(__groove.analysis().elements.bands).map(([k,v])=>[k,v.events.length]))},lyric:__groove.motion().lyric}));
 check('full-five-minute-audio-and-bound-features',s.audio.src&&Math.abs(s.audio.dur-297.773515)<.08&&s.analysis.prepared&&s.analysis.sr===16000&&Object.values(s.analysis.counts).every(v=>v>100),s);
 check('audio-budget-respected-and-no-wrong-lyrics',s.resources.pcmBytes<=s.resources.budget&&!s.lyric,s);
 // Play each excerpt with the real source clock; seek only between excerpts.
 for(const [at,intent] of [[1.2,'单脚燕式平衡'],[4.2,'交叉换刃滑行'],[19.6,'收臂单足转身']]){
   await go(p,at);await p.waitForTimeout(140);
   const pose=await p.evaluate(()=>__groove.motion().pose);
   check('ballet-'+intent,pose.intent===intent && Math.max(...pose.feet.map(f=>f.lift))>.045 &&
     (intent!=='收臂单足转身'||Math.abs(pose.yaw)>1),{time:at,intent:pose.intent,lift:pose.feet.map(f=>f.lift),yaw:pose.yaw});
 }
 const windows=[];
 for(const at of [220,240]){
   await go(p,at);await p.waitForTimeout(650);
   const samples=await p.evaluate(async()=>{
     const list=[];
     for(let i=0;i<18;i++){await new Promise(r=>setTimeout(r,65));list.push(__groove.flight());}
     return list;
   });
   windows.push({at,speed:samples.reduce((a,s)=>a+s.speed,0)/samples.length,
     near:Math.max(...samples.map(s=>s.near)),mist:samples.at(-1).mistTravel-samples[0].mistTravel});
 }
 check('quiet-drift-and-drum-flybys',windows[0].near===0 && windows[1].near>0 &&
   windows[1].speed>windows[0].speed*2 && windows[1].mist>windows[0].mist*2,windows);
 await p.screenshot({path:fileURLToPath(new URL(base.startsWith('https')?'galaxy-ballet-public.png':'galaxy-ballet-local.png',out))});
 await p.locator('#btnMotion').click();
 const frozen=await p.evaluate(()=>__groove.flight().skyTravel);await p.waitForTimeout(220);
 check('reduced-motion-keeps-stars-still',frozen===await p.evaluate(()=>__groove.flight().skyTravel));
 await p.locator('#btnMotion').click();
 const orbit=await p.evaluate(async()=>{
   const a=__groove.flight();await new Promise(r=>setTimeout(r,500));const b=__groove.flight();
   return {turn:b.ringPhase-a.ringPhase,travel:Math.abs(b.ringOffset-a.ringOffset)};
 });
 check('ring-floats-and-turns-slowly',orbit.turn>.01&&orbit.turn<.22&&orbit.travel>0&&orbit.travel<2,orbit);
 const poses=[];for(const t of[8,30,75,150,240]){await go(p,t);await p.waitForTimeout(80);poses.push(await p.evaluate(()=>({time:__groove.motion().time,pose:__groove.motion().pose,src:__groove.audio().src})));}
 check('sound-motion-across-song',poses.every(x=>x.src&&Number.isFinite(x.pose.hip)&&x.pose.feet.every(f=>Number.isFinite(f.al)&&Number.isFinite(f.lift)))&&new Set(poses.map(x=>x.pose.hip.toFixed(3))).size>2,poses.map(x=>({time:x.time,hip:x.pose.hip,intent:x.pose.intent})));
 await p.locator('#btnSound').click();const before=await p.evaluate(()=>__groove.motion().time);await p.waitForTimeout(250);check('pause-holds-source-time',Math.abs((await p.evaluate(()=>__groove.motion().time))-before)<.002);await p.locator('#btnSound').click();
 await go(p,297.70);await p.waitForTimeout(350);s=await p.evaluate(()=>__groove.motion());check('new-track-has-ending',s.pose.ending&&s.pose.intent==='谢幕定格'&&s.pose.contact.every(Boolean),{intent:s.pose.intent,time:s.time});
 await p.locator('#btnReplay').click();await p.waitForTimeout(100);check('replay-resets-ending',!(await p.evaluate(()=>__groove.motion().pose.ending)));
 await p.locator('#trackPicker').selectOption('2');await p.waitForFunction(()=>__groove.track().index===2&&!__groove.track().loading&&__groove.motion().lyricSource!=='none',null,{timeout:45000});await go(p,37.6);await p.waitForTimeout(100);s=await p.evaluate(()=>({meta:__groove.meta(),motion:__groove.motion()}));check('other-track-restores-deck',await p.evaluate(()=>!document.documentElement.classList.contains('galaxy')));check('yong-retains-own-lyric-jump',s.meta.title==='蛹'&&s.motion.pose.rise>.2&&s.motion.pose.contact.every(x=>!x));
 await p.waitForFunction(()=>document.querySelector('.artist-avatar img').naturalWidth===400);
 check('yong-album-card',await p.evaluate(()=>document.querySelector('.artist-head strong').textContent==='蛹'&&document.querySelector('.artist-head p').textContent==='rain'&&document.querySelector('.song-credit').textContent.includes('蛹·夏')));
 await p.locator('.artist-head').scrollIntoViewIfNeeded();
 await p.locator('.default-selection').screenshot({path:fileURLToPath(new URL(base.startsWith('https')?'yong-card-public-v9.png':'yong-card-local-v9.png',out))});
 await p.locator('#btnFeatured').click();
 check('card-controls-current-track',await p.evaluate(()=>__groove.track().index===2&&__groove.rhythm().paused));
 await p.locator('#btnFeatured').click();
 for(const [i,name] of [['0','Pocket Groove'],['1','Night Lines']]){
   await p.locator('#trackPicker').selectOption(i);
   await p.waitForFunction(i=>__groove.track().index===Number(i)&&!__groove.track().loading,i);
   check('demo-card-'+i,await p.evaluate(name=>document.querySelector('.artist-head strong').textContent===name&&document.querySelector('.artist-avatar img').hidden,name));
 }
 await p.locator('#trackPicker').selectOption('3');await p.waitForFunction(()=>__groove.track().index===3&&!__groove.track().loading,null,{timeout:45000});check('galaxy-restored-on-return',await p.evaluate(()=>document.documentElement.classList.contains('galaxy')&&__groove.theme()==='galaxy'));check('picker-returns-new-song-with-cleared-lyrics',!(await p.evaluate(()=>__groove.motion().lyric))&&(await p.evaluate(()=>__groove.meta().artist))==='Kieran');
 await p.close();
 for(const[w,h]of[[390,844],[375,667]]){const mp=await b.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true});await mp.goto(base);await mp.locator('.artist-avatar img').waitFor();await mp.locator('.artist-head').scrollIntoViewIfNeeded();s=await mp.evaluate(()=>{const box=document.querySelector('.artist-head').getBoundingClientRect(),rail=document.querySelector('.rhythm-panel').getBoundingClientRect();return{width:innerWidth,scroll:document.documentElement.scrollWidth,x:box.x,right:box.right,railRight:rail.right,avatar:document.querySelector('.artist-avatar img').naturalWidth};});check('mobile-default-card-'+w,s.width===s.scroll&&s.x>=0&&s.right<=s.railRight&&s.avatar>0,s);if(w===390)await mp.screenshot({path:fileURLToPath(new URL(base.startsWith('https')?'goodbye-public-mobile.png':'goodbye-mobile.png',out))});await mp.close();}
 check('no-runtime-errors',!errors.length,errors);
}catch(e){checks.push({id:'exception',pass:false,error:e.stack});console.error(e.stack);}
finally{await fs.writeFile(new URL(base.startsWith('https')?'default-song-public.json':'default-song-local.json',out),JSON.stringify({base,at:new Date().toISOString(),checks,errors},null,2));await b.close();}
if(checks.some(c=>!c.pass))process.exitCode=1;
