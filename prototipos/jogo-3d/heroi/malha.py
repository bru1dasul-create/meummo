# A MALHA: peças em anéis (grade de pontos), pesos dos ossos e recortes da textura.
from forma import *
BONES=['pelvis','coluna','peito','pescoco','cabeca']+[b+s for s in 'ED' for b in ('ombro','braco','bracoG','cotovelo','antebraco','antebracoG','mao','dedos','dedos2','polegar','quadril','coxa','joelho','canela','pe','ponta')]
BI={b:i for i,b in enumerate(BONES)}
ss=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
class Parte:
    def __init__(s,nome,P,pesos,uv=(1,1),normal=None,fechado=True,tam=None,furo=None,dens=1.,espelho=None,capas=(False,False),liso=True,seg='pele',plano=None):
        s.nome=nome; s.P=np.asarray(P,float); s.R,s.C=s.P.shape[:2]; s.pesos=pesos; s.normal=normal; s.fechado=fechado; s.furo=furo or set(); s.dens=dens; s.espelho=espelho; s.capas=capas; s.liso=liso; s.seg=seg; s.plano=plano
PARTES=[]; add_=lambda *a,**k: (PARTES.append(Parte(*a,**k)),PARTES[-1])[1]
def cadeia(x,marcos):
    """pesos ao longo de um eixo: marcos = [(pos, osso)], linear-suave entre vizinhos."""
    out=[]
    for v in np.atleast_1d(x):
        d={}
        if v<=marcos[0][0]: d={marcos[0][1]:1.}
        elif v>=marcos[-1][0]: d={marcos[-1][1]:1.}
        else:
            for (a,ba),(b,bb) in zip(marcos,marcos[1:]):
                if a<=v<=b: t=float(ss(a,b,v)) if b>a else 1.; d={}; d[ba]=d.get(ba,0)+1-t; d[bb]=d.get(bb,0)+t; break
        out.append(d)
    return out
def mistura(A,B,t): return [{k:a.get(k,0)*(1-u)+b.get(k,0)*u for k in {*a,*b}} for a,b,u in zip(A,B,np.broadcast_to(t,(len(A),)))]
def espelha(P): P=np.asarray(P,float); Q=P[:,(-np.arange(P.shape[1]))%P.shape[1]].copy(); Q[...,0]*=-1; return Q
def pesos_esp(f): return lambda p: [{(k[:-1]+'D' if k[-1]=='E' else k):v for k,v in d.items()} for d in f(p*v3(-1,1,1))]
def lados(nome,P,pesos,junto=False,**k):
    """A peça da esquerda e a da direita (espelhada). junto=True: as duas usam o mesmo pedaço da textura."""
    add_(nome+'E',P,pesos,**k); add_(nome+'D',espelha(P),pesos_esp(pesos),espelho=nome+'E' if junto else None,**k)
# ================= pesos do corpo
def w_tronco(p):
    base_=cadeia(p[:,1],[(102.2,'pelvis'),(110,'coluna'),(119,'peito'),(141,'peito'),(150,'pescoco'),(157,'cabeca')])
    q=half(p); lad=np.where(p[:,0]>0,'E','D'); d=(q-S)@nz(v3(1,.08,0)); 
    u=ss(-8,6.5,d)*ss(8.5,14.5,q[:,0])*ss(125,135,q[:,1])
    out=[]
    for b,x,l in zip(base_,u,lad):
        if x<=0: out.append(b); continue
        a={'ombro'+l:1-abs(2*x-1)} if x<=.5 else {'ombro'+l:2-2*x,'braco'+l:2*x-1}
        k=min(1,2*x); m={kk:v*(1-k) for kk,v in b.items()}
        for kk,v in a.items(): m[kk]=m.get(kk,0)+v*(k if x<=.5 else 1)
        t=sum(m.values()); out.append({kk:v/t for kk,v in m.items()})
    return out
def w_braco(p):
    t=(p-S)@UA[:,0]; f=(p-E_)@FA[:,0]
    A=w_tronco(p); B=cadeia(t,[(5,'bracoE'),(20,'bracoGE')]); an_=np.arange(len(p))//12; M=mistura(A,B,ss(2,9,t)*ss(0,4,an_))
    C=cadeia(f,[(-5.5,'bracoGE'),(0,'cotoveloE'),(5.5,'antebracoE'),(12,'antebracoE'),(21,'antebracoGE'),(26.5,'maoE')])
    return mistura(M,C,ss(19,21,t+0*f)*(1.) )
# ================= TRONCO: 20 colunas (0 = meio das costas, 5 = lado esquerdo, 10 = meio da frente), furo do braço nas colunas 4..6
ang=np.array([0,20,40,58,74,90,106,122,140,160,180.])
th=np.radians(np.concatenate([ang,360-ang[-2:0:-1]])) # 20 ângulos a partir das costas, indo pela esquerda
linhas=[ # y nas costas, lado, frente, raio x, z costas, z frente
 (97,97,97,12.6,-10,10),(102.5,102.5,102,12.6,-9.6,10),(107,107,106.5,12.4,-9.4,10),(111.5,111.5,111,12.6,-9.6,10),(116,116,115.5,13.4,-10.2,10.4),(121,120.6,120,14.6,-11,11),
 (126.5,125.2,125,15.8,-12,12.4),(131.5,129.6,130,16.6,-12.6,12.8),(136.5,134.6,134.5,16.8,-12.4,11),(141,139.2,138.4,15.4,-11.4,8.4),(145,144.0,141.2,11.4,-10,6.0),(148.5,147.6,143.4,8,-8.6,4.6),(152,151.5,147.5,6.6,-6.8,5.4),(160,159,155,6.4,-6,6)]
P=np.zeros((len(linhas),20,3))
for r,(yb,ys,yf,rx,zb,zf) in enumerate(linhas):
    c,sn=np.cos(th),np.sin(th) # c=1 costas
    y=np.where(c>0,ys+(yb-ys)*c**2,ys+(yf-ys)*c**2); z=np.where(c>0,zb*np.abs(c)**.85,zf*np.abs(c)**.85); P[r]=np.stack([np.sign(sn)*rx*np.abs(sn)**.8,y,z],1)
HR0,HR1=6,10; furo={(r,c) for r in range(HR0,HR1) for c in (4,5,14,15)}
pt=P.reshape(-1,3); pt=snap(tronco,pt); P=pt.reshape(P.shape); P[:,0,0]=P[:,10,0]=0
# laço do furo (esquerda): frente de baixo para cima, alto, costas de cima para baixo, baixo
laco=[(r,6) for r in range(HR0,HR1+1)]+[(HR1,5)]+[(r,4) for r in range(HR1,HR0-1,-1)]+[(HR0,5)]
# põe o laço num anel redondo em volta da entrada do braço
cen=v3(15.7,133.2,-1.2); nrm=nz(v3(.99,-.07,0)); up=nz(v3(.05,1,0)-nrm*(v3(.05,1,0)@nrm)); fz=np.cross(nrm,up); fz=fz if fz[2]>0 else -fz
Pl=np.array([P[a] for a in laco]); an0=np.arctan2((Pl-cen)@up,(Pl-cen)@fz)
alvo=np.radians(np.array([-52,-26,0,28,58,90,122,152,180,206,232,270.])); alvo=alvo
an=np.radians(np.array([-50,-24,2,30,60,90,120,150,178,204,230,270.]))
dirs=np.cos(an)[:,None]*fz+np.sin(an)[:,None]*up; rm=np.interp(np.degrees(an)%360,[0,90,180,230,270,310,360],[13,11,13,11.5,9.8,11.5,13])
L0=cast(corpo,cen,dirs,rm)
for k,(r,c) in enumerate(laco): P[r,c]=L0[k]; P[r,(20-c)%20]=L0[k]*v3(-1,1,1)
# relaxa a malha do tronco em volta do furo e volta para a superfície
livre=[(r,c) for r in range(2,12) for c in range(20) if (r,c) not in {(a,b) for a,b in laco}|{(a,(20-b)%20) for a,b in laco} and not (c in (5,15) and HR0<r<HR1)]
for it in range(10):
    Q=P.copy()
    for r,c in livre: Q[r,c]=.45*P[r,c]+.55*(P[r-1,c]+P[r+1,c]+P[r,(c+1)%20]+P[r,c-1])/4*v3(0 if c in(0,10) else 1,1,1)
    i=np.array(livre); Q[i[:,0],i[:,1]]=snap(corpo,Q[i[:,0],i[:,1]],4); Q[:,0,0]=Q[:,10,0]=0; P=Q
P[0,:,0]*=.82; P[0,:,2]*=.82; P[1,:,0]*=.985; P[1,:,2]*=.985
add_('tronco',P,w_tronco,normal=corpo,furo=furo,dens=1.25)
# ================= BRAÇO: 12 lados, sai do laço
marc=[.6,2.8,5.6,9,13,17,21,25,28.2]; R_=[L0]
fr_f=lambda ax: nz(v3(0,0,1)-ax*(ax@v3(0,0,1)))
for i,t in enumerate(marc+[None]):
    if t is None: break
    k=ss(-2,9,t); ax=nz(nrm*(1-k)+UA[:,0]*k); c0=S+UA[:,0]*t; f_=fr_f(ax); u_=np.cross(ax,f_); u_=u_ if u_@UAout>0 else -u_
    a_=an*(1-ss(2,16,t))+np.radians(np.arange(12)*30-60)*ss(2,16,t)
    rmx=np.interp(np.degrees(a_)%360,[0,90,180,230,270,310,360],[12,12,12,9,7.5 if t<9 else 9,9,12]); R_.append(cast(corpo,c0,np.cos(a_)[:,None]*f_+np.sin(a_)[:,None]*u_,rmx))
an2=np.radians(np.arange(12)*30-60)
for t in [-.4,2.8,6.5,10.5,15,19.5,23.2,25.2,25.9]:
    k=ss(-4,5,t); ax=nz(UA[:,0]*(1-k)+FA[:,0]*k); c0=E_+FA[:,0]*t; f_=fr_f(ax); u_=np.cross(ax,f_); u_=u_ if u_@UAout>0 else -u_
    R_.append(cast(corpo,c0,np.cos(an2)[:,None]*f_+np.sin(an2)[:,None]*u_,9))
R_[-1]=R_[-1]*.45+(E_+FA[:,0]*25.9)*.55
bra=np.array(R_)
add_('bracoE',bra,w_braco,normal=corpo,dens=1.9); add_('bracoD',espelha(bra),pesos_esp(w_braco),normal=corpo,dens=1.15)
# ================= MÃO (base: a = ao longo, d = costas, s = polegar)
HF=BIND['handE']; HA=nz(np.array(HF['a'])); HD=np.array(HF['b']); HD=nz(HD-HA*(HD@HA)); HS3=np.cross(HA,HD); HS3=HS3 if HS3[2]>0 else -HS3 # polegar para a frente
mp=lambda a,d,s: W+HA*a+HD*d+HS3*s
def anel(a,rs,rd,n=10,s0=0,d0=0,quad=.8,fase=0):
    t=np.radians(np.arange(n)*360/n+fase); c,s=np.cos(t),np.sin(t); return np.array([mp(a,d0+rd*np.sign(y)*abs(y)**quad,s0+rs*np.sign(x)*abs(x)**quad) for x,y in zip(c,s)])
w_palma=lambda p:[{'maoE':1.}]*len(p)
def w_pulso(p):
    a=(p-W)@HA; return cadeia(a,[(-1.5,'antebracoGE'),(1.6,'maoE')])
lados('palma',[anel(-2.4,2.2,1.9),anel(.9,3.15,2.3),anel(4.6,4.3,2.1,s0=.1),anel(7.4,4.55,1.95,s0=0,d0=.1),anel(9.6,4.3,1.6,d0=.1),anel(10.0,3.0,.7,d0=.0)],w_pulso,junto=True,dens=1.3,seg='mao')
def w_dedo(p):
    a=(p-W)@HA; return cadeia(a,[(8.4,'maoE'),(9.6,'dedosE'),(11.6,'dedosE'),(13.6,'dedos2E')])
for i,(s0,b,l,r) in enumerate([(-3.35,8.6,5.6,1.05),(-1.15,9.2,7.1,1.16),(1.1,9.3,7.6,1.2),(3.25,9.0,6.8,1.16)]):
    lados(f'dedo{i}',[anel(b-.6,r*1.02,r*1.12,6,s0,.25,1,30),anel(b+l*.45,r*1.03,r*1.08,6,s0*1.02,.2,1,30),anel(b+l*.86,r*.92,r*.9,6,s0*1.03,0,1,30),anel(b+l,r*.45,r*.4,6,s0*1.03,-.15,1,30)],w_dedo,junto=True,dens=.9,capas=(False,True),seg='mao')
def tubo(cam,raios,n,upv,ry=None,fase=0):
    cam=np.asarray(cam,float); out=[]
    for i,c in enumerate(cam):
        t=nz(cam[min(i+1,len(cam)-1)]-cam[max(i-1,0)]); u=nz(upv-t*(upv@t)); w=np.cross(t,u); a=np.radians(np.arange(n)*360/n+fase); rr=raios[i]; r2=rr if ry is None else ry[i]
        out.append(c+np.cos(a)[:,None]*w*rr+np.sin(a)[:,None]*u*r2)
    return np.array(out)
def w_pol(p):
    d=np.linalg.norm(p-mp(1.8,-.8,2.4),axis=1); return cadeia(d,[(1,'maoE'),(3.6,'polegarE')])
lados('polegar',tubo([mp(1.6,-.5,2.2),mp(3.8,-1.0,4.2),mp(6.4,-1.4,5.7),mp(8.8,-1.7,6.7),mp(9.8,-1.8,7.0)],[1.7,1.75,1.4,1.15,.5],6,HD),w_pol,junto=True,dens=.9,capas=(False,True),seg='mao')
# ================= PERNA (pele): do meio da coxa (dentro da bermuda) ao tornozelo; pé à parte
nl=10; at_=np.radians(np.arange(nl)*360/nl); D=np.stack([np.sin(at_),0*at_,np.cos(at_)],1)
Rr=[KN+v3(0,3.2,0)+D*3.2]
for t in (.02,.14,.27,.42,.58,.74,.88): Rr.append(cast(perna,KN+(AN-KN)*t+v3(0,0,-1.2*np.sin(t*np.pi)),D,8))
Rr.append(cast(perna,AN+v3(0,-1.6,-.3),D,3.9))
def w_perna(p):
    y=p[:,1]; return cadeia(-y,[(-52,'coxaE'),(-47.5,'joelhoE'),(-41,'canelaE'),(-11,'canelaE'),(-5,'peE')])
lados('canela',Rr,w_perna,junto=True,normal=perna,dens=1.0,seg='perna')
# pé: anéis ao longo do pé, com a frente recortada em dedos
Fr=[]; np_=10; a_=np.radians(np.arange(np_)*36)
for f,s,rs,ru,u in [(-5.6,0,1.6,1.6,-4.2),(-4.2,0,2.9,2.9,-3.4),(-.5,0,3.2,3.6,-2.6),(3.4,.1,3.6,3.6,-2.6),(7,.2,4.4,2.9,-3.4),(10,.1,4.9,2.2,-4.2),(12.6,-.05,4.75,1.75,-4.75),(14.9,.5,3.7,1.4,-5.1),(16.3,1.5,2.0,.8,-5.4)]:
    ring=[]
    for x,y in zip(np.cos(a_),np.sin(a_)):
        dy=u+ru*np.sign(y)*abs(y)**.8; ring.append(pe(f-(max(0,-x)*2.2 if f>12 else 0),max(dy,-6.4),s+rs*np.sign(x)*abs(x)**.85))
    Fr.append(ring)
def w_pe(p):
    f=(p-AN)@FB[:,0]; return cadeia(f,[(9,'peE'),(12,'pontaE')])
lados('pe',Fr,w_pe,junto=True,dens=1.25,capas=(True,True),seg='pe')
# chinelo: palmilha com borda
con=[(-7.2,0),(-6.2,2.8),(-2,3.6),(3,3.5),(7.5,4.6),(11.5,5.3),(15,4.9),(17.6,3.0),(18.2,1.0),(16.4,-2.6),(13.4,-4.9),(9,-5.5),(4,-4.4),(-1,-3.8),(-5.4,-3.3)]
def sola(u,k): return [pe(5.5+(f-5.5)*k,u,s*k) for f,s in con]
lados('sola',[sola(-6.45,.0),sola(-6.3,.96),sola(-6.6,1.03),sola(-7.9,1.03),sola(-8.0,.97)],w_pe,junto=True,dens=.55,seg='chinelo')
for nm,cam in (('tiraF',[(12.6,-4.6,.95),(10.6,-1.9,.7),(7.0,.35,-2.4),(3.6,-2.0,-4.0),(1.6,-6.2,-4.3)]),('tiraD',[(12.6,-4.6,.95),(10.6,-1.9,1.2),(7.0,.2,3.3),(3.6,-2.0,4.35),(1.6,-6.2,4.0)])):
    lados(nm,tubo([pe(*c) for c in cam],[.8,.95,1.2,1.15,.95],4,FB[:,1],[.6,.6,.6,.6,.6],45),w_pe,junto=True,dens=.5,seg='chinelo')
# ================= BERMUDA
nb=16; ab=np.radians(np.arange(nb)*22.5)
def anelb(y,rx,rf,rb,cz=0,n=nb,a=ab,cx=0,e=.88):
    c,s=np.cos(a),np.sin(a); return np.stack([cx+np.sign(s)*rx*np.abs(s)**e,0*a+y,cz+np.where(c>0,-rb,rf)*np.abs(c)**e],1)
top=np.array([anelb(100.2,11.9,9.4,9.2),anelb(102.8,13.9,11.2,10.9),anelb(99.4,14.2,11.5,11.3),anelb(93.5,15.3,11.8,12.6),anelb(87,16.6,11.9,13.2),anelb(80.5,17.6,11.6,12.4)])
top[-1][8]=[0,79.5,10.2]; top[-1][0]=[0,79.0,-11]
def w_berm(p):
    q=half(p); l=np.where(p[:,0]>=0,'E','D'); A=[{'pelvis':1.}]*len(p); out=[]
    k=ss(97,80,p[:,1])*(1-.55*(1-ss(0,4,q[:,0]))*ss(84,79,p[:,1])); lat=ss(0,5,q[:,0])
    for i in range(len(p)):
        x=float(k[i]); a={'pelvis':1-x,'quadril'+l[i]:x} if p[i,1]>86 else None
        if a is None:
            y=float(ss(88,72,p[i,1])); a={'pelvis':(1-x),'quadril'+l[i]:x*(1-y),'coxa'+l[i]:x*y}
        if lat[i]<1: # no meio, metade de cada lado
            o={}; 
            for kk,v in a.items():
                if kk=='pelvis': o[kk]=o.get(kk,0)+v
                else: o[kk]=o.get(kk,0)+v*(.5+.5*lat[i]); k2=kk[:-1]+('D' if kk[-1]=='E' else 'E'); o[k2]=o.get(k2,0)+v*(.5-.5*lat[i])
            a=o
        out.append(a)
    return out
add_('bermuda',top,w_berm,dens=.95,seg='bermuda')
# perna da bermuda: 12 pontos = 9 de fora (frente → lado → costas) + 3 no meio
def anelp(y,cx,cz,rx,rf,rb):
    # ângulos: do meio da frente, pelo lado de fora, até o meio das costas, e volta por dentro
    a=np.radians([180,157.5,135,112.5,90,67.5,45,22.5,0,-45,-90,-135.]); a=np.where(a<0,a,a)
    ca=np.radians([200,168,142,116,90,64,38,12,-20,-55,-90,-125.]); c,s=np.cos(ca),np.sin(ca)
    return np.stack([cx+np.sign(s)*rx*np.abs(s)**.9,0*c+y,cz+np.where(c>0,-rb,rf)*np.abs(c)**.9],1)
r0=np.array([top[-1][k] for k in (8,7,6,5,4,3,2,1,0)]+[[0,76.5,-5.5],[0,75.6,0],[0,76.8,5.5]])
pb=[r0]; ry=[(72,9.6,.1,9.2,11.0,12.0),(62,10.3,.2,9.6,11.2,12.0),(53,10.9,.2,10.0,11.4,12.0),(46,11.2,0,10.3,11.4,12.2),(40.6,11.4,-.4,10.7,11.2,12.6),(39.4,11.4,-.4,10.2,10.7,12.0),(41.5,11.4,-.4,8.6,9.2,10.4),(48,11.2,-.2,7.4,8,9)]
for y,*q in ry: pb.append(anelp(y,*q))
pb=np.array(pb)
# caimento do pano: ondas leves (mais na barra)
def pano(P,am):
    P=P.copy(); f=P.reshape(-1,3); d=np.sin(f[:,1]*.21+f[:,2]*.33+1)*np.cos(f[:,0]*.45+f[:,2]*.27)*am*ss(95,55,f[:,1])*1.0; c=v3(11,0,0); n=nz((f-c)*v3(1,0,1)); f+=n*d[:,None]; return f.reshape(P.shape)
pb[1:7]=pano(pb[1:7],.55)
def w_bperna(p):
    y=p[:,1]; b=cadeia(-y,[(-60,'coxaE'),(-47,'coxaE'),(-39,'joelhoE')]); k=ss(72.5,76,y); return mistura(b,w_berm(p),k)
add_('bpernaE',pb,w_bperna,dens=.95,seg='bermuda'); add_('bpernaD',espelha(pb),pesos_esp(w_bperna),dens=.95,seg='bermuda')
# ================= CABEÇA
w_cab=lambda p:[{'cabeca':1.}]*len(p)
af=np.array([0,7.5,15,24,35,48,64,82,104,132,180.]); tc=np.radians(np.concatenate([af,360-af[-2:0:-1]])); nc=len(tc)
hr=[(-19.4,-.9,3),(-17.8,-.55,3),(-15.6,-.25,2),(-13.2,-.05,1.5),(-11.6,0,1),(-9.8,0,1),(-8.0,0,1),(-6.4,0,1),(-4.6,0,1),(-2.6,0,1),(-1.2,0,1),(.3,0,1),(2.2,0,1),(4.4,0,1),(8,0,0)]
Hr=[]
for u,inc,cy in hr:
    d=np.stack([np.sin(tc),np.full(nc,inc),np.cos(tc)],1); Hr.append(cast(cabeca,hp(0,cy,u if inc==0 else -12),nz(d),16*HS,.1))
Hr=np.array(Hr); Hr[0]=hp(0,0,-15)+(Hr[1]-hp(0,0,-15))*.55
Hr[-1]=hp(0,0,8)+(Hr[-1]-hp(0,0,8))*.9
add_('cabeca',Hr,w_cab,normal=cabeca,dens=3.0,seg='cabeca')
def bola(c,r,n=6,m=4,R=None):
    out=[]
    for i in range(m+1):
        f=np.pi*i/m; a=np.arange(n)*2*np.pi/n; q=np.stack([np.sin(f)*np.cos(a),np.full(n,np.cos(f)),np.sin(f)*np.sin(a)],1)*np.asarray(r,float); out.append(np.asarray(c)+(q@R.T if R is not None else q))
    return np.array(out)
ry_=lambda g:(lambda c,s:np.array([[c,0,s],[0,1,0],[-s,0,c]]))(np.cos(np.radians(g)),np.sin(np.radians(g)))
lados('orelha',bola(hp(11.0,-4.2,-4.6),(1.0,2.65,1.75),8,4,ry_(-22)),w_cab,junto=True,dens=1.4,seg='orelha')
# cabelo: cachos embaixo do boné, de orelha a orelha
rng=np.random.default_rng(4)
for i,(g,u,r) in enumerate([(180,-10.6,3.5),(156,-10.3,3.4),(132,-8.6,3.3),(112,-6.0,2.9),(168,-6.2,3.7),(144,-5.4,3.6),(121,-3.4,3.2)]):
    a=np.radians(g); c=hp(np.sin(a)*(10.0-.0*abs(u)),-2.6+np.cos(a)*10.2,u); R=ry_(rng.uniform(0,90)); rr=v3(r,r*.95,r)*HS
    if g==180: add_('cacho0',bola(c,rr,6,4,R),w_cab,dens=.6,seg='cabelo')
    else: lados(f'cacho{i}',bola(c,rr,6,4,R),w_cab,junto=True,dens=.6,seg='cabelo')
# boné: casca com barra grossa e aba atrás
nk=20; ph=np.arange(nk)*2*np.pi/nk
def rim(phi,df=0,db=0):
    lo,hi=-2.6+db,6.7+df; return (lo+hi)/2+(hi-lo)/2*np.cos(phi)
kp=[]
kp.append([cap_pt(f,rim(f)-.4,-1.6) for f in ph]); kp.append([cap_pt(f,rim(f)-.6,.35) for f in ph]); kp.append([cap_pt(f,rim(f)+1.7,.5) for f in ph]); kp.append([cap_pt(f,rim(f)+2.1,.05) for f in ph])
for k in (.3,.56,.78,.93): kp.append([cap_pt(f,rim(f)+2.1+(16.6-rim(f)-2.1)*k,0) for f in ph])
kp.append([hp(0,-.2,17.5)]*nk)
add_('bone',kp,w_cab,dens=1.2,seg='bone')
bm=[]
for k,(reach,dz) in enumerate([(0,.6),(4.4,.35),(7.9,-.5),(8.1,-1.3),(4.2,-.75),(0,-.7)]):
    ring=[]
    for t in np.linspace(-1,1,9):
        f=np.pi+t*.95; z=rim(f)+.5; p=cap_pt(f,z,-.2); e=reach*(1-t*t)**.55; ring.append(p+HS*(v3(0,0,-1)*e+v3(0,1,0)*(dz-.10*e)))
    bm.append(ring)
add_('aba',bm,w_cab,dens=.7,fechado=False,seg='bone')
# óculos na testa do boné: duas lentes com moldura
def cap_xy(x,z,g):
    f=0.
    for _ in range(6): sx=np.sqrt(max(.05,1-((z-3)/14.2)**2))*(12.6+g); f=np.arcsin(np.clip(x/sx,-.98,.98))
    return cap_pt(f,z,g)
lente=[(1.3,8.9),(1.1,11.3),(4.4,12.0),(7.8,12.0),(9.8,10.6),(9.2,8.4),(6.4,7.7),(3.0,7.8)]; lc=np.array(lente).mean(0)
def lring(k,g): return [cap_xy(*(lc+(np.array(p)-lc)*k),g+.12*max(0,(lc+(np.array(p)-lc)*k)[0]-4)) for p in lente]
lados('oculos',[lring(0,1.7),lring(.55,1.6),lring(.97,1.2),lring(1.0,1.5),lring(1.11,1.3),lring(1.13,-.1)],w_cab,junto=True,dens=2.6,seg='oculos',plano=lambda p:(np.abs(p[:,0]),-p[:,1]))
add_('ponte',tubo([cap_xy(-1.9,10.2,1.1),cap_xy(0,10.5,1.5),cap_xy(1.9,10.2,1.1)],[.45]*3,4,v3(0,0,1)),w_cab,dens=.5,seg='prata')
# ================= CORRENTE, COROA, RELÓGIO
cam=[(0,147.2,-9.2),(3.6,147.4,-8.6),(7,147.8,-6),(9.2,147.6,-2.4),(9.4,146,1.6),(8.4,142.6,6),(6.4,138,9.6),(4.2,133.2,12.4),(2.2,128.8,13.6),(.5,125.8,13.6)]
def curva(p,n):
    p=np.asarray(p,float); q=np.concatenate([[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]); o=[]
    for i in range(1,len(q)-2):
        for t in np.arange(8)/8: o.append(.5*(2*q[i]+(-q[i-1]+q[i+1])*t+(2*q[i-1]-5*q[i]+4*q[i+1]-q[i+2])*t*t+(-q[i-1]+3*q[i]-3*q[i+1]+q[i+2])*t**3))
    o=np.array(o+[p[-1]]); L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(o,axis=0),axis=1))]); return np.stack([np.interp(np.linspace(0,L[-1],n),L,o[:,i]) for i in range(3)],1)
def pele_tri():
    T=[]
    for Q,fu in ((P,furo),(bra[:6],set())):
        R0,C0=Q.shape[:2]
        for r in range(R0-1):
            for c in range(C0):
                if (r,c) in fu: continue
                a,b,d,e=Q[r,c],Q[r,(c+1)%C0],Q[r+1,c],Q[r+1,(c+1)%C0]; T+=[(a,b,e),(a,e,d)]
    return np.array(T)
def fora_da_pele(p,n,folga):
    T=pele_tri(); e1,e2=T[:,1]-T[:,0],T[:,2]-T[:,0]; o=[]
    for q,k in zip(p,n):
        h=np.cross(k,e2); a=(e1*h).sum(1); a=np.where(np.abs(a)<1e-9,1e-9,a); s_=q-T[:,0]; u=(s_*h).sum(1)/a; qq=np.cross(s_,e1); v=(qq@k)/a; t=(e2*qq).sum(1)/a; m=(u>=-.02)&(v>=-.02)&(u+v<=1.02)&(np.abs(t)<4); o.append(q+k*((t[m].max() if m.any() else 0)+folga))
    return np.array(o)
cp=snap(corpo,curva(cam,14)); cp=fora_da_pele(cp,grad(corpo,cp),.62); cp[0,0]=0
full=np.concatenate([(cp*v3(-1,1,1)),cp[::-1]])[:-1]; full=np.concatenate([full,full[:1]])
def tubo_sup(cam,r,n):
    out=[]
    for i,c in enumerate(cam):
        t=nz(cam[(i+1)%len(cam) if i<len(cam)-1 else 1]-cam[i-1 if i>0 else -2]); u=grad(corpo,c[None])[0]; u=nz(u-t*(u@t)); w=np.cross(t,u); a=np.radians(np.arange(n)*360/n+45); out.append(c+np.cos(a)[:,None]*w*r+np.sin(a)[:,None]*u*r)
    return np.array(out)
add_('corrente',tubo_sup(full,.84,4),w_tronco,dens=1.0,seg='corrente')
c0=cp[-1]+v3(-.5,-.6,1.6); nn=nz(v3(0,.12,1))
cor=[(-3.4,-4.2),(-4.1,.9),(-1.8,-1.2),(0,1.7),(1.8,-1.2),(4.1,.9),(3.4,-4.2),(0,-4.5)]
def cring(k,g): return [v3(0,c0[1],c0[2])+v3(x*k,(y+2.2)*k-2.2,0)+nn*g for x,y in cor]
CORO_Z=1
add_('coroa',[cring(.0,1.3),cring(.78,1.3),cring(1,1.0),cring(1,-.1)],w_tronco,dens=1.6,seg='prata',plano=lambda p:(p[:,0],-p[:,1]))
w_rel=lambda p: [{'antebracoGE':.5,'maoE':.5}]*len(p)
rel=[]
for t,g in ((20.6,-.3),(20.6,.75),(24.0,.75),(24.0,-.3)):
    c=E_+FA[:,0]*t; f_=fr_f(FA[:,0]); u_=np.cross(FA[:,0],f_); u_=u_ if u_@UAout>0 else -u_; dd=np.cos(an2[::1])[:,None]*f_+np.sin(an2)[:,None]*u_; q=cast(corpo,c,dd,6); rel.append(q+dd*g)
add_('relogio',rel,w_rel,dens=.8,seg='relogio')
cc=E_+FA[:,0]*22.3+FAout*0; cc=cast(corpo,cc,FAout[None],8)[0]; f1=FA[:,0]; f2=np.cross(FA[:,0],FAout)
mos=lambda r,g:[cc+FAout*g+(f1*np.cos(a)+f2*np.sin(a))*r for a in np.radians(np.arange(8)*45+22.5)]
add_('mostrador',[mos(0,1.75),mos(1.7,1.75),mos(2.15,1.45),mos(2.25,.4)],w_rel,dens=1.8,seg='mostrador',plano=lambda p:((p-cc)@f1,(p-cc)@f2))
