"""Narrator lines (Kokoro, local). venv python narrate.py <model folder> <out folder> <voice...>"""
import sys, os, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
# (start, latest end, words, speed). Voice fills gaps between title cards; it does not read them out.
LINES=[(0.7,3.9,"In a world where anyone can run an agent...",.86),
(5.8,8.7,"One developer ran eleven. At once.",.88),
(10.35,13.4,"They never slept. They never stopped.",.88),
(15.0,16.0,"Until now.",1.0),
(21.2,24.9,"Ten specialists. One orchestrator.",.82),
(31.0,32.4,"And you.",.8),
(33.6,35.3,"You write the brief.",.9),
(35.6,37.4,"They take their desks.",.9),
(37.7,40.4,"Every plan goes on the wall.",.86),
(40.6,43.4,"They plan. They remember.",.86),
(43.7,46.3,"They, decorate.",.8),
(54.4,56.5,"Some decisions are still yours.",1.0),
(64.6,66.6,"Hivedesk.",.85),
(73.3,75.9,"Now open... on Windows.",.85)]
if __name__=='__main__':
    m,out,*voices=sys.argv[1:]; k=Kokoro(m+'/kokoro-v1.0.onnx',m+'/voices-v1.0.bin'); os.makedirs(out,exist_ok=True)
    def f0(x,sr):
        r=[]
        for i in range(0,len(x)-1200,600):
            w=x[i:i+1200]
            if np.sqrt((w**2).mean())<.03: continue
            a=np.correlate(w,w,'full')[1199:]; lo,hi=int(sr/260),int(sr/55); j=lo+a[lo:hi].argmax()
            if a[j]>.5*a[0]: r.append(sr/j)
        return np.median(r) if r else 0
    for v in voices:
        res=[]
        for i,(a,b,t,s) in enumerate(LINES):
            x,sr=k.create(t.replace('Hivedesk','Hive desk'),voice=v,speed=s,lang='en-us'); nz=np.flatnonzero(np.abs(x)>.006); x=x[max(0,nz[0]-1200):nz[-1]+1200]; x[:240]*=np.linspace(0,1,240); x[-240:]*=np.linspace(1,0,240)
            sf.write(f'{out}/{v}-{i:02}.wav',x,sr); res.append((len(x)/sr,b-a,f0(x,sr)))
        print(v,'pitch %.0f Hz'%np.median([r[2] for r in res]),' '.join(f'{d:.2f}/{w:.1f}'+('!' if d*1.09>w else '') for d,w,_ in res),flush=True)
