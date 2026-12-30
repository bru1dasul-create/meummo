# OS OSSOS E AS ANIMAÇÕES: as bases gravadas do animador 2.5D viram a transformação de cada osso; ajudantes de meia-volta seguram o volume nas juntas.
import json, struct
from forma import *
from malha import BONES,BI,HA,HD,HS3,mp
PAI={'pelvis':None,'coluna':'pelvis','peito':'coluna','pescoco':'peito','cabeca':'pescoco'}
for s in 'ED': PAI.update({'ombro'+s:'peito','braco'+s:'peito','bracoG'+s:'braco'+s,'cotovelo'+s:'bracoG'+s,'antebraco'+s:'bracoG'+s,'antebracoG'+s:'antebraco'+s,'mao'+s:'antebraco'+s,'dedos'+s:'mao'+s,'dedos2'+s:'dedos'+s,'polegar'+s:'mao'+s,'quadril'+s:'pelvis','coxa'+s:'pelvis','joelho'+s:'coxa'+s,'canela'+s:'coxa'+s,'pe'+s:'canela'+s,'ponta'+s:'pe'+s})
def qdeR(R):
    t=np.trace(R)
    if t>0: s=np.sqrt(t+1)*2; q=[(R[2,1]-R[1,2])/s,(R[0,2]-R[2,0])/s,(R[1,0]-R[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(R))); j,k=(i+1)%3,(i+2)%3; s=np.sqrt(max(1e-12,1+R[i,i]-R[j,j]-R[k,k]))*2; q=[0]*4; q[i]=s/4; q[j]=(R[j,i]+R[i,j])/s; q[k]=(R[k,i]+R[i,k])/s; q[3]=(R[k,j]-R[j,k])/s
    q=np.array(q); return q/np.linalg.norm(q)
def Rdeq(q): x,y,z,w=q; return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def slerpR(A,B,t):
    a,b=qdeR(A),qdeR(B); d=a@b
    if d<0: b,d=-b,-d
    if d>.9995: q=a+(b-a)*t
    else: o=np.arccos(d); q=(a*np.sin((1-t)*o)+b*np.sin(t*o))/np.sin(o)
    return Rdeq(q/np.linalg.norm(q))
def leva(u,v): # menor giro que leva u em v
    u,v=nz(u),nz(v); c=np.cross(u,v); d=u@v
    if d<-.9999: return -np.eye(3)
    K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]); return np.eye(3)+K+K@K/(1+d)
def eixo(k,a): k=nz(k); K=np.array([[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
o_=lambda f,k: np.array(f[k]['o'],float)
def deltas(f):
    """giro (em relação à modelagem) e origem de cada osso num quadro"""
    D={};O={}; B=lambda k: base(f[k])@base(BIND[k]).T
    D['pelvis']=B('pelvis'); O['pelvis']=o_(f,'pelvis'); D['peito']=B('chest'); O['peito']=o_(f,'chest'); D['coluna']=slerpR(D['pelvis'],D['peito'],.5); O['coluna']=np.array(f['waist'])
    D['cabeca']=B('head'); hb=o_(BIND,'head')+v3(0,-9,-1); O['cabeca']=o_(f,'head')+D['cabeca']@(hb-o_(BIND,'head')); D['pescoco']=slerpR(D['peito'],D['cabeca'],.5); O['pescoco']=np.array(f['neckBase'])
    for s in 'ED':
        ax=lambda k: np.array(f[k]['a']); a0=lambda k: np.array(BIND[k]['a'])
        ua=D['peito']; sw=leva(ua@a0('upperArm'+s),ax('upperArm'+s))@ua; full=B('upperArm'+s); D['braco'+s]=sw; D['ombro'+s]=slerpR(ua,sw,.5); D['bracoG'+s]=slerpR(sw,full,.8)
        O['ombro'+s]=O['braco'+s]=O['bracoG'+s]=o_(f,'upperArm'+s); fa=leva(D['bracoG'+s]@a0('forearm'+s),ax('forearm'+s))@D['bracoG'+s]; D['antebraco'+s]=fa; D['cotovelo'+s]=slerpR(D['bracoG'+s],fa,.5); O['antebraco'+s]=O['cotovelo'+s]=o_(f,'forearm'+s)
        h=B('hand'+s); D['mao'+s]=h; O['mao'+s]=o_(f,'hand'+s); tw=leva(h@a0('hand'+s),ax('forearm'+s))@h; D['antebracoG'+s]=slerpR(fa,tw,.5); O['antebracoG'+s]=O['antebraco'+s]
        # dedos: fecham em volta do eixo do polegar, para a palma
        m=v3(1 if s=='E' else -1,1,1); k=HS3*m; c=f['fist'+s]; sg=1 if s=='E' else -1; ea=HA*m; ed=HD*m
        gira=lambda ang: (lambda R: R if (R@ea)@ed<0 else R.T)(eixo(k,ang)); d1=gira(np.radians(14+66*c)); d2=gira(np.radians(28+142*c))
        mm=lambda p: W*m+(p-W)*m; O['dedos'+s]=O['mao'+s]+h@(mm(mp(8.6,0,0))-W*m); D['dedos'+s]=h@d1; O['dedos2'+s]=O['dedos'+s]+h@d1@((mp(13,0,0)-mp(8.6,0,0))*m); D['dedos2'+s]=h@d2
        pol=eixo(ea,np.radians(55*c)*(1)); pol=pol if (pol@k)@ed<0 or c==0 else pol.T; pol2=(lambda R:R if (R@ea)@k<0 else R.T)(eixo(ed,np.radians(4+22*c))); D['polegar'+s]=h@pol@pol2; O['polegar'+s]=O['mao'+s]+h@((mp(1.8,-.6,2.2)-W)*m)
        th=B('thigh'+s); D['coxa'+s]=th; D['quadril'+s]=slerpR(D['pelvis'],th,.5); O['coxa'+s]=O['quadril'+s]=o_(f,'thigh'+s); sh=B('shin'+s); D['canela'+s]=sh; D['joelho'+s]=slerpR(th,sh,.5); O['canela'+s]=O['joelho'+s]=o_(f,'shin'+s)
        D['pe'+s]=B('foot'+s); O['pe'+s]=o_(f,'foot'+s); D['ponta'+s]=B('toe'+s); O['ponta'+s]=o_(f,'toe'+s)
    return D,O
def glb(V,N,UV,J,WW,F,img,ESC,SUB):
    bb=bytearray(); views=[]; acc=[]
    def poe(a,tipo,comp,alvo=None,norm=False,mm=False):
        while len(bb)%4: bb.append(0)
        o=len(bb); a=np.ascontiguousarray(a); bb.extend(a.tobytes()); v=dict(buffer=0,byteOffset=o,byteLength=a.nbytes)
        if alvo: v['target']=alvo
        views.append(v); d=dict(bufferView=len(views)-1,componentType=comp,count=len(a),type=tipo)
        if norm: d['normalized']=True
        if mm: d['min']=np.atleast_1d(a.min(0)).tolist(); d['max']=np.atleast_1d(a.max(0)).tolist()
        acc.append(d); return len(acc)-1
    # ordem dos vértices do GLB
    n4=np.concatenate([np.clip(np.round(N*127),-127,127),np.zeros((len(N),1))],1).astype(np.int8); w8=np.floor(WW*255+.5).astype(int); w8[:,0]+=255-w8.sum(1)
    pos=poe(V.astype('<f4'),'VEC3',5126,34962,mm=True)
    while len(bb)%4: bb.append(0)
    o=len(bb); bb.extend(n4.tobytes()); views.append(dict(buffer=0,byteOffset=o,byteLength=n4.nbytes,byteStride=4,target=34962)); acc.append(dict(bufferView=len(views)-1,componentType=5120,count=len(N),type='VEC3',normalized=True)); nor=len(acc)-1
    uv=poe(np.clip(np.round(UV*65535),0,65535).astype('<u2'),'VEC2',5123,34962,True); jo=poe(J.astype(np.uint8),'VEC4',5121,34962); we=poe(w8.astype(np.uint8),'VEC4',5121,34962,True); ix=poe(F.reshape(-1).astype('<u2'),'SCALAR',5123,34963)
    D0,O0=deltas_bind(); up=v3(0,SUB,0); mund={b:(D0[b],(O0[b]+up)*ESC) for b in BONES}
    def locais(M):
        L={}
        for b in BONES:
            R,o=M[b]; p=PAI[b]
            if p: Rp,op=M[p]; L[b]=(Rp.T@R,Rp.T@(o-op))
            else: L[b]=(R,o)
        return L
    L0=locais(mund); nodes=[]
    for b in BONES:
        R,o=L0[b]; n=dict(name=b,translation=[round(float(x),6) for x in o]); q=qdeR(R)
        if abs(q[3])<.999999: n['rotation']=[float(x) for x in q]
        f=[BI[c] for c in BONES if PAI[c]==b]
        if f: n['children']=f
        nodes.append(n)
    ib=np.array([np.vstack([np.hstack([mund[b][0].T,(-mund[b][0].T@mund[b][1])[:,None]]),[0,0,0,1]]).T for b in BONES]); ibm=poe(ib.astype('<f4').reshape(len(BONES),16),'MAT4',5126)
    nodes.append(dict(name='heroi',mesh=0,skin=0)); nodes.append(dict(name='Heroi',children=[0,len(BONES)]))
    anims=[]; tot=0
    for nome in('parado','andar','correr','atirar'):
        A=ANIM[nome]; fr=A['frames']; Ls=[]
        for f in fr: D,O=deltas(f); Ls.append(locais({b:(D[b],(O[b]+up)*ESC) for b in BONES}))
        n=len(Ls); 
        if A['loop']:
            if A.get('extra') and len(A['extra'])>1: # emenda: os últimos quadros escorregam para o começo
                m=len(A['extra']); Lx=[locais({b:(D[b],(O[b]+up)*ESC) for b in BONES}) for D,O in map(deltas,A['extra'])]
                for i in range(m):
                    t=1-(i+1)/(m+1); t=t*t*(3-2*t); Ls[i]={b:(slerpR(Ls[i][b][0],Lx[i][b][0],t),Ls[i][b][1]*(1-t)+Lx[i][b][1]*t) for b in BONES}
            else: # passada: reparte o restinho da diferença
                Lf=locais({b:(D[b],(O[b]+up)*ESC) for b in BONES for D,O in [deltas(A['extra'][0])]}) if A.get('extra') else Ls[0]
                for i in range(n):
                    t=i/n; Ls[i]={b:(slerpR(Ls[i][b][0],Ls[i][b][0]@(Lf[b][0].T@Ls[0][b][0]),t),Ls[i][b][1]+(Ls[0][b][1]-Lf[b][1])*t) for b in BONES}
            Ls.append(Ls[0])
        tm=np.linspace(0,A['dur'],len(Ls)); ti=poe(tm.astype('<f4'),'SCALAR',5126,mm=True); ch=[];sa=[]; antes=len(bb)
        for b in BONES:
            q=np.array([qdeR(L[b][0]) for L in Ls])
            for i in range(1,len(q)):
                if q[i]@q[i-1]<0: q[i]*=-1
            p=np.array([L[b][1] for L in Ls])
            if np.abs(q-q[0]).max()>4e-4 or 1-abs(q[0]@qdeR(L0[b][0]))>1e-6:
                parado=np.abs(q-q[0]).max()<=4e-4; ii=[0,len(q)-1] if parado else range(len(q)); tt=poe(tm[[0,-1]].astype('<f4'),'SCALAR',5126,mm=True) if parado else ti
                sa.append(dict(input=tt,output=poe(np.round(q[list(ii)]*32767).astype('<i2'),'VEC4',5122,norm=True),interpolation='LINEAR')); ch.append(dict(sampler=len(sa)-1,target=dict(node=BI[b],path='rotation')))
            if np.abs(p-L0[b][1]).max()>.0012: sa.append(dict(input=ti,output=poe(p.astype('<f4'),'VEC3',5126),interpolation='LINEAR')); ch.append(dict(sampler=len(sa)-1,target=dict(node=BI[b],path='translation')))
        anims.append(dict(name=nome,channels=ch,samplers=sa)); tot+=len(bb)-antes
    print('animações KB',tot//1024)
    while len(bb)%4: bb.append(0)
    o=len(bb); bb.extend(img); views.append(dict(buffer=0,byteOffset=o,byteLength=len(img)))
    while len(bb)%4: bb.append(0)
    g=dict(asset=dict(version='2.0',generator='heroi'),scene=0,scenes=[dict(nodes=[len(nodes)-1])],nodes=nodes,skins=[dict(joints=list(range(len(BONES))),inverseBindMatrices=ibm,skeleton=0)],
        meshes=[dict(name='heroi',primitives=[dict(attributes=dict(POSITION=pos,NORMAL=nor,TEXCOORD_0=uv,JOINTS_0=jo,WEIGHTS_0=we),indices=ix,material=0)])],
        materials=[dict(name='heroi',pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),metallicFactor=0,roughnessFactor=1))],textures=[dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=0)))],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],
        images=[dict(bufferView=len(views)-1,mimeType='image/webp')],extensionsUsed=['EXT_texture_webp'],extensionsRequired=['EXT_texture_webp'],animations=anims,accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(bb))])
    js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4); return struct.pack('<4sII',b'glTF',2,28+len(js)+len(bb))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(bb),b'BIN\0')+bytes(bb)
def deltas_bind():
    """na modelagem todo osso nasce sem giro (os eixos do mundo): só a origem interessa"""
    D,O=deltas(BIND); return {b:np.eye(3) for b in BONES},O
