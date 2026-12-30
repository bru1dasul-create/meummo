# A FORMA do herói: campo de distância (escultura) + malha em anéis projetada nele. Tudo em cm, pose de modelagem, Y para cima, frente +Z, esquerda +X.
import json, numpy as np, os
AQUI=os.path.dirname(os.path.abspath(__file__))
ANIM=json.load(open(AQUI+'/anim.json')); BIND=ANIM['bind']
v3=lambda *a: np.array(a,float)
nz=lambda v: v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def base(fr): # base destra: a, b, a×b nas colunas
    a=nz(np.array(fr['a'])); b=np.array(fr['b']); b=nz(b-a*(a@b)); return np.stack([a,b,np.cross(a,b)],1)
# ---------------- campo de distância
def ell(p,c,r,R=None):
    q=p-np.asarray(c,float); q=q@R if R is not None else q; r=np.asarray(r,float)
    k0=np.linalg.norm(q/r,axis=1); k1=np.linalg.norm(q/r**2,axis=1); return np.where(k1<1e-9,-r.min(),k0*(k0-1)/np.maximum(k1,1e-9))
def cone(p,a,b,ra,rb):
    a=np.asarray(a,float); ba=np.asarray(b,float)-a; h=np.clip((p-a)@ba/(ba@ba),0,1); return np.linalg.norm(p-a-h[:,None]*ba,axis=1)-(ra+(rb-ra)*h)
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b+(a-b)*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def uni(k,*d):
    r=d[0]
    for x in d[1:]: r=smin(r,x,k)
    return r
half=lambda p: np.stack([np.abs(p[:,0]),p[:,1],p[:,2]],1)
def grad(f,p,e=.35):
    g=np.zeros_like(p)
    for i in range(3):
        d=np.zeros(3); d[i]=e; g[:,i]=f(p+d)-f(p-d)
    return nz(g)
def snap(f,p,it=8,rate=.9):
    p=p.copy()
    for _ in range(it): p-=grad(f,p)*np.clip(f(p),-3,3)[:,None]*rate
    return p
def cast(f,c,dirs,rmax,step=.25):
    """Da origem para fora, a primeira saída da superfície (limite rmax por raio)."""
    c=np.broadcast_to(c,dirs.shape); n=len(dirs); rmax=np.broadcast_to(rmax,(n,)).astype(float); r=np.zeros(n); out=np.full(n,np.nan)
    t=np.arange(0,rmax.max()+step,step)
    prev=f(c+dirs*0)
    for a in t[1:]:
        cur=f(c+dirs*a); hit=np.isnan(out)&(cur>0); out[hit]=a-step*np.clip(cur[hit]/np.maximum(cur[hit]-prev[hit],1e-6),0,1); prev=cur
    out=np.where(np.isnan(out),rmax,np.minimum(out,rmax)); return c+dirs*out[:,None]
# ---------------- corpo
S=np.array(BIND['upperArmE']['o']); E_=np.array(BIND['forearmE']['o']); W=np.array(BIND['handE']['o'])
UA=base(BIND['upperArmE']); FA=base(BIND['forearmE']); LUA=np.linalg.norm(E_-S); LFA=np.linalg.norm(W-E_)
HIP=np.array(BIND['thighE']['o']); KN=np.array(BIND['shinE']['o']); AN=np.array(BIND['footE']['o'])
UAout=UA[:,2] if UA[0,2]>0 else -UA[:,2]
FAout=FA[:,2] if FA[0,2]>0 else -FA[:,2]
at=lambda o,B,out,a,f,ou: o+B[:,0]*a+B[:,1]*f+out*ou
def torso_f(q):
    d=uni(4.0, ell(q,(0,109,.4),(13.2,18,9.6)), ell(q,(0,98,.3),(14,11,10.4)), ell(q,(0,126.5,-.2),(14.6,14.5,11)), ell(q,(8.1,126.5,-3.4),(8.6,14.5,8.0)),
        ell(q,(0,134.5,-5),(14,9,7.6)), cone(q,(0,137,-1.2),(15.5,136.6,-1.4),6.4,6.0))
    d=smin(d,cone(q,(2.2,150.5,-3.2),(14.5,140.6,-2.2),5.2,4.4),5)
    d=smin(d,cone(q,(0,141,-2.4),(0,158,-.8),7.0,6.2),3.4)
    d=smin(d,ell(q,(7.4,130.2,6.6),(8.6,7.2,5.6)),1.6)          # peitoral
    d=smin(d,ell(q,(6.6,131,-10.6),(6,8,3)),2.5)                # escápula
    d=smax(d,-cone(q,(0,137,14.6),(0,122,14.2),2.2,1.8),1.6)    # vão do peito
    d=smax(d,-cone(q,(0,138,-16.2),(0,106,-12.6),2.6,2.6),2.6)  # canal da coluna
    return d
def braco_f(q):
    d=uni(2.6, cone(q,S,E_,5.7,4.4), ell(q,at(S,UA,UAout,3.4,0,2.0),(9.4,7.7,7.0),np.stack([UA[:,0],UA[:,1],UAout],1)))
    d=smin(d,ell(q,at(S,UA,UAout,17.0,2.9,.2),(8.8,5.0,5.4),np.stack([UA[:,0],UA[:,1],UAout],1)),1.6)
    d=smin(d,ell(q,at(S,UA,UAout,14.8,-3.0,.4),(10.4,5.0,5.6),np.stack([UA[:,0],UA[:,1],UAout],1)),1.8)
    fr=np.stack([FA[:,0],FA[:,1],FAout],1)
    fo=uni(2.4, cone(q,E_,W,4.4,2.9), ell(q,at(E_,FA,FAout,6.4,.7,1.1),(10.4,5.5,6.2),fr))
    return smin(d,fo,2.4)
def corpo(p):
    q=half(p); return smin(torso_f(q),braco_f(q),3.4)
def tronco(p):
    q=half(p); return smin(torso_f(q),ell(q,at(S,UA,UAout,1,0,0),(8,6.6,6.6)),3.4)
FT=BIND['footE']; FB=base(FT); # a = frente do pé, b = cima
FS=np.cross(FB[:,1],FB[:,0]); FS=FS if FS[0]<0 else -FS # para dentro
pe=lambda f,u,s: AN+FB[:,0]*f+FB[:,1]*u+FS*s
def perna(p):
    q=half(p); a=KN; b=AN; ax=nz(b-a); L=np.linalg.norm(b-a); T=lambda t,f,o: a+ax*L*t+v3(0,0,1)*f+v3(1,0,0)*o
    d=uni(2.4, cone(q,HIP,KN,8,4.9), cone(q,KN,AN,4.9,3.2), ell(q,T(.27,-2.7,.2),(6.4,10.6,5.9)), ell(q,T(.12,1.6,0),(4.2,6,3.6)))
    d=uni(1.6,d, cone(q,pe(-3.4,-3.4,0),pe(-1.6,1,0),2.9,2.2), cone(q,pe(1.5,-.6,.2),pe(8.5,-3.4,.5),3.3,2.5), cone(q,pe(-3,-3.8,-.4),pe(9,-4.5,-2.5),2.3,1.9), cone(q,pe(-3,-3.8,.6),pe(10,-4.3,2.4),2.4,2.1))
    d=smin(d,cone(q,pe(10,-4.6,2.7),pe(15.4,-5.0,2.9),1.9,1.45),1.0)
    d=smin(d,cone(q,pe(9.2,-4.9,-2.6),pe(12.4,-5.3,-3.6),1.7,1.0),1.0); d=smin(d,cone(q,pe(10,-4.8,-.4),pe(14.4,-5.2,-.9),1.75,1.15),1.0)
    return d
# ---------------- cabeça
HS=.69; HC=np.array(BIND['head']['o'])+v3(0,1.6,0)
hp=lambda x,f,u: HC+HS*v3(x,u,f)
def cabeca(p,barba=True):
    q=(half(p)-HC)/HS; q=np.stack([q[:,0],q[:,2],q[:,1]],1) # x, frente, cima
    s=lambda x,f,u,r: np.linalg.norm(q-v3(x,f,u),axis=1)-r
    d=uni(4.0, s(0,-.4,1.8,11.3), s(0,-1.5,4.5,9.6), s(0,-3.8,.8,11), s(0,6.4,4.8,7.6), s(5.6,7.6,-3.4,5.0), s(3.6,5.0,-9.6,5.2), s(0,8.2,-9,5.6), s(0,7.2,-3.4,6.2), s(0,7.6,1.4,6.4), ell(q,(0,8.6,-14),(5.2,5,4.4)))
    d=smax(d,-ell(q,(5.3,15.2,-1.4),(3.5,3.4,2.0)),1.6)          # a cova do olho
    d=smin(d,cone(q,(1.2,12.7,2.2),(8.2,10.3,2.9),1.7,1.5),1.3)  # sobrancelha
    d=smin(d,cone(q,(0,12.6,1.6),(0,15.6,-5.7),1.3,1.95),1.4)    # nariz
    d=smin(d,s(1.8,13.8,-6.3,1.4),1.0)
    if barba:
        b=uni(2.2, cone(q,(8.6,2.6,-6.5),(5.6,8,-14.2),2.7,4.4), cone(q,(0,9.6,-15.6),(3,9.2,-15.4),4.6,4.4), cone(q,(0,13.2,-9.0),(4.8,11.2,-11.5),1.7,2.4))
        d=smin(d,b,.9)
        d=smin(d,cone(q,(0,13.7,-11.9),(1.8,13.3,-11.9),1.0,.8),.7)
    return d
CAPc=np.array([0,-.2,3.0]); CAPa=np.array([12.6,15.4,14.2])*1.0
def cap_pt(phi,z,grow=0):
    s=np.sqrt(max(0,1-((z-CAPc[2])/CAPa[2])**2)); return hp((CAPa[0]+grow)*s*np.sin(phi),CAPc[1]+(CAPa[1]+grow)*s*np.cos(phi),z)
