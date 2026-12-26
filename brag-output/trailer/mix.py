"""score.wav + narrator -> final.wav. python mix.py <voice folder> [file prefix] [stretch, 100 = natural pitch]"""
import sys, re, numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve
from scipy.ndimage import maximum_filter1d, uniform_filter1d
SR=48000; sr,m=wavfile.read('score.wav'); m=m/32768; N=len(m); rng=np.random.default_rng(3)
L=eval(re.search(r'LINES=(\[.*?\])\nif',open('narrate.py',encoding='utf-8').read(),re.S).group(1))
f=lambda x,k,c,o=1: sosfilt(butter(o,c,k,fs=SR,output='sos'),x)
PRE=(sys.argv[2:3] or ['am_onyx'])[0]; ST=int((sys.argv[3:4] or ['107'])[0])
v=np.zeros(N); duck=np.zeros(N); spans=[]
for i,(a,b,t,s) in enumerate(L):
    r,x=wavfile.read(f'{sys.argv[1]}/{PRE}-{i:02}.wav'); x=x/32768 if x.dtype!=np.float32 else x
    x=resample_poly(x,SR//200*ST,r//200*100)            # 107 = 7% lower and slower; 100 = the voice as it is
    x=f(x,'high',55,2); x=x+.5*f(x,'low',160)+.55*f(x,'high',2600)
    e=np.sqrt(np.maximum(0,uniform_filter1d(x**2,int(.03*SR))))+1e-4; x=x*np.minimum(4,(.12/np.maximum(e,.02))**.45)   # compress
    x=np.tanh(2.2*x/np.abs(x).max())/2.2; x*=.145/np.sqrt((x[np.abs(x)>.01]**2).mean())
    j=int(a*SR); x=x[:N-j]; q=20*np.log10(np.sqrt((f(m[j:j+len(x)].mean(1),'band',[300,4000],2)**2).mean())+1e-9); x*=10**(np.interp(q,[-40,-24],[-5,0])/20) # quieter scene, quieter voice
    v[j:j+len(x)]+=x; duck[max(0,j-int(.06*SR)):j+len(x)+int(.05*SR)]=1; spans.append((a,a+len(x)/SR,b,t))
duck=uniform_filter1d(duck,int(.16*SR)); g=10**(-8*duck/20)
t=np.arange(int(1.1*SR))/SR; rv=[]
for _ in 'ab': ir=f(rng.standard_normal(len(t)),'band',[250,5000])*np.exp(-t*6); ir/=np.sqrt((ir**2).sum()); rv.append(fftconvolve(v,ir)[:N]*.13)
vo=np.stack([v+rv[0],v+rv[1]],1); bed=m*g[:,None]; y=bed+vo
p=np.abs(y).max(1); lim=np.minimum(1,.76/np.maximum(maximum_filter1d(p,481),1e-9)); y*=uniform_filter1d(lim,241)[:,None]
bp=lambda x: f(x.mean(1),'band',[300,4000],2); B,V=bp(bed),bp(vo); db=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9)
for a,z,b,t in spans: s=slice(int(a*SR),int(z*SR)); print(f'{a:5.1f}-{z:5.2f} (slot {b}){"  LATE" if z>b+.12 else ""}  voice over music {db(V[s])-db(B[s]):+5.1f} dB  {t}')
wavfile.write('final.wav',SR,(y*32767).astype(np.int16)); wavfile.write(sys.argv[1]+'/voice-only.wav',SR,(vo*.9*32767).astype(np.int16))
