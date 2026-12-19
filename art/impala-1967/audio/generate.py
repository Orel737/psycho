"""Generate the mono 48 kHz car Foley library. Run with Python 3 + NumPy."""
from pathlib import Path
import wave
import numpy as np

OUT = Path(__file__).resolve().parents[3] / "assets_data/investigation/expedition/impala-1967/audio"
OUT.mkdir(parents=True, exist_ok=True)
SR = 48000
rng = np.random.default_rng(196711)
tau = 2*np.pi
def time(d):
    return np.arange(round(d*SR))/SR

def unit(x):
    return x/(np.max(np.abs(x))+1e-14)

def band(t,lo,hi):
    """Filtered excitation with tapered ends in frequency space."""
    f = np.fft.rfftfreq(t.size,1/SR)
    a = 1/np.sqrt((1+(lo/np.maximum(f,1))**6)*(1+(f/hi)**8))
    x = np.fft.irfft(np.fft.rfft(rng.normal(size=t.size))*a,n=t.size)
    return x/np.std(x)

def put(dest, start, source, loop=False):
    i = round(start*SR)
    if loop:
        i %= len(dest)
        if i+len(source)>len(dest):
            dest[:i+len(source)-len(dest)] += source[len(dest)-i:]
    end = min(i+len(source), len(dest))
    if i < end:
        dest[i:end] += source[:end-i]

def damp(t,attack,tail):
    return (1-np.exp(-t/attack))*np.exp(-t/tail)

def mech(freq,decay,force=1,tilt=.06):
    # Multiple shell and bracket modes plus asperity at the instant of contact.
    t = time(decay*7)
    phase = t+tilt*.011*(1-np.exp(-t/.011))
    x = np.zeros_like(t)
    for r,w in ((1,.95),(1.46,.66),(2.09,.47),(2.75,.3),(4.73,.29),(6.04,.12)):
        h = freq*r*rng.uniform(.965,1.035)
        if h < 14500:
            modal_loss = 1 if freq < 210 else .51 if freq < 500 else .26 if decay < .075 else .59
            x += w*np.sin(tau*h*phase+rng.uniform(-.8,.8))*damp(t,.00014,modal_loss*decay*rng.uniform(.75,1.16)/r**.45)
    x += 1.33*band(t,500,7300)*damp(t,.00014,.0017)
    if freq > 220:
        x += .95*band(t,freq*.64,freq*2.3)*damp(t,.0004,.37*decay)
    return force*unit(x)

def burst(tail,lo,hi,scale,attack=.0005):
    t=time(tail*7)
    return scale*band(t,lo,hi)*damp(t,attack,tail)

def finish(name,x,level,room=.09,loop=False):
    # Short, diffuse reflections of bare metal, padding and windshield.
    if room:
        t=time(.28)
        ir=band(t,120,4600)*damp(t,.01,.041)
        ir[:round(.006*SR)]=0
        ir=ir/np.linalg.norm(ir)
        for d,w in [(.0061,.45),(.0127,-.5),(.0184,.37),(.036,.23)]:
            ir[round(d*SR)]+=w
        n=len(x)+len(ir)-1
        x=x+room*np.fft.irfft(np.fft.rfft(x,n)*np.fft.rfft(ir,n),n)[:len(x)]
    x-=x.mean()
    if not loop:
        x[:24]*=np.linspace(0,1,24)
        x[-1200:]*=np.linspace(1,0,1200)
    x=level*unit(np.tanh(unit(x)*1.45))
    assert np.isfinite(x).all() and np.max(np.abs(x))<.99
    if loop:
        assert abs(x[0]-x[-1])<4*np.std(np.diff(x)), name
    with wave.open(str(OUT/(name+'.wav')),'wb') as out:
        out.setparams((1,2,SR,0,'NONE',''))
        out.writeframes(np.round(32767*x).astype('<i2').tobytes())
    print(f'{name:<16} {len(x)/SR:5.2f}s {20*np.log10(np.std(x)):5.1f} dBFS RMS')

def events(d,hits):
    x = np.zeros_like(time(d))
    for delay, hz, decay, force in hits:
        put(x,delay,mech(hz,decay,force))
    return x

# Two-stage steel latch. Body pressure arrives just before the striker.
x=events(1.25,[(.003,1350,.013,.49),(.012,355,.033,.72),(.014,73,.095,1.4),
               (.02,145,.085,.96),(.035,2140,.011,.51),(.052,330,.051,.41),
               (.076,730,.039,.35),(.103,215,.079,.25),(.152,1320,.02,.12),(.183,685,.05,.07)])
put(x,.001,burst(.042,33,233,1.12,.003))
put(x,.009,burst(.029,210,1000,.79))
put(x,.015,burst(.049,403,6000,.34))
put(x,.094,burst(.057,63,172,.49))
finish('door_slam',x,.94,.3)
x=events(.75,[(.0,1427,.017,.58),(.009,650,.029,.46),(.029,361,.026,.4),
              (.112,261,.032,.88),(.123,104,.075,.76),(.134,2078,.027,.54),(.173,590,.043,.34)])
put(x,.012,burst(.034,150,2200,.21))
put(x,.118,burst(.046,140,510,.45))
finish('door_open',x,.58,.19)

def friction(d, hz, rough, body):
    t=time(d)
    # Slow and abrupt stick-slip variations give each stroke a different voice.
    jitter=band(t,4,39)
    speed=.28+.19*np.sin(tau*2.33*t)+.09*jitter
    phi=tau*np.cumsum(hz*(1+speed*.19+band(t,19,165)*.012))/SR
    bend=np.sin(phi)+.33*np.sin(phi*2.02)+.27*np.sin(phi*2.98+.45*jitter)
    flutter=np.clip(.53+band(t,3,10)*.25+.16*jitter,.01,1.2)
    env=np.sin(np.pi*t/d)**.9*flutter
    return env*(bend+.73*rough*band(t,hz*.8,hz*5)+.46*body*band(t,56,390))
x=events(1.25,[(.027,302,.041,.38),(.31,510,.036,.27),(.892,239,.052,.56),(.935,536,.025,.33)])
put(x,.047,friction(.79,496,.55,.46))
put(x,.293,.61*friction(.63,988,.64,.68))
put(x,.472,.31*friction(.34,1835,.26,.26))
put(x,.613,.57*friction(.35,266,.66,.58))
finish('hinge',x,.33,.12)
x=np.zeros_like(time(.625))
put(x,0,.89*friction(.39,367,.72,1.4))
put(x,.12,.65*friction(.29,773,.75,.55))
put(x,.08,burst(.063,200,4900,.7,.021))
finish('seal',x,.24)
x=events(1.5,[(.035,130,.097,.34),(.089,216,.121,.46),(.14,426,.139,.24),(.32,309,.121,.23),(.76,436,.107,.15)])
put(x,0,.38*friction(.85,229,.57,.95))
put(x,.014,burst(.102,51,220,.49,.053))
put(x,.051,burst(.112,685,5300,.14,.046))
put(x,.123,.42*friction(.27,728,.42,.61))
put(x,.653,.46*friction(.409,350,.53,1.12))
put(x,.225,.57*friction(.231,578,.26,.43))
finish('seat',x,.34,.13)

finish('key',events(.75,[(0,2390,.037,.46),(.029,3750,.062,.42),(.056,3170,.058,.35),
                         (.143,703,.025,.85),(.157,1344,.026,.58),(.198,520,.029,.48),
                         (.284,2573,.044,.41),(.316,3861,.043,.3)]),.35)
finish('radio_click',events(.25,[(0,765,.014,.88),(.004,2143,.006,.68),(.033,377,.017,.54),
                             (.045,1082,.009,.37)]),.43)
finish('cassette',events(.875,[(0,930,.027,.37),(.066,624,.022,.34),(.13,511,.021,.46),
                              (.156,1905,.012,.21),(.237,242,.023,.8),(.255,644,.025,.6),
                              (.317,385,.018,.25),(.412,1507,.017,.39)]),.46)
t=time(4)
x=(band(t,350,3300)+.16*band(t,6700,8100))*(1+.12*band(t,3,15))
for i in range(33):
    put(x,rng.uniform(0,4),burst(.0015,450,8600,rng.uniform(.6,2.9)),True)
x+=.19*np.sin(tau*947*t+.88*np.sin(tau*1.25*t))*(.38+.37*np.sin(tau*1.5*t))
finish('radio_static',x,.27,0,True)

# Cross-plane V8, distinct banks, manifold impulses, exhaust resonance and fan.
def v8(t,rpm,loop=False):
    cycles=np.cumsum(rpm/120)/SR
    if loop:
        cycles*=round(cycles[-1])/cycles[-1]
    x=np.zeros_like(t)
    p=time(.306)
    for i,s in enumerate(np.interp(np.arange(0,cycles[-1]-.0001,.125),cycles,t)):
        left=i%8 in (0,3,5,6)
        amp=rng.uniform(.79,1.12)*(1 if left else .83)
        f=rng.uniform(.97,1.04)*(1.03 if left else .98)
        # Crank pulse and a small, delayed reflection from the second pipe.
        pressure=(np.sin(tau*f*(45*p+.24*(1-np.exp(-p/.004))))*damp(p,.0014,.032)
                  + .44*np.sin(tau*86*f*p)*damp(p,.001,.017)
                  + .31*np.sin(tau*144*f*p)*damp(p,.0006,.015)
                  + .18*np.sin(tau*271*f*p)*damp(p,.00042,.007))
        pressure+=.36*band(p,105,490)*damp(p,.001,.013)+.115*band(p,490,3050)*damp(p,.0003,.009)
        start=s+(.0014 if left else .003)+rng.uniform(-.0006,.0006)
        put(x,start,pressure*amp,loop)
        put(x,start+.0062,pressure*(-.23*amp),loop)
    x+=.18*np.sin(tau*cycles*4)+.08*band(t,49,142)+.041*band(t,165,485)+.023*band(t,450,3220)
    return np.tanh(1.32*x)

t=time(6)
rpm=672+13*np.sin(t*tau*1.5)+12*band(t,1,4)+7*band(t,4,15)
finish('idle',v8(t,rpm,True),.235,0,True)
t=time(1.25)
x=events(1.25,[(0,262,.039,.74),(.021,570,.026,.49),(.091,128,.032,.45),(.855,1389,.023,.4)])
speed=np.interp(t,[0,.073,.214,.63,.81,.93,1.25],[0,.45,.79,.88,1,1.63,.22])
compression=np.cumsum(speed*14)/SR
speed*=1+.146*np.sin(tau*compression)+.016*band(t,5,90)
phi=tau*np.cumsum(428*speed)/SR
gate=np.interp(t,[0,.062,.158,.835,.965,1.25],[0,0,1,1,0,0])
x+=gate*(.81+.22*np.cos(tau*compression))*(.147*np.sin(phi)+.108*np.sin(2*phi)
   +.124*np.sin(phi*.268)+.144*band(t,180,1370)+.049*band(t,780,4400))
for s in np.interp(np.arange(1,10),compression,t):
    put(x,s,mech(88,.025,.39))
b=time(.485)
x[-len(b):]+=v8(b,np.interp(b,[0,.135,.31,.485],[280,1240,918,674]))*np.interp(b,[0,.062,.22,.485],[0,.94,.76,.28])
finish('starter',x,.57,.085)

t=time(1.25)
x=v8(t,np.interp(t,[0,.1,.32,.51,1.25],[670,620,410,91,0]))
x*=np.interp(t,[0,.017,.27,.46,.58,1.25],[.13,1,.69,.32,0,0])
x+=events(1.25,[(0,920,.019,.6),(.092,324,.026,.21),(.334,93,.065,.43),(.457,131,.082,.67),(.524,393,.069,.35),(.643,218,.051,.13)])
finish('shutdown',x,.38,.17)
x=events(8,[(.037,227,.093,.5),(.256,119,.078,.28),(.459,525,.082,.16),(.93,1796,.088,.43),
            (1.06,2420,.084,.27),(1.97,1206,.105,.36),(2.19,831,.045,.16),(3.72,1878,.083,.31),
            (4.89,2423,.079,.2),(6.816,1337,.101,.16)])
put(x,.042,.09*friction(.505,178,.46,.71))
put(x,.636,.04*friction(.264,184,.45,.83))
finish('cooling',x,.129,.22)
