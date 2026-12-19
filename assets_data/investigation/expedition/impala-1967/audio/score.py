"""Rebuild the three original cassette loops using NumPy and ffmpeg."""
from pathlib import Path
import os, subprocess
import numpy as np

base = Path(__file__).resolve().parent
ff = os.getenv('FFMPEG', 'ffmpeg')
sr = 32000
rng = np.random.default_rng(1967)
tau = np.pi*2
N = sr*24
time = np.arange(N)/sr
freq = np.fft.rfftfreq(N,1/sr)


def noise(lo,hi):
    weights = np.exp(-((freq-(hi+lo)/2)/((hi-lo)*.35))**2)
    return np.fft.irfft(weights*np.fft.rfft(rng.normal(size=N)))*np.sqrt(sr/(hi-lo))


def add(at,sound):
    index = round(at*sr)%N
    length = min(len(sound),N-index)
    out[index:index+length]+=sound[:length]
    if length<len(sound): out[:len(sound)-length]+=sound[length:]


def note(at,key,v,d,mode):
    t=np.arange(int(d*sr))/sr
    hz=440*2**((key-69)/12)
    p=tau*hz*(t+.000064*np.sin(tau*4.1*t+rng.random()*tau))
    if mode=='bow':
        e=np.sin(t*np.pi/d)**1.55
        tone=np.sin(p)+.315*np.sin(2.003*p)+.18*np.sin(3.001*p)+.45*np.sin(.995*p+.4)
    elif mode=='bell':
        e=(1-np.exp(-t*515))*np.exp(-t*4/d)
        tone=np.sin(p)+.22*np.sin(2.017*p)+.3*np.sin(2.736*p)*np.exp(-t*7)+.09*np.sin(4.051*p)
    else:
        e=(1-np.exp(-t*140))*np.exp(-t*4/d)
        tone=np.sin(p)+.29*np.sin(2*p)+.1*np.sin(3*p)+.25*np.sin(p*4.012)*np.exp(-t*8)
    add(at,v*e*tone*np.minimum(1,(d-t)*21))


def save(name,echo,decay):
    # Wrap the early reflections, wow and reverb tail across the splice.
    imp=rng.normal(size=N)*np.exp(-time/decay)
    imp[:900]=0
    wet=np.fft.irfft(np.fft.rfft(out)*np.fft.rfft(imp))/np.linalg.norm(imp)
    mix=out+.22*np.roll(out,round(sr*echo))+.113*np.roll(out,round(sr*echo*2))+wet*.40
    offset=.000054*np.sin(tau*4.25*time)+.00028*np.sin(tau*11/24*time)
    mix=np.interp((time+offset)%24,time,mix)
    mix=np.tanh(.335*mix/mix.std())*.49+noise(3500,8600)*.0018
    proc=[ff,'-v','error','-f','f32le','-ar',str(sr),'-ac','1','-i','pipe:0','-b:a','96k','-y',str(base/(name+'.mp3'))]
    subprocess.run(proc,input=mix.astype('<f4').tobytes(),check=True)


out=np.zeros(N)
for bar,(root,chord) in enumerate([(33,[48,52,55,59]),(29,[45,48,52,55]),
                                  (36,[48,52,55,62]),(31,[47,50,55,57])]*2):
    start=bar*3
    for j,k in enumerate(chord):note(start-.82+.051*j,k,.125,4.7,'bow')
    for j in range(8):
        at=start+.375*j
        if j in (0,3,4,6):note(at,root+(12 if j==3 else 0),.53,1.04,'bass')
        if j in (0,4):
            t=np.arange(sr//2)/sr
            add(at,.46*np.sin(tau*(49*t-2*np.exp(-t*43)))*np.exp(-t*10))
        if j in (2,6):
            t=np.arange(sr//3)/sr
            add(at,.084*rng.normal(size=len(t))*np.exp(-t*21))
        if j%2:
            t=np.arange(sr//12)/sr
            add(at,.03*np.diff(rng.normal(size=len(t)+1))*np.exp(-t*67))
        if j in (1,3,6) or bar>=4:
            note(at+.009,chord[[0,1,2,3,2,1,3,1][j]]+12,.151,1.8,'pluck')
save('night-drive',.5625,.74)

out=noise(90,340)*.021
for j,k in enumerate([35,36,30,35]):
    note(j*6-2,k,.21,9,'bow')
    note(j*6-.6,k+19,.112,7,'bow')
    note(j*6+1.3,k+25,.092,6.1,'bow')
    note(j*6+1.22,k+37,.031,3.8,'bell')
for name,at,speed in [('cold',2,.89),('dont-turn',13,.92)]:
    src=base.parents[2]/'voice'/'processed'/(name+'.mp3')
    buf=subprocess.check_output([ff,'-v','error','-i',str(src),'-ar',str(sr),'-ac','1','-f','f32le','pipe:1'])
    dry=np.frombuffer(buf,dtype='<f4')
    voice=np.interp(np.arange(0,len(dry),speed),np.arange(len(dry)),dry)
    voice=voice/np.max(np.abs(voice))
    add(at-2,voice[::-1]*.167)
    add(at,voice*.84)
save('dead-air',.437,1.34)

out=np.zeros(N)
for j,key in enumerate([74,81,77,76,72,69,70,77,74,73,69,64,65,72,81,80,76,73,74,77,72,69,65,61]):
    at=j*.5
    note(at,key,.265,2.74,'bell')
    note(12+at,key-12,.253,3.18,'bell')
    if j%3==0:
        note(12+at,key+12,.119,2.4,'bell')
        for p in [0,12]:note(at+p-.35,key-24,.117,3.53,'bow')
save('side-b',.75,1.17)
