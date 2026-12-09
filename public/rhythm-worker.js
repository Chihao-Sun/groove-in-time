import { analyzePCM } from './rhythm-core.js';
self.onmessage = ({data}) => {
  try { const analysis = analyzePCM(new Float32Array(data.samples),data.sampleRate);self.postMessage({id:data.id,analysis}); }
  catch(e){self.postMessage({id:data.id,error:e.message});}
};
