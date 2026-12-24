import ctypes,sys,wave,numpy as np,espeakng_loader as L
lib=ctypes.CDLL(L.get_library_path());buf=[]
CB=ctypes.CFUNCTYPE(ctypes.c_int,ctypes.POINTER(ctypes.c_short),ctypes.c_int,ctypes.c_void_p)
@CB
def cb(w,n,e):
    if n>0 and w: buf.append(np.ctypeslib.as_array(w,(n,)).copy())
    return 0
sr=lib.espeak_Initialize(2,0,L.get_data_path().encode(),0);lib.espeak_SetSynthCallback(cb)
def say(t,v):
    buf.clear();r=lib.espeak_SetVoiceByName(v.encode());b=t.encode();lib.espeak_Synth(b,len(b)+1,0,1,0,1,None,None);lib.espeak_Synchronize();return r,np.concatenate(buf)
if __name__=="__main__":
    for t,v in [("That was my father's watch.","en-us"),("นั่นมันนาฬิกาของพ่อฉัน","th")]:
        r,a=say(t,v);print(sr,r,len(a)/sr)
