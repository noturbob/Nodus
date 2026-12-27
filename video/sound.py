import math,random,wave,array
random.seed(4)
rate=48000
a=[0.]*(21*rate)
def hit(t,d,v,sw=False):
 n=int(rate*d)
 z=0
 for i in range(n):
  p=i/n
  z=.90*z+.1*random.uniform(-1,1)
  a[int(t*rate)+i]+=v*(z*math.sin(math.pi*p)**3 if sw else (z+.32*math.sin(i*.038*math.exp(-p*2)))*math.exp(-p*7))
for i in range(8):hit(.05+i*.052,.08,.52)
for t in [2.65,6.45,10.55,14.48,17.92]:hit(t,.66,.42,True);hit(t+.35,.48,.98)
for i in range(34):hit(7.48+i*.052,.04,random.uniform(.22,.49))
for t in [3.2,3.3,3.4,3.65,5.1,5.24,10.2,13.6,15.03,18.63]:hit(t,.18,1.1)
hit(11.8,1.7,.22,True)
with wave.open('fx.wav','wb') as w:
 w.setparams((1,2,rate,0,'NONE',''));w.writeframes(array.array('h',(int(31000*math.tanh(v)) for v in a)).tobytes())
