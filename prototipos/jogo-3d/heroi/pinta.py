# A PINTURA: cada ponto da textura sabe onde fica no corpo (posição 3D assada dos triângulos) e a cor sai de funções no espaço. Sem emenda.
from forma import *
SS_=2
hexa=lambda h: np.array([int(h[i:i+2],16) for i in(1,3,5)],float)
C=dict(pele='#e2732b',som='#b9561f',som2='#8e3f17',tinta='#5a2410',luz='#f28a40',barba='#17110f',barbal='#2e2522',jeans='#262538',jeansl='#3a3a56',jeansd='#13121c',cost='#e0913f',creme='#f6d9ae',bone='#2b2221',bonel='#47393a',boned='#120d0d',prata='#cfd4da',pratad='#6d747e',chi='#232022',chil='#454043')
C={k:hexa(v) for k,v in C.items()}
st=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def bota(cor,novo,k): return cor+(np.asarray(novo)-cor)*np.clip(k,0,1)[:,None]
def dpoli(x,y,pts):
    """distância até a linha quebrada no plano (x,y) e onde ao longo dela (0..1)"""
    pts=np.asarray(pts,float); D=np.full(len(x),1e9); T=np.zeros(len(x)); L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))])
    for i in range(len(pts)-1):
        a,b=pts[i],pts[i+1]; d=b-a; h=np.clip(((x-a[0])*d[0]+(y-a[1])*d[1])/(d@d),0,1); e=np.hypot(x-a[0]-h*d[0],y-a[1]-h*d[1]); m=e<D; D[m]=e[m]; T[m]=((L[i]+h*np.linalg.norm(d))/L[-1])[m]
    return D,T
def suave(pts,n=8): # Catmull-Rom
    p=np.asarray(pts,float); q=np.concatenate([[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]); o=[]
    for i in range(1,len(q)-2):
        for t in np.arange(n)/n: o.append(.5*((2*q[i])+(-q[i-1]+q[i+1])*t+(2*q[i-1]-5*q[i]+4*q[i+1]-q[i+2])*t*t+(-q[i-1]+3*q[i]-3*q[i+1]+q[i+2])*t**3))
    return np.array(o+[p[-1]])
AA=.05
def traco(x,y,pts,w,afina=True,macio=AA,curva=True):
    d,t=dpoli(x,y,suave(pts) if curva and len(pts)>2 else pts); ww=w*(np.sqrt(np.clip(np.sin(np.pi*np.clip(t,.02,.98)),0,1)) if afina else 1); return 1-st(ww-macio,ww+macio,d)
def dentro(x,y,pol):
    r=np.zeros(len(x),bool); n=len(pol)
    for i in range(n):
        (x0,y0),(x1,y1)=pol[i],pol[(i+1)%n]; c=((y0>y)!=(y1>y))&(x<(x1-x0)*(y-y0)/((y1-y0) if y1!=y0 else 1e-9)+x0); r^=c
    return r.astype(float)
def ruido(P,f,s=0):
    q=P*f+s; return (np.sin(q[:,0]*1.7+np.sin(q[:,1]*1.3)*1.5)+np.sin(q[:,1]*2.1+np.sin(q[:,2]*1.7)*1.4)+np.sin(q[:,2]*1.9+np.sin(q[:,0]*1.1)*1.6))/3
COROA=[(-1,-.55),(-1,.42),(-.5,-.02),(0,.72),(.5,-.02),(1,.42),(1,-.55)]
def coroa(x,y,cx,cy,w,esp): d,_=dpoli((x-cx)/w,(y-cy)/w,COROA+[COROA[0]]); return 1-st(esp-.03,esp+.03,d)
# ------------------------------------------------------------ pele
def oclusao(P,N,f,hs=(2.5,6.)):
    o=0
    for h in hs: o=o+np.clip(1-f(P+N*h)/h,0,1)
    return o/len(hs)
def pele(P,N,f):
    cor=np.tile(C['pele'],(len(P),1)); o=oclusao(P,N,f); cor=bota(cor,C['som'],st(.33,.43,o)*.75); cor=bota(cor,C['som2'],st(.58,.68,o)*.6); return cor
def tronco_(P,N):
    cor=pele(P,N,lambda p: np.minimum(corpo(p),cabeca(p)))
    x,y,z=np.abs(P[:,0]),P[:,1],P[:,2]; F=st(-.05,.25,N[:,2]); B=st(-.05,.25,-N[:,2])
    # planos de sombra e de luz
    cor=bota(cor,C['luz'],F*(1-st(.75,1,np.hypot((x-7.6)/6.2,(y-133)/3.6)))*.45)
    cor=bota(cor,C['som'],F*(1-st(.7,1,np.hypot((x-6.8)/7.2,(y-122.6)/2.0)))*.55)           # embaixo do peitoral
    lat=suave([(15.5,132),(12.6,124),(11.2,116),(10.6,108),(10.8,100)]); xl=np.interp(y,lat[::-1,1],lat[::-1,0]); cor=bota(cor,C['som'],st(-.25,.25,x-xl)*F*.7*(1-st(130,134,y)))
    # traços da frente
    T=lambda pts,w,c='tinta',k=.95,m=F: bota(cor,C[c],traco(x,y,pts,w)*k*m)
    cor=T([(.5,126.6),(3.4,123.9),(7.4,123.0),(11.4,124.6),(14.4,129.6)],.52); cor=T([(0,136),(0,131),(0,126)],.34,'som2'); 
    cor=T([(0,122.5),(0,114),(0,107.5)],.34,'som2')
    for yy,w in ((119.2,4.9),(114.8,4.7),(110.4,4.3)): cor=T([(1.0,yy+.5),(w*.6,yy-.45),(w,yy+.6)],.36,'som2')
    cor=T([(6.9,121.4),(7.0,114),(6.2,104)],.42,'som',.9); cor=T([(10.6,106.5),(7.8,103.4),(5,100.5)],.36,'som2',.8)
    for k in range(3): cor=T([(8.4+k*.5,119.6-k*2.6),(10.4+k*.3,121.4-k*2.5)],.3,'som2',.8)
    cor=bota(cor,C['tinta'],F*(1-st(.6,.95,np.hypot(x/.62,(y-106.2)/.85)))); 
    cor=bota(cor,C['som2'],F*(1-st(.85,1.1,np.hypot((x-8.8)/1.25,(y-126.9)/.95)))*.9)
    cor=T([(1.6,140.0),(6,141.2),(12.4,141.6)],.34,'som2',.9); cor=T([(1.4,141.4),(3.6,147),(5.4,152)],.34,'som2',.75)
    cor=T([(15.2,139.5),(14.6,134.5),(14.6,130)],.34,'som2',.7)
    # costas
    B_=lambda pts,w,c='som2',k=.9: bota(cor,C[c],traco(x,y,pts,w)*k*B)
    cor=bota(cor,C['luz'],B*(1-st(.7,1,np.hypot((x-6.8)/4.6,(y-133)/5.4)))*.35)
    cor=B_([(0,142),(0,124),(0,103)],.62,'som2'); cor=B_([(3.6,138.5),(4.2,130),(8.2,124.4),(13,126)],.5); cor=B_([(12.4,122),(9.4,113),(7.4,105)],.44,'som2',.8)
    cor=B_([(2.2,118),(3.0,110),(2.6,103)],.4,'som',.9); cor=B_([(2,150),(6,144.5),(13.2,140.4)],.36,'som2',.6); cor=B_([(14.8,139),(12.6,134),(13.4,129)],.36,'som2',.8)
    return cor
TAT=[[6.4,96,5.5,2.05,1,2.5],[15.6,14,4.9,2,-1,.4],[18.8,102,4.6,1.95,1,-.6],[13.2,186,5,2,-1,2.9],[5.2,8,3.5,1.6,1,1.2],[4.8,180,3.4,1.6,-1,-1.4],[25.2,42,3.2,1.55,-1,2.2],[24.6,162,3.3,1.55,1,.8],[12,276,4.1,1.8,1,.2],[22.4,266,3.3,1.5,-1,1.6],
 [35.9,86,4.2,1.9,1,2.2],[41.4,6,3.4,1.7,-1,.5],[39.8,182,3.6,1.7,1,-2.4],[45.2,100,2.9,1.6,-1,1.4],[38,276,3.3,1.6,-1,2.6],[48.0,28,2.3,1.4,1,-.8],[48,192,2.4,1.4,-1,.9],[47.4,280,2.2,1.4,1,2],[30.4,350,2.6,1.4,1,1.],[30.6,205,2.8,1.4,-1,2.]]
def bracoxy(P):
    q=half(P); t=(q-S)@UA[:,0]; f=(q-E_)@FA[:,0]; a1=np.arctan2((q-S)@UAout,(q-S)@UA[:,1]); a2=np.arctan2((q-E_)@FAout,(q-E_)@FA[:,1]); m=f>0; return np.where(m,LUA+f,t),np.where(m,a2,a1)
def tatuagem(s,a,R):
    M=np.zeros(len(s)); G=np.full(len(s),1e9); G2=G.copy(); AX=np.zeros(len(s)); hw=.62
    for s0,deg,r0,pitch,d,a0 in TAT:
        dx=s-s0; da=(a-np.radians(deg)+np.pi)%(2*np.pi)-np.pi; dy=da*R; r=np.hypot(dx,dy); an=np.arctan2(dy,dx); r0=r0*.93; pitch=1.75
        u=(r0-r)/pitch; v=(u-d*(an-a0)/(2*np.pi))%1; e=np.minimum(v,1-v)*pitch; w=hw*np.clip(.35+u*1.1,.3,1)
        m=(1-st(w-.09,w+.09,e))*(r<r0+.35)*(r>.5); m=np.maximum(m,1-st(.75,.95,r)); M=np.maximum(M,m); g=r-r0; n=g<G; G2=np.where(n,G,np.minimum(G2,g)); AX=np.where(n,an*r0/2.6+s0,AX); G=np.where(n,g,G)
    gan=(1-st(.36,.5,np.abs(G-1.25-.25*np.sin(AX*2))))*(np.sin(AX*2.0)>-.35)*(G2>.7); return np.maximum(M,gan)
def braco_(P,N,tat):
    cor=pele(P,N,lambda p: corpo(p)); s,a=bracoxy(P); g=np.degrees(a)%360; R=np.where(s<30,5.6,np.interp(s,[30,38,54],[5.4,5.0,3.2]))
    cor=bota(cor,C['luz'],(1-st(.7,1,np.hypot((s-4)/7,((g-90+180)%360-180)/50)))*.45)
    if tat: k=tatuagem(s,a,R)*st(.2,1.2,s+3)*(1-st(50.2,51,s)); cor=bota(cor,hexa('#3a1a12'),k*.9)
    T=lambda pts,w,c='som2',k=.9: bota(cor,C[c],traco(s,(g-90+180)%360-180,[(p,q-90) for p,q in pts],w,macio=.05)*k)
    # (ângulo em graus ×: a linha é fina no sentido do comprimento, então desenho em cm: converte)
    gx=((g-90+180)%360-180)*np.pi/180*R; L=lambda pts,w,c='som2',k=.9: bota(cor,C[c],traco(s,gx,[(p,(q-90)*np.pi/180*5.4) for p,q in pts],w)*k)
    kt=.55 if tat else .95
    cor=L([(7.5,22),(11.5,48),(14.6,86),(12.2,128),(8,160)],.42,'som2',kt); cor=L([(13.6,70),(20,64),(26,58)],.36,'som2',kt); cor=L([(33,60),(41,72),(48,80)],.34,'som2',kt)
    cor=L([(29.0,10),(29.6,40),(28.6,62)],.34,'som2',kt); cor=L([(33,140),(39,128),(45,118)],.3,'som',kt)
    return cor
def mao_(P,N,nome):
    q=half(P); r=q-W; from malha import HA,HD,HS3
    a,d,s=r@HA,r@HD,r@HS3; cor=np.tile(C['pele'],(len(P),1)); cor=bota(cor,C['som'],st(.1,.5,-(N*np.sign(P[:,:1]*0+1))@np.zeros(3)+0*a))
    if nome.startswith('dedo'):
        i=int(nome[4]); s0=[-3.35,-1.15,1.1,3.25][i]; cor=bota(cor,C['som2'],st(.62,.95,np.abs(s-s0*1.02))*(a>9)*.9)
        b,l=[(8.6,5.6),(9.2,7.1),(9.3,7.6),(9.0,6.8)][i]; cor=bota(cor,C['luz'],(d>.55)*(1-st(.45,.6,np.hypot((s-s0*1.03)/1.,(a-b-l*.93)/1.1)))*.8); cor=bota(cor,C['som2'],(1-st(.12,.22,np.abs(a-b-l*.48)))*.7)
    elif nome.startswith('palma'):
        for s0 in(-2.25,0,2.2): cor=bota(cor,C['som2'],traco(a,s-s0,[(7.4,0),(10.2,0)],.24)*.9)
        cor=bota(cor,C['som2'],traco(a,s,[(2.2,2.6),(5,2.2),(7.6,3.4)],.26)*(d<0)*.9)
    return cor
def perna_(P,N):
    cor=pele(P,N,perna); x=np.abs(P[:,0])-np.interp(P[:,1],[6,47],[13,11.3]); y=P[:,1]
    cor=bota(cor,C['som'],st(36,42,y)*.9); cor=bota(cor,C['som2'],st(41,46,y)*.8)
    F=N[:,2]>0; T=lambda pts,w,m,c='som2',k=.9: bota(cor,C[c],traco(x,y,pts,w)*k*m)
    cor=T([(-.6,37),(-1.2,26),(-.6,13)],.34,F,'som2',.8); cor=T([(0,36),(.4,30),(-.6,25)],.42,~F); cor=T([(-4.4,29),(-1.6,24.4),(.6,25.4),(3.6,28)],.36,~F); cor=T([(0,20),(0,9)],.3,~F,'som2',.7)
    return cor
def pe_(P,N):
    q=half(P)-AN; f,u,s=q@FB[:,0],q@FB[:,1],q@FS; cor=np.tile(C['pele'],(len(P),1)); cor=bota(cor,C['som'],1-st(-5.4,-4.6,u)); 
    cima=u>-5.7
    for s0,a,b in ((1.15,11.2,18),(-.55,11,18),(-2.05,10.4,18),(-3.35,9.6,18)): cor=bota(cor,C['tinta'],traco(f,s,[(a,s0),(b,s0+(.35 if s0>0 else -.1))],.24,False)*cima)
    for s0,f0,r in ((2.75,15.6,.95),(.25,14.6,.55),(-1.3,13.8,.5),(-2.7,12.7,.45),(-4.0,11.4,.4)): cor=bota(cor,hexa('#f7b98a'),(1-st(.8,1.05,np.hypot((f-f0)/(r*1.05),(s-s0)/r)))*(N@FB[:,1]>.1))
    cor=bota(cor,C['som2'],traco(f,u,[(-3.2,-.6),(-1.4,.6),(.6,-.6)],.3)*.6); return cor
def bermuda_(P,N):
    x,ax,y,z=P[:,0],np.abs(P[:,0]),P[:,1],P[:,2]; cor=np.tile(C['jeans'],(len(P),1)); F=st(-.05,.15,N[:,2]); B=1-F
    lx=ax-np.interp(y,[40,80],[11.4,9.4]); an=np.degrees(np.arctan2(lx,z)) # 0 frente, 90 fora
    dobra=np.sin(y*.62+an*.045+np.sign(x)*1.3+np.sin(an*.05)*1.2); cor=bota(cor,C['jeansl'],st(.86,.95,dobra)*st(44,50,y)*(1-st(62,72,y))*(np.abs(an)<150)*.4); cor=bota(cor,C['jeansd'],st(.84,.94,-dobra)*st(44,50,y)*(1-st(62,72,y))*.55)
    for pts in ([(1,84),(5,87.5),(10,88.6)],[(1.6,80),(6,81),(11,84.5)],[(2.4,74),(6,73),(9.6,75.4)]): cor=bota(cor,C['jeansd'],traco(ax,y,pts,.5)*F); cor=bota(cor,C['jeansl'],traco(ax,y-.9,pts,.3)*F*.8)
    cos_=lambda k: bota(cor,C['cost'],k)
    # cós, passantes, botão
    cor=bota(cor,C['jeansd'],(1-st(.2,.3,np.abs(y-98.6)))); cor=cos_((1-st(.13,.22,np.abs(y-98.0)))*.9); cor=cos_((1-st(.12,.2,np.abs(y-102.0)))*.7)
    for x0 in (7.6,): cor=bota(cor,C['jeansd'],(np.abs(ax-x0)<1.0)*(y>97.4)); cor=bota(cor,C['jeansl'],(np.abs(ax-x0)<.62)*(y>97.4))
    cor=bota(cor,C['prata'],F*(1-st(.75,.95,np.hypot(x,y-100.3)))*(z>0))
    # braguilha e bolsos da frente
    cor=bota(cor,C['jeansd'],traco(x,y,[(0,98.5),(0,79)],.32,False)*F); cor=cos_(traco(x,y,[(2.6,97.5),(2.5,90),(1.6,85.4),(.2,83.4)],.2,False)*F)
    cor=cos_(traco(ax,y,[(7.4,97.6),(9.2,93.4),(14.6,91.2)],.22,False)*F); cor=bota(cor,C['jeansd'],traco(ax,y+.6,[(7.4,97.6),(9.2,93.4),(14.6,91.2)],.26,False)*F)
    # bolsos de trás
    pol=[(3.4,94.5),(11.4,95.3),(11.4,86.8),(7.6,84.4),(3.8,86.2)]; cor=bota(cor,C['jeansl'],dentro(ax,y,pol)*B*.7); d,_=dpoli(ax,y,pol+[pol[0]]); cor=bota(cor,C['jeansd'],(1-st(.3,.4,d))*B); d,_=dpoli(ax-7.5,y-90,[((a-7.5)*.84,(b-90)*.84) for a,b in pol+[pol[0]]]); cor=cos_((1-st(.16,.26,d))*B*.95)
    cor=bota(cor,C['jeansd'],traco(x,y,[(0,98.5),(0,78)],.32,False)*B); cor=cos_(traco(ax,y,[(1,88),(6,83),(13,82.4)],.18,False)*B*.7)
    # costura do lado (dupla), barra
    lat=(an-92)*np.pi/180*10; perna_k=1-st(97,98,y)
    lat=np.where(y>80,z+.5,-(an-92)*np.pi/180*10.5)
    for o in (-.55,.55): cor=cos_((1-st(.14,.24,np.abs(lat-o)))*(ax>8)*perna_k*.95)
    cor=bota(cor,C['jeansd'],(1-st(.12,.2,np.abs(lat)))*(ax>8)*perna_k)
    for y0 in (43.6,42.6): cor=cos_((1-st(.14,.24,np.abs(y-y0)))*.95)
    cor=bota(cor,C['jeansd'],1-st(40.0,40.6,y))
    # bolso cargo (lado de fora, um pouco para a frente)
    bx=(an-78)*np.pi/180*11; pol=[(-5.4,66),(5.4,66),(5.4,52),(-5.4,52)]; m=(ax>9)*(y<80); cor=bota(cor,C['jeansl'],dentro(bx,y,pol)*m*.55); d,_=dpoli(bx,y,pol+[pol[0]]); cor=bota(cor,C['jeansd'],(1-st(.32,.44,d))*m)
    d,_=dpoli(bx,y,[(-5.4,61.6),(0,60.6),(5.4,61.6)]); cor=bota(cor,C['jeansd'],(1-st(.32,.44,d))*m); cor=cos_((1-st(.14,.24,np.abs(d-.8)))*m*(np.abs(bx)<4.8)*(y>58)*(y<61.6)*.9)
    for b0 in(-3.6,3.6): cor=cos_((1-st(.5,.7,np.hypot(bx-b0,y-62.9)))*m)
    # coroa estampada na perna direita
    fx=(x+11.2); cor=bota(cor,C['creme'],coroa(-fx,y,-.9,56.5,4.6,.105)*(z>3)*(x<-5)*st(.3,.42,N[:,2]))
    dentro_=(np.hypot(lx,z)<9.3)*(y<50)*(y>40.7); return cor*np.where(dentro_[:,None]>0,.35,1)
U_=lambda P: np.stack([(P[:,0]-HC[0])/HS,(P[:,2]-HC[2])/HS,(P[:,1]-HC[1])/HS],1)
def cabeca_(P,N):
    q=U_(P); x,f,u=np.abs(q[:,0]),q[:,1],q[:,2]; X=q[:,0]; a=np.degrees(np.arctan2(x,f)); cor=np.tile(C['pele'],(len(P),1)); F=N[:,2]>-.1
    # planos do rosto
    cor=bota(cor,C['som'],(1-st(.75,1.05,np.hypot((x-5.3)/4.2,(u+1.0)/2.7)))*F*.32); cor=bota(cor,C['luz'],(1-st(.7,1,np.hypot((x-6.4)/2.9,(u+5.4)/1.5)))*F*.6); cor=bota(cor,C['luz'],(1-st(.8,1.1,x/.75))*(u<1)*(u>-6)*F*.7)
    cor=bota(cor,C['som'],st(3.8,4.6,u)*(a<100)*.4); cor=bota(cor,C['som'],traco(x,u,[(1.6,.6),(2.0,-3),(2.7,-5.8)],.55)*F*.8)
    cor=bota(cor,C['som'],st(66,76,a)*(a<110)*.4)
    T=lambda pts,w,c='tinta',k=1.,afina=True: bota(cor,C[c],traco(x,u,pts,w,afina)*k*F*(a<75))
    cor=T([(3.3,-6.3),(3.1,-7.6),(2.0,-7.9),(1.2,-7.4),(0,-7.9)],.3); cor=bota(cor,C['tinta'],F*(1-st(.7,1,np.hypot((x-1.55)/.95,(u+7.5)/.4)))); cor=T([(3.4,-7.0),(5.2,-8.6)],.3,'som2',.8)
    # olhos
    ex,ez=5.3,-1.45; w,h=2.95,1.22; dx=(x-ex)/w; sup=ez+h*(1-np.abs(dx)**2.2)*.95+dx*.35; inf=ez-h*.72*(1-np.abs(dx)**2.4)+dx*.35; olho=(np.abs(dx)<1)*st(-.08,.08,sup-u)*st(-.08,.08,u-inf)*F
    cor=bota(cor,hexa('#fbe6c4'),olho); ir=np.hypot(x-ex+.1,(u-ez-.15)); cor=bota(cor,hexa('#2a130a'),olho*(1-st(1.22,1.4,ir))); cor=bota(cor,hexa('#7a3d18'),olho*(1-st(.3,.55,np.hypot(x-ex+.1,u-ez+.65)))*.9); cor=bota(cor,[255,250,240],olho*(1-st(.3,.45,np.hypot(X-np.sign(X)*(ex-.1)-.5,u-ez-.7))))
    cor=bota(cor,C['tinta']*.45,traco(x,u,[(ex-w-.1,ez-.35),(ex-1.5,ez+1.1),(ex+.4,ez+1.55),(ex+w+.35,ez+.4)],.42)*F); cor=bota(cor,C['tinta'],traco(x,u,[(ex-1.8,ez-.95),(ex+.4,ez-1.2),(ex+w,ez+.1)],.2)*F*.9)
    cor=bota(cor,C['som2'],traco(x,u,[(ex-2.2,ez+1.7),(ex+.5,ez+2.3),(ex+w,ez+1.2)],.2)*F*.8)
    # sobrancelha
    d,t=dpoli(x,u,suave([(1.5,1.55),(4,2.15),(6.7,2.7),(9.4,1.7)])); wb=np.interp(t,[0,.1,.65,1],[.62,.86,.8,.2]); cor=bota(cor,C['barba'],(1-st(wb-.06,wb+.06,d))*F)
    cor=T([(.75,1.0),(.95,2.4)],.2,'som2',.8)
    # barba: borda de cima por ângulo, com pontas
    ser=.35*np.sin(a*.9+1)*np.sin(a*.37)+.28*np.sin(a*2.3+u*2); top=np.interp(a,[0,6,13,22,31,42,54,64,72,78,200],[-9.0,-8.7,-8.9,-9.7,-9.5,-8.4,-6.4,-3.6,1,6,6])+ser*.8
    tras=np.interp(u,[-14,-10.5,-8.5,-7,6],[118,108,98,91,87]); b=st(-.12,.12,top-u)*st(-1.2,1.2,tras-a); b=np.maximum(b,st(-.2,.2,-14.6-u)*st(-.3,.3,-18.6-u)*0)
    lab=(1-st(.85,1.08,np.hypot(x/2.7,(u+11.75)/.72)))*F; 
    cor=bota(cor,C['barba'],b); fio=np.sin(X*5.2+np.sin(u*1.3)*1.2)*np.sin(u*1.9+X*1.1); cor=bota(cor,C['barbal'],b*st(.45,.7,fio)*st(-14,-9,u-.35*x)*.9)
    cor=bota(cor,hexa('#b5583a'),lab); cor=bota(cor,C['tinta']*.5,traco(x,u,[(0,-11.7),(1.6,-11.6),(2.9,-11.95)],.2,False)*F)
    # couro cabeludo atrás e embaixo do boné
    cb=np.maximum(st(100,104,a)*st(-12.6,-12.0,u),st(80,84,a)*st(-1.5,-.5,u)); cor=bota(cor,C['barba'],cb); cor=bota(cor,C['som'],(1-st(-12.4,-15,u))*(a>100)*(1-b)*0); return cor
def orelha_(P,N):
    q=U_(half(P)); r=np.hypot((q[:,1]+4.2)/2.6,(q[:,2]+4.6)/3.9); cor=np.tile(C['pele'],(len(P),1)); cor=bota(cor,C['som2'],(1-st(.5,.62,r))*(N[:,0]*np.sign(P[:,0])>.2)); cor=bota(cor,C['pele'],(1-st(.2,.3,np.hypot((q[:,1]+4.6)/2.6,(q[:,2]+4.9)/3.9)))); return bota(cor,[245,245,250],1-st(.55,.75,np.hypot(q[:,1]+3.8,q[:,2]+7.9)))
def cabelo_(P,N):
    cor=np.tile(C['barba'],(len(P),1)); return bota(cor,C['barbal']*1.25,st(.35,.6,np.sin(P[:,0]*3.4+P[:,1]*2.6+P[:,2]*3))*(N[:,1]>.05)*.9)
def bone_(P,N):
    q=U_(P); x,f,u=q.T; a=np.degrees(np.arctan2(x,f)); cor=np.tile(C['bone'],(len(P),1)); rz=(-2.6+6.7)/2+(6.7+2.6)/2*np.cos(np.radians(a)); al=u-rz; tras=(np.abs(a)>124)&(f<-16.2+0*al)&(al<1.4)
    R=np.hypot(x,f+.2); g=np.abs((a+30)%60-30)*np.pi/180*R; cor=bota(cor,C['bonel'],(1-st(.75,.9,np.abs(g-1.15)))*(al>2)*0); cor=bota(cor,C['boned'],(1-st(.22,.34,g))*(al>2.1)); cor=bota(cor,C['bonel'],(1-st(.12,.22,np.abs(g-.75)))*(al>2.1)*.8)
    cor=bota(cor,C['bonel'],st(.55,.8,np.sin(np.radians(a)*3+1.2))*st(9,12,u)*.55*(al>2.1))
    cor=bota(cor,C['boned'],1-st(.2,.35,np.abs(al-1.95))); cor=bota(cor,C['bonel'],(1-st(.14,.24,np.abs(al-1.15)))*.8); cor=bota(cor,C['bonel'],(1-st(1.3,1.5,R))*(u>12)); cor=bota(cor,C['boned'],(1-st(.16,.28,np.abs(R-1.5)))*(u>12))
    # haste dos óculos
    zz=np.interp(np.abs(a),[30,60,90,125],[12.2,11.2,9.0,6.6]); m=(np.abs(a)>34)*(np.abs(a)<122)*(al>1.2); d=np.abs(u-zz); cor=bota(cor,C['boned'],(1-st(.85,1.0,d))*m); cor=bota(cor,C['pratad'],(1-st(.5,.62,d))*m); cor=bota(cor,C['prata'],(1-st(.14,.24,np.abs(u-zz-.2)))*m)
    cor=bota(cor,C['creme'],coroa(x,u,0,3.9,3.7,.13)*(f<-8)*(al>2)); return cor
def aba_(P,N):
    q=U_(P); cor=np.tile(C['bone'],(len(P),1)); r=np.hypot(q[:,0]/11.5,(q[:,1]+13.2)/7.6); cor=bota(cor,C['bonel'],(1-st(.03,.05,np.abs(r-.82)))*(N[:,1]>0)*.8); return bota(cor,C['boned'],(N[:,1]<0)*1.)
def oculos_(P,N):
    from malha import lente,lc
    q=U_(half(P)); x,u=q[:,0],q[:,2]; g=np.hypot(P[:,0]*0,0); d,_=dpoli(x,u,list(lente)+[lente[0]]); den=dentro(x,u,lente); t=np.clip((x*.55-u*.9+9.2)/7.4,0,1); X=P[:,0]; t=np.where(X>0,np.clip((-(x-5.8)*.0+(13.2-u))/6.2*.55+np.clip((x-1)/9.5,0,1)*.45,0,1),np.clip((13.2-u)/6.2*.55+np.clip((10.5-x)/9.5,0,1)*.45,0,1))
    c0,c1,c2=hexa('#ffe25a'),hexa('#ff8f1f'),hexa('#e2301a'); L=np.where(t[:,None]<.5,c0+(c1-c0)*(t*2)[:,None],c1+(c2-c1)*(t*2-1)[:,None])
    cor=np.tile(hexa('#9aa0a9'),(len(P),1)); cor=bota(cor,hexa('#4a4e57'),(1-den)*st(.3,.5,d)); cor=bota(cor,L,den); cor=bota(cor,C['boned'],(1-st(.13,.25,np.abs(np.where(den>0,-d,d)+.12))))
    xl=np.where(X>0,x-1,10.4-x); return bota(cor,[255,246,220],den*(d>.6)*(1-st(.42,.6,np.abs((xl-3.4)+(u-10.4)*.75)))*(u>9.6)*.9)
def corrente_(P,N,UVl):
    e=np.abs((UVl[1]*52)%1-.5)*2; cor=np.tile(C['prata'],(len(P),1)); cor=bota(cor,[255,255,255],st(.0,.3,UVl[2])*(e<.7)*.95); return bota(cor,hexa('#3d424b'),st(.68,.86,e))
def coroa_(P,N):
    y=P[:,1]; from malha import c0; cor=np.tile(np.array([244.,246,250]),(len(P),1)); return bota(cor,C['pratad'],(1-st(.2,.3,np.abs(y-c0[1]+2.3)))+(N[:,2]<.35)*.8)
def chinelo_(P,N,nome):
    cor=np.tile(C['chi'],(len(P),1)); 
    if nome.startswith('sola'): q=half(P)-AN; u=q@FB[:,1]; cor=bota(cor,C['chil'],(1-st(.12,.2,np.abs(u+7.2)))*.9); cor=bota(cor,C['chil'],st(-6.5,-6.42,u)*.35)
    else: cor=bota(cor,C['chil'],st(.6,.8,N@FB[:,1])*.7)
    return cor
def relogio_(P,N,nome):
    cor=np.tile(hexa('#222228'),(len(P),1))
    if nome=='mostrador':
        from malha import cc; r=np.linalg.norm(P-cc-((P-cc)@FAout)[:,None]*FAout,axis=1); cor=bota(cor,hexa('#8c919b'),st(1.55,1.65,r)*(1-st(2.1,2.2,r))); cor=bota(cor,hexa('#101a2c'),1-st(1.5,1.6,r)); d=(P-cc)@FA[:,0]; e=(P-cc)@np.cross(FA[:,0],FAout); cor=bota(cor,[190,235,255],(1-st(.12,.2,np.minimum(np.where(d>0,np.abs(e),9),np.where(e>0,np.abs(d-.0),9))))*(r<1.1))
    else: s=(half(P)-E_)@FA[:,0]; cor=bota(cor,hexa('#4a4a55'),(1-st(.1,.2,np.minimum(np.abs(s-21.2),np.abs(s-23.4))))*.9)
    return cor
def pintar(V,N,UV,F,faixa,TEX):
    n=TEX*SS_; P=np.zeros((n,n,3),np.float32); NN=np.zeros((n,n,3),np.float32); idp=np.full((n,n),-1,int); nomes=list(faixa); uvl=np.zeros((n,n,2),np.float32)
    for k,nome in enumerate(nomes):
        a,b,p=faixa[nome]
        if p.espelho: continue
        for t in F[a:b]:
            uv=UV[t]*n-.5; lo=np.maximum(np.floor(uv.min(0)-1).astype(int),0); hi=np.minimum(np.ceil(uv.max(0)+1).astype(int),n-1)
            X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1)); a0,b0,c0=uv; d=(b0[0]-a0[0])*(c0[1]-a0[1])-(b0[1]-a0[1])*(c0[0]-a0[0])
            if abs(d)<1e-6: continue
            w1=((X-a0[0])*(c0[1]-a0[1])-(Y-a0[1])*(c0[0]-a0[0]))/d; w2=((b0[0]-a0[0])*(Y-a0[1])-(b0[1]-a0[1])*(X-a0[0]))/d; w0=1-w1-w2; m=(w0>-.02)&(w1>-.02)&(w2>-.02)
            if not m.any(): continue
            y,x=Y[m],X[m]; w=np.stack([w0[m],w1[m],w2[m]],1); P[y,x]=w@V[t]; NN[y,x]=w@N[t]; idp[y,x]=k; uvl[y,x]=w@UV[t]
    img=np.zeros((n,n,3)); img[:]=C['pele']
    for k,nome in enumerate(nomes):
        m=idp==k
        if not m.any(): continue
        p=faixa[nome][2]; Q=P[m].astype(float); Nn=nz(NN[m].astype(float)); s=p.seg
        if nome=='tronco': c=tronco_(Q,Nn)
        elif nome.startswith('braco'): c=braco_(Q,Nn,nome[-1]=='E')
        elif s=='mao': c=mao_(Q,Nn,nome)
        elif s=='perna': c=perna_(Q,Nn)
        elif s=='pe': c=pe_(Q,Nn)
        elif s=='bermuda': c=bermuda_(Q,Nn)
        elif s=='cabeca': c=cabeca_(Q,Nn)
        elif s=='orelha': c=orelha_(Q,Nn)
        elif s=='cabelo': c=cabelo_(Q,Nn)
        elif nome=='aba': c=aba_(Q,Nn)
        elif s=='bone': c=bone_(Q,Nn)
        elif s=='oculos': c=oculos_(Q,Nn)
        elif s=='corrente': vv=uvl[m]; c=corrente_(Q,Nn,(None,(vv[:,1]-vv[:,1].min())/np.ptp(vv[:,1]),(grad(corpo,Q)*Nn).sum(1)))
        elif nome=='coroa': c=coroa_(Q,Nn)
        elif s=='chinelo': c=chinelo_(Q,Nn,nome)
        elif s in('relogio','mostrador'): c=relogio_(Q,Nn,nome)
        else: c=np.tile(C['prata'],(len(Q),1))
        img[m]=np.clip(c,0,255)
    ok=idp>=0
    for _ in range(8): # espalha a borda (sem costura quando a textura diminui)
        s=np.zeros_like(img); q=np.zeros((n,n))
        for dy,dx in((0,1),(0,-1),(1,0),(-1,0)): s+=np.roll(img*ok[...,None],(dy,dx),(0,1)); q+=np.roll(ok,(dy,dx),(0,1))
        m=(~ok)&(q>0); img[m]=s[m]/q[m][:,None]; ok=ok|m
    return np.clip(img.reshape(TEX,SS_,TEX,SS_,3).mean((1,3))+.5,0,255).astype(np.uint8)
