import sys,json,wave,subprocess,numpy as np
sys.path.insert(0,'/tmp');from es import say
sr=22050;S=json.load(open('story.json'));T0,SL,END=3.0,5.5,4.0
rng=np.random.default_rng(1)
def bed(n,ep):
    t=np.arange(n)/sr;w=np.cumsum(rng.standard_normal(n));k=2000
    w-=np.convolve(w,np.ones(k)/k,'same');w/=abs(w).max()
    x=.10*w*(.6+.4*np.sin(t*.9))
    for i,f in enumerate((55,82.4,110,130.8)): x+=.022*np.sin(2*np.pi*f*t+i)*(.5+.5*np.sin(t*.25+i))
    for b in np.arange(1,n/sr-1,8.25):
        m=t>b;x[m]+=.05*np.sin(2*np.pi*[329.6,293.7,261.6][ep%3]*(t[m]-b))*np.exp(-1.6*(t[m]-b))
    f=np.minimum(1,np.minimum(t/1.5,(n/sr-t)/2));return x*f
for e in S:
    N=int((T0+SL*len(e['lines'])+END)*sr);b=bed(N,e['id']);e['dur']=N/sr;talk=[]
    for lang in ['en']+(['th'] if e['th'] else []):
        x=b.copy()
        for i,l in enumerate(e['lines']):
            a=None
            v={'en':{'P':'en-us+f3','D':'en-us+m3'},'th':{'P':'th+f3','D':'th+m3'}}[lang][l[0]]
            r,a=say(l[2] if lang=='en' else l[3],v);assert r==0
            a=a/32768;d=len(a)/sr;print(e['id'],lang,i,round(d,2),'TOO LONG' if d>SL-.2 else '')
            s=int((T0+SL*i)*sr);x[s:s+len(a)]+=a/abs(a).max()*.6
            if lang=='en': talk.append(d)
            else: talk[i]=max(talk[i],d)
        w=wave.open('t.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes());w.close()
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i','t.wav','-b:a','64k',f'ep{e["id"]}-{lang}.mp3'],check=True)
    e['talk']=talk
json.dump(S,open('timed.json','w'),ensure_ascii=False)
