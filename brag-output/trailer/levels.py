import numpy as np; from scipy.io import wavfile; from scipy.signal import butter,sosfilt
sr,x=wavfile.read('score.wav'); x=x.astype(float).mean(1)/32768
h=sosfilt(butter(4,300,'high',fs=sr,output='sos'),x) # what a phone speaker reproduces
db=lambda v:20*np.log10(np.sqrt((v**2).mean())+1e-9)
for n,a,b in(('lonely',0,4),('alone',5.5,9),('swarm',10.5,13.5),('silence',15.3,15.9),('lights',16,19.5),('walk',21,25),('cast',25,32),('build',37.5,46),('standoff',49,51),('eyes',51.75,54),('press',57,58.6),('finale',59,63),('gap',63.15,63.4),('title',63.75,66),('stinger',69.5,72.5),('end',72.75,75)):
    s=slice(int(a*sr),int(b*sr)); print(f'{n:9}{db(x[s]):7.1f} full {db(h[s]):7.1f} >300Hz')
