"""Offline CLAP music-character estimate. Downloads models, never uploads audio."""
import argparse,json,os,subprocess
os.environ['TOKENIZERS_PARALLELISM']='false'
import numpy as np,torch
from transformers import ClapModel,ClapProcessor
args=argparse.ArgumentParser();args.add_argument('audio');args.add_argument('output');args=args.parse_args()
prompts=['The music sounds calm, gentle and peaceful.','The music sounds romantic, warm and intimate.','The music sounds joyful, playful and uplifting.','The music sounds sad, lonely and melancholic.','The music sounds intense, energetic and exciting.','The music sounds tense, dark and dramatic.']
labels=['平静','亲密','明亮','忧郁','热烈','紧张']
p=ClapProcessor.from_pretrained('laion/clap-htsat-unfused');m=ClapModel.from_pretrained('laion/clap-htsat-unfused',use_safetensors=True).eval();torch.set_num_threads(4)
a=np.frombuffer(subprocess.check_output([os.environ.get('GROOVE_FFMPEG','ffmpeg'),'-v','error','-i',args.audio,'-ac','1','-ar','48000','-f','f32le','pipe:1']),dtype=np.float32).copy()
duration=len(a)/48000
if duration>900:raise ValueError('Use audio no longer than 15 minutes')
result={'model':'laion/clap-htsat-unfused','method':'zero-shot text/audio similarity; subjective estimate, not calibrated emotion probabilities','prompts':prompts,'labels':labels,'segments':[]}
for start in range(0,int(np.ceil(duration)),8):
 clip=a[start*48000:min(len(a),(start+10)*48000)];inputs=p(text=prompts,audio=clip,sampling_rate=48000,return_tensors='pt',padding=True)
 with torch.inference_mode():out=m(**inputs);scores=torch.softmax(out.logits_per_audio[0],dim=-1).tolist()
 i=int(np.argmax(scores));top=sorted(scores,reverse=True);result['segments'].append({'time':start,'end':min(duration,start+10),'scores':scores,'label':labels[i],'margin':top[0]-top[1]})
with open(args.output,'w') as f:json.dump(result,f,ensure_ascii=False,indent=2)
