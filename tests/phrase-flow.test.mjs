import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {soundPoseAt,phraseGestures} from '../public/sound-motion.js';
const song=JSON.parse(fs.readFileSync(new URL('../public/featured-analysis.json',import.meta.url)));
test('actual vocal and accompaniment phrases produce varied, mostly grounded gliding',()=>{
 const kinds=new Set(song.elements.phrases.map(p=>p.kind));assert.deepEqual(kinds,new Set(['accompaniment','voice']));
 let grounded=0,longest=0,run=0;const poses=[];for(let t=2;t<32;t+=1/60){const p=soundPoseAt(song,t);poses.push(p);assert.equal(p.rise,0);assert.ok(p.contact.some(Boolean),'a quiet phrase must retain a supporting skate');if(p.contact.every(Boolean)){grounded++;run=0;}else longest=Math.max(longest,++run);}
 assert.ok(grounded/poses.length>.75);assert.ok(longest/60<1.8);assert.ok(poses.some(p=>Math.abs(p.flow?.cross)>.3));assert.ok(poses.some(p=>p.feet[0].lat>p.feet[1].lat),'crossovers must move the skates across, not only change a caption');assert.ok(poses.some(p=>p.flow?.arc>.4));
});
test('accompaniment unfolds the collected front-leg low glide and yields to vocals',()=>{
 const low=soundPoseAt(song,15.3),voice=soundPoseAt(song,20);
 assert.ok(low.flow.frontLeg>.65);assert.ok(low.hip<.30);assert.ok(low.feet[1].al<-.28);assert.ok(low.hands[0].lift>.60);assert.equal(low.rise,0);assert.ok(low.contact[0]);assert.ok((voice.flow?.frontLeg||0)<.05);
});
test('quiet phrase foot paths stay continuous at boundaries, overlaps and release',()=>{
 let prev,max=0;for(let t=2;t<32;t+=1/120){const p=soundPoseAt(song,t);if(prev)for(let i=0;i<2;i++)for(const k of ['al','lat','lift'])max=Math.max(max,Math.abs(p.feet[i][k]-prev.feet[i][k]));prev=p;}
 assert.ok(max<.009,`max foot displacement per 120 Hz sample: ${max}`);
 for(const t of [5,7,12,18.6,28])assert.deepEqual(soundPoseAt(song,t),soundPoseAt(song,t));
});
test('phrase timing responds to recorded energy rather than a fixed motion interval',()=>{
 const energy=Array.from({length:1000},(_,i)=>i>=150&&i<=400?.8:0),bright=energy.map(()=>1000),a=phraseGestures(energy,bright,.01),b=phraseGestures([...Array(100).fill(0),...energy],Array(1100).fill(1000),.01);
 assert.equal(a.length,1);assert.equal(b.length,1);assert.ok(Math.abs(b[0].time-a[0].time-1)<.02);assert.equal(phraseGestures(Array(1000).fill(0),bright,.01).length,0);
});
