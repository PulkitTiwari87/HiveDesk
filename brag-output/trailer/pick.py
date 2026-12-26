"""Choose the clearest take of every line in the saved voice.  python pick.py <takes folder> <out folder> [line=take ...]
Takes come from My Voice/say.py (01-1.wav ...). Uses whisper to check the words, and the length against each line's slot."""
import sys, re, os, glob, difflib, numpy as np, soundfile as sf, librosa, whisper
src,out,*force=sys.argv[1:]; force=dict(map(int,f.split('=')) for f in force); os.makedirs(out,exist_ok=True)
L=eval(re.search(r'LINES=(\[.*?\])\nif',open('narrate.py',encoding='utf-8').read(),re.S).group(1))
W=None if len(force)==len(L) else whisper.load_model('D:/Claude Code/My Voice/models/whisper/small.en.pt',device='cpu')  # every line chosen: nothing to check
norm=lambda s: re.sub(r'[^a-z0-9]','',s.lower().replace('11','eleven').replace('10','ten').replace('1 ','one ').replace('windows','windows'))
for i,(a,b,t,_) in enumerate(L):
    rows=[]
    for p in sorted(glob.glob(f'{src}/{i+1:02}-*.wav')):
        x,sr=sf.read(p); r=librosa.feature.rms(y=x,frame_length=1024,hop_length=256)[0]; on=np.flatnonzero(r>r.max()*.035)
        x=x[max(0,on[0]*256-int(.05*sr)):on[-1]*256+int(.09*sr)]; k=int(.01*sr); x[:k]*=np.linspace(0,1,k); x[-2*k:]*=np.linspace(1,0,2*k)
        if i+1 in force:
            if p.endswith(f'-{force[i+1]}.wav'): sf.write(f'{out}/line-{i:02}.wav',x.astype(np.float32),sr,subtype='FLOAT'); print(f'{i+1:02} take {force[i+1]}  {len(x)/sr:.2f}s of {b-a:.1f}  {t}')
            continue
        y=np.pad(librosa.resample(x,orig_sr=sr,target_sr=16000),8000).astype(np.float32)
        h=W.transcribe(y,fp16=False,temperature=0,condition_on_previous_text=False); said=h['text'].strip()
        lp=np.mean([s['avg_logprob'] for s in h['segments']]) if h['segments'] else -9
        f=librosa.pyin(x,fmin=60,fmax=350,sr=sr)[0]; f=f[~np.isnan(f)]; d=len(x)/sr
        ok=difflib.SequenceMatcher(None,norm(said),norm(t)).ratio(); over=max(0,d/(b-a)-1)
        rows.append((3*ok+lp-3*over,p,x,sr,d,said,ok,lp,np.median(f) if len(f) else 0,np.std(12*np.log2(f/np.median(f))) if len(f) else 0))
    if i+1 in force: continue
    best=max(rows,key=lambda r:r[0])
    print(f'{i+1:02} slot {b-a:.1f}  {t}')
    for r in rows: print(f"   {'>' if r is best else ' '} {os.path.basename(r[1])} {r[4]:.2f}s  match {r[6]:.2f} sure {r[7]:.2f} pitch {r[8]:.0f}Hz lively {r[9]:.1f}  {r[5]}")
    sf.write(f'{out}/line-{i:02}.wav',best[2].astype(np.float32),best[3],subtype='FLOAT')
