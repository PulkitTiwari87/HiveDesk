"""Original trailer score, synthesised. 120 BPM, D minor. python score.py -> score.wav (48k stereo)"""
import numpy as np, subprocess, glob, os
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR=48000; DUR=77.0; N=int(DUR*SR); rng=np.random.default_rng(7)
SFX=os.path.expanduser('~/.claude/plugins/cache/brag/brag/0.3.0/skills/brag/assets/sfx/')
dry=np.zeros((N+SR*6,2)); wet=np.zeros((N+SR*6,2)); mus=np.zeros((N+SR*6,2))
T=lambda d: np.arange(int(d*SR))/SR
hz=lambda m: 440*2**((m-69)/12)
def flt(x,kind,f,o=2): return sosfilt(butter(o,f,kind,fs=SR,output='sos'),x,axis=0)
def put(x,t,g=1,pan=0,send=.3,bus=None):
    b=mus if bus is None else bus
    if x.ndim==1: x=np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)],1)*1.2
    i=max(0,int(t*SR)); n=min(len(x),len(b)-i); b[i:i+n]+=x[:n]*g; wet[i:i+n]+=x[:n]*g*send
def env(t,a,r): d=t[-1]; return np.minimum(1,t/max(a,1e-4))*np.minimum(1,(d-t)/max(r,1e-4))
def saw(f,t,det=0.004,v=5):
    o=np.zeros((len(t),2))
    for k in range(v):
        d=(k-(v-1)/2)/max(1,(v-1)/2); ph=(f*(1+det*d)*t+rng.random())%1; s=2*ph-1
        o[:,0]+=s*(0.5-0.35*d); o[:,1]+=s*(0.5+0.35*d)
    return o/v
_s={}
def sfx(n):
    if n not in _s:
        p=subprocess.run(['ffmpeg','-v','error','-i',SFX+n,'-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True).stdout
        x=np.frombuffer(p,np.float32).astype(float); _s[n]=x/max(1e-6,np.abs(x).max())
    return _s[n]
# --- instruments
def boom(t0,g=1,f=46,d=2.6,send=.35):
    t=T(d); p=2*np.pi*np.cumsum(f*(1+2.6*np.exp(-t*26)))/SR
    x=np.sin(p)*np.exp(-t*2.1)+.35*np.sin(2*p)*np.exp(-t*5); n=flt(rng.standard_normal(len(t)),'low',900)*np.exp(-t*16)*.9
    put(np.tanh(1.6*(x+n)),t0,.62*g,0,send)
def taiko(t0,g=1,f=78,pan=0):
    t=T(.7); p=2*np.pi*np.cumsum(f*(1+.9*np.exp(-t*40)))/SR
    put(np.tanh(1.5*np.sin(p)*np.exp(-t*8)+flt(rng.standard_normal(len(t)),'band',[250,2600])*np.exp(-t*45)*.7),t0,.42*g,pan,.35)
def braam(t0,root=26,g=1,d=2.8,maj=False):
    t=T(d); o=np.zeros((len(t),2))
    for m,a in((root,1),(root+12,.8),(root+19,.42),(root+24,.3),(root+(28 if maj else 27),.16)): o+=saw(hz(m)*(1-.012*np.exp(-t*9)),t,.007)*a
    lo=flt(o,'low',240); mid=flt(o,'low',1500); hi=flt(o,'low',4200); e=np.exp(-t*2.2)[:,None]
    x=np.tanh(2.2*(lo*.9+mid*e+hi*e**3*.6))*(np.minimum(1,t/.018)*np.exp(-t*.75)*np.minimum(1,(d-t)/.4))[:,None]
    put(x,t0,.46*g,0,.4); boom(t0,.9*g)
def riser(t0,t1,g=1):
    t=T(t1-t0); u=t/t[-1]; n=rng.standard_normal(len(t)); a=flt(n,'band',[400,1600]); b=flt(n,'high',3000)
    s=saw(1,np.cumsum(hz(50+24*u**2))/SR,.01)[:,0]; x=(a*(1-u)*.6+b*u*.45+flt(s,'low',3500)*.35)*u**2.2; put(x*np.minimum(1,(t[-1]-t)/.012),t0,.4*g,0,.12)
def suck(t0,g=1,d=.6): t=T(d); put(flt(rng.standard_normal(len(t)),'band',[300,5000])*(t/d)**4,t0-d,.3*g,0,0)
def hit(t0,root=26,g=1,maj=False): suck(t0,g); braam(t0,root,g,maj=maj); put(sfx('impact/impactMetal_heavy_002.ogg'),t0,.22*g,0,.8)
def stab(t0,m,g=1,pan=0,d=.21):
    t=T(d); f=hz(m); x=saw(f,t,.005,3).mean(1)+.5*saw(f*2,t,.004,2).mean(1); x=flt(x,'low',min(9000,700+f*6))*np.minimum(1,t/.006)*np.exp(-t*11)
    put(x,t0,.34*g,pan,.35)
def pad(t0,d,notes,g=1,cut=1400,a=.5,r=.6):
    t=T(d); o=sum(saw(hz(m)*(1+.0025*np.sin(2*np.pi*4.6*t+m)),t,.006) for m in notes)/len(notes)**.6; put(flt(o,'low',cut)*env(t,a,r)[:,None],t0,.27*g,0,.5)
def brass(t0,m,d,g=1):
    t=T(d); x=saw(hz(m)*(1+.003*np.sin(2*np.pi*5*t)*np.minimum(1,t*2)),t,.004); lo=flt(x,'low',900); hi=flt(x,'low',3200); e=(np.minimum(1,t/.09)*np.exp(-t*.5))[:,None]
    put(np.tanh(1.8*(lo+hi*e*.8))*env(t,.03,.18)[:,None],t0,.27*g,0,.45)
def choir(t0,d,notes,g=1):
    t=T(d); o=sum(saw(hz(m)*(1+.004*np.sin(2*np.pi*5.2*t+m)),t,.009) for m in notes)/len(notes); y=sum(flt(o,'band',[c*.88,c*1.12])*a for c,a in((650,1),(1080,.7),(2600,.25))); put(y*env(t,.25,1.2)[:,None],t0,1.0*g,0,.8)
def tick(t0,g=1,hi=True): put(sfx('ui/switch1.ogg' if hi else 'ui/switch3.ogg'),t0,.25*g,.15 if hi else -.15,.35)
def heart(t0,g=1):
    for dt,a in((0,1),(.19,.7)): t=T(.32); put(np.sin(2*np.pi*np.cumsum(52*(1+.6*np.exp(-t*35)))/SR)*np.exp(-t*13),t0+dt,.75*g*a,0,.06)
def whistle(t0,m,d,g=1,m2=None):
    t=T(d); mm=m+(0 if m2 is None else (m2-m)*np.clip((t-d*.6)/(d*.25),0,1)); f=hz(mm)*(1+.008*np.sin(2*np.pi*5.4*t)*np.clip((t-.15)*4,0,1)); p=2*np.pi*np.cumsum(f)/SR
    put((np.sin(p)+.07*np.sin(2*p)+flt(rng.standard_normal(len(t)),'band',[1200,3000])*.05)*env(t,.05,.14),t0,.095*g,-.1,1.0)
def twang(t0,m,g=1,d=2.2): # Karplus-Strong guitar
    P=int(SR/hz(m)); n=int(d*SR); b=np.concatenate([rng.uniform(-1,1,P),np.zeros(n)]);
    y=np.zeros(n+P); y[:P]=flt(b[:P],'low',3500)
    for i in range(P,n,P): y[i:i+P]=.497*(y[i-P:i]+np.roll(y[i-P:i],1))
    t=np.arange(len(y))/SR; put(y*(1+.35*np.sin(2*np.pi*5.5*t)),t0,.34*g,.25,.7)
def bell(t0,m=86,g=1,d=1.6): t=T(d); put(sum(np.sin(2*np.pi*hz(m)*r*t)*np.exp(-t*k)*a for r,k,a in((1,3.5,1),(2.76,6,.4),(5.4,11,.2))),t0,.16*g,0,.6)
def noise(t0,d,band,g,a=.3,r=.3,send=.1): t=T(d); x=np.stack([flt(rng.standard_normal(len(t)),'band',band) for _ in'ab'],1); put(x*env(t,a,r)[:,None],t0,g,0,send)
def keys(t0,t1,g=.12,step=.115):
    t=t0
    while t<t1: put(sfx('keyboard/keypress-%03d.wav'%rng.integers(1,33)),t,g*rng.uniform(.6,1),rng.uniform(-.3,.3),.15); t+=step*rng.uniform(.6,1.7)
def ost(t0,t1,roots,g0,g1,step=.125,bar=2.0): # driving 16th-note strings
    pat=[0,0,12,0,7,0,12,3,0,0,12,0,8,7,3,2]; n=int(round((t1-t0)/step))
    for i in range(n):
        r=roots[int(i*step/bar)%len(roots)]; iv=pat[i%16]; iv=iv+1 if iv==3 and r in(34,29,36) else iv; u=i/n
        stab(t0+i*step,r+12+iv,(g0+(g1-g0)*u)*(1.25 if i%4==0 else .85),-.35 if i%2 else .35); 
        if i%2==0: stab(t0+i*step,r+iv%12,(g0+(g1-g0)*u)*.8,0,.24)
def drums(t0,t1,g=1,fast=False):
    pat=[1,0,.35,.5,.9,0,.45,.6] if not fast else [1,.4,.6,.5,.95,.45,.7,.75]; n=int(round((t1-t0)/.25))
    for i in range(n):
        a=pat[i%8]
        if a: taiko(t0+i*.25,a*g,78 if i%4==0 else 104,(-.3,.3)[i%2])
        if fast: taiko(t0+i*.25+.125,.3*g,150,(.5,-.5)[i%2])
D,Bb,F,C=26,34-12,29,24
# ===== ACT ONE
noise(0,8.8,[500,7000],.05,.4,1.5); pad(0,9,[26,38,45],.8,500,1.2,1); boom(.05,.55); keys(.5,3.8,.14)
t=T(3.6); put(flt(rng.standard_normal(len(t)),'low',170)*np.exp(-t*1.3)*np.minimum(1,t*25),2.05,.95,.2,.4) # thunder, just after the flash
for x,m in((.8,74),(1.8,77),(2.8,76)): bell(x,m,.45)
hit(4,26,.75); keys(5.5,8.8,.1,.09)
for i,x in enumerate([.3,.8,1.2,1.5,1.75,1.95,2.1,2.25,2.4,2.55,2.7]): put(sfx('interface/'+['error_005.ogg','drop_002.ogg','glitch_002.ogg','error_006.ogg'][i%4]),5.5+x,.2+.012*i,rng.uniform(-.7,.7),.3); taiko(5.5+x,.3+.04*i,95)
ost(5.5,9,[26],.15,.6); riser(7,8.95,.8)
hit(9,26,.9); ost(10.5,13.5,[26,27],1.0,1.6,bar=1.5); drums(10.5,13.5,.75)
for k in range(3): # alarm, in time with the red pulse
    t=T(.75); put(flt(saw(hz(62+3*np.minimum(1,t*3)),t,.01),'low',1700)*env(t,.08,.3)[:,None],10.6+k,.12,0,.6)
noise(10.5,3,[60,300],.15); riser(12.3,14.95,1.1); hit(13.5,26,1.05); heart(15.2,.8)
# ===== ACT TWO
for i,x in enumerate([16,17,17.5,18,18.5,19,19.25]): put(sfx('impact/impactMetal_heavy_00%d.ogg'%(0,2,4)[i%3]),x,.3,(-.4,.4)[i%2],.7); put(sfx('ui/switch12.ogg'),x-.03,.4,0,.3); boom(x,.45+.05*i,50,1.4)
pad(16,3.7,[38,45,50],.7,900,1,.2); riser(17.8,19.48,.8); braam(19.5,26,.8,3,True); choir(19.5,2,[62,66,69,74],.6); pad(19.5,1.8,[50,54,57,62],.9,2600,.05,.4)
for i,(r,ch) in enumerate(((26,(50,57,62,65)),(22,(50,53,58,65)),(29,(48,53,57,65)),(24,(48,52,55,64)))): # hero theme, half time
    x=21+i; boom(x,.7); taiko(x+.5,.6); taiko(x+.75,.45,104); pad(x,1.25,(r+12,)+ch,1.0,2400,.05,.3); choir(x,1.2,[n+12 for n in ch],.45)
for x,m,d in((21,62,.7),(21.75,65,.25),(22,70,.7),(22.75,69,.25),(23,65,.5),(23.5,69,.5),(24,67,.5),(24.5,76,.5)): brass(x,m,d,1.1)
riser(24.2,24.98,.6)
roots=[26,26,22,22,29,29,24]
ost(25,32.5,[26,22,29,24],1.2,1.6); drums(25,32.5,.7)
for i in range(7): suck(25+i,.55,.25); braam(25+i,[26,22,29,24,26,22,29][i],.42,1.1); put(sfx('impact/impactPunch_heavy_00%d.ogg'%(i%5)),25+i,.35,0,.4)
hit(32.5,26,.85); keys(33.5,35,.16,.07); pad(33.5,2,[38,45,50,53],.6,900); put(sfx('ui/mouseclick1.ogg'),35.28,.55); riser(34.2,35.48,.6)
ost(33.5,35.5,[26],.2,.55)
braam(35.5,22,.7,2.4); ost(35.5,46.5,[22,29,24,26],.6,1.0); drums(35.5,43.5,.7); drums(43.5,46.5,.9,True)
for i in range(5): put(sfx('ui/switch14.ogg'),35.7+.33*i,.2,-.5+.25*i,.4)
for x,m,d in((37.5,65,.75),(38.25,67,.25),(38.5,69,1),(39.5,72,1),(40.5,70,1),(41.5,69,1),(42.5,72,.5),(43,74,.5),(43.5,77,1),(44.5,76,1),(45.5,74,.5),(46,76,.45)): brass(x,m,d,.8)
for x in(37.5,40.5,41.5,42.5,43.5): suck(x,.6,.3); boom(x,.7)
for i in range(9): put(sfx('casino/card-place-%d.ogg'%(i%4+1)),43.5+i/3,.4,(-.4,.4)[i%2],.3); taiko(43.5+i/3,.5,120)
riser(44.5,46.45,1); hit(46.5,26,1.05)
# ===== THE STANDOFF
for i in range(18): tick(48.25+i*.5,.7,i%2==0)
noise(48.25,10.6,[300,2500],.012,1,.5); pad(48.25,10.5,[26,33],.45,260,1.5,.2)
t=T(.95); f=hz(52+5*np.sin(np.linspace(0,2.6,len(t)))+.7*np.sin(2*np.pi*13*t)); put(flt(saw(1,np.cumsum(f)/SR,.003,2).mean(1)*(np.sin(2*np.pi*27*t)>.2),'band',[500,2600])*env(t,.1,.3),48.8,.16,-.6,.8) # door
for i in range(4): put(sfx('impact/footstep_wood_00%d.ogg'%i),49.75+i*.38,.5,-.5+.12*i,.7)
bell(51.1,86,1.5); bell(51.18,93,.8); boom(51.1,.3)
for x,m,d,m2 in((51.75,74,.42,None),(52.2,75,.3,None),(52.5,74,.5,69),(53,72,.42,None),(53.45,70,.3,None),(53.75,69,.5,65)): whistle(x,m,d,1,m2)
twang(51.75,38); twang(53,41); twang(54.25,34); twang(56.5,38,1.1); twang(57.25,45,1.1)
bell(54.25,81,1); boom(54.25,.35)
for x in np.concatenate([np.arange(54.5,56.5,.75),np.arange(56.5,58.6,.42)]): heart(x,.8 if x<56.5 else 1.1)
t=T(2.2); put(flt(saw(hz(69+1.2*(t/2.2)**2),t,.012),'low',5000)*((t/2.2)**2*(.6+.4*np.sin(2*np.pi*11*t)))[:,None],56.5,.11,0,.5) # string tremolo
put(sfx('ui/mouseclick1.ogg'),58.75,.95,0,.5)
# ===== FINALE
hit(59,26,1.1,False); ost(59,63,[26,22,29,24],1.0,1.25,bar=1); ost(59,63,[38,34,41,36],.45,.7,bar=1); drums(59,63,1.05,True)
for i,ch in enumerate(((62,65,69,74),(62,65,70,74),(65,69,72,77),(64,67,72,76))): choir(59+i,1.15,ch,.9); pad(59+i,1.1,[c-12 for c in ch],1.0,3200,.03,.15); boom(59+i,.8)
for x,m,d in((59,74,.75),(59.75,77,.5),(60.25,74,.5),(60.75,70,.5),(61.25,72,.5),(61.75,77,.5),(62.25,79,.25),(62.5,81,.45)): brass(x,m,d,1.15); brass(x,m-12,d,.9)
riser(60.5,62.98,1.2)
suck(63.75,1.2,.45); braam(63.75,26,1.35,4.6,True); braam(63.75,14,.7,4.6); choir(63.75,4.2,[62,66,69,74,78],1.3); pad(63.75,4.2,[50,57,62,66],1.0,2600,.03,1.5); put(sfx('impact/impactBell_heavy_000.ogg'),63.75,.4,0,1); bell(65.15,86,1); bell(65.3,90,.7)
hit(68,26,.7); noise(69.5,3.2,[300,2500],.012); [tick(69.5+i*.5,.6,i%2==0) for i in range(6)]
put(sfx('impact/footstep_wood_001.ogg'),69.95,.5,-.4,.5); put(sfx('impact/footstep_wood_003.ogg'),70.2,.5,-.2,.5); bell(70.45,86,1.5); bell(70.53,93,.8); twang(71.0,38,1.1); put(sfx('interface/drop_002.ogg'),71.0,.4,0,.3)
boom(72.75,1); pad(72.75,4,[38,45,50,54,57],1.0,1800,.1,2.4); choir(72.75,3.8,[62,66,69],.6)
for i,m in enumerate((74,78,81,86)): bell(72.75+i*.25,m,.8)
# ===== mix: hall reverb, mute the music for real silence, loudness, limiter
t=T(3.0); ir=np.stack([flt(rng.standard_normal(len(t)),'band',[180,6500])*np.exp(-t*2.3)*np.minimum(1,t/.02) for _ in'ab'],1); ir/=np.sqrt((ir**2).sum(0))
rv=np.stack([fftconvolve(wet[:,c],ir[:,c])[:len(mus)] for c in(0,1)],1); m=mus+.34*rv
def duck(a,b,g):
    w=np.ones(len(m)); n=int(.02*SR); i,j=int(a*SR),int(b*SR); w[i:j]=g; w[i-n:i]=np.linspace(1,g,n); w[j:j+n]=np.linspace(g,1,n); m[:]*=w[:,None]
duck(15.0,15.98,.35); duck(63.02,63.4,.06); duck(58.45,58.74,.35)
# master EQ for phone speakers: less sub, more body and presence, gentle glue compression
lowb=flt(m,'low',110,1); m=m-.52*lowb+.55*flt(m,'band',[220,900],1)+.75*flt(m,'high',1800,1)
from scipy.ndimage import uniform_filter1d as uf
lv=np.sqrt(np.maximum(0,uf((m**2).mean(1),int(.25*SR))))+1e-6; ref=np.percentile(lv,90); m*=(np.minimum(1.7,(ref/np.maximum(lv,ref*.05))**.2))[:,None]
tt=np.arange(len(m))/SR # level ride: the finale is the peak, the title lands just as hard
m*=10**(np.interp(tt,[0,15,16,46,48,58.5,58.95,63,63.4,68,68.3,77],[-2,-1,-1,0,3,3,1.5,2,3.5,1,1,1])/20)[:,None]
m=flt(flt(m,'high',34),'low',16500,4)[:N]; fade=np.ones(N); fade[-int(1.2*SR):]=np.linspace(1,0,int(1.2*SR))**1.5; m*=fade[:,None]
m*=float(os.environ.get('GAIN','1.0'))/np.sqrt((m[int(59*SR):int(63*SR)]**2).mean())*.24
def limit(x,c=.72): # look-ahead peak limiter
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    p=np.abs(x).max(1); g=np.minimum(1,c/np.maximum(maximum_filter1d(p,481),1e-9)); return x*uniform_filter1d(g,241)[:,None]
m=limit(np.tanh(m*1.05)/1.05,.74); print('peak',np.abs(m).max()); wavfile.write('score.wav',SR,(m*32767).astype(np.int16))
