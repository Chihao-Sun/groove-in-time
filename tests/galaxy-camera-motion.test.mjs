import test from 'node:test';
import assert from 'node:assert/strict';
import {projectOrbit,unprojectOrbit,cameraScale,orbitEllipse,roll} from '../public/orbit-camera.js';
import {carryBallet} from '../public/ballet-motion.js';

test('near ring magnifies while picking recovers every projected point',()=>{
  const ratio=cameraScale(1)/cameraScale(-1);
  assert.ok(ratio>1.02 && ratio<1.06);
  for(const r of [.42,.8,1.2])for(let i=0;i<72;i++){
    const a=i*Math.PI/36,x=r*Math.cos(a),y=r*Math.sin(a);
    const [px,py]=unprojectOrbit(...projectOrbit(x,y));
    assert.ok(Math.hypot(px-x,py-y)<1e-10);
  }
});
test('continuous ring ellipses pass through the projected skate plane',()=>{
  for(const r of [.42,.71,.98]){
    const e=orbitEllipse(r);
    for(let i=0;i<64;i++){
      const a=i*Math.PI/32,[x,y]=projectOrbit(r*Math.cos(a),r*Math.sin(a));
      const u=x*Math.cos(roll)+y*Math.sin(roll),v=y*Math.cos(roll)-x*Math.sin(roll);
      assert.ok(Math.abs((u/e.rx)**2+((v-e.y)/e.ry)**2-1)<1e-9);
    }
  }
});
test('upper body carries its velocity after a short accent and settles without bouncing',()=>{
  const pose=h=>({head:h,yaw:0,rise:0,feet:[{lift:0},{lift:0}],hands:[{lift:h},{lift:h}],elbows:[{lift:h},{lift:h}]});
  let state=pose(0);
  const speeds={},step=h=>state=carryBallet(state,pose(h),speeds,1/120);
  for(let i=0;i<12;i++)step(1);
  const release=state.head;
  step(0);assert.ok(state.head>release);
  let last=state.head,changes=0,sign=1;
  for(let i=0;i<240;i++){
    step(0);const nextSign=Math.sign(state.head-last);
    if(nextSign && nextSign!==sign){changes++;sign=nextSign;}
    last=state.head;
  }
  assert.equal(changes,1);assert.ok(state.head>=0 && state.head<.0001);
});
