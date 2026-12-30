# Junta as peças: triângulos, normais, recortes na textura, pintura, ossos, animações → GLB
import sys, struct, io, time
from malha import *
from PIL import Image
T0=time.time(); ESC=1.045/100; SUBIDA=1.55; TEX=1024
def tris(p):
    R,C=p.R,p.C; q=[]; cc=C if p.fechado else C-1
    for r in range(R-1):
        for c in range(cc):
            if (r,c) in p.furo: continue
            a,b,d,e=(r,c),(r,(c+1)%C),(r+1,c),(r+1,(c+1)%C)
            for t in ((a,b,e),(a,e,d)):
                X=[p.P[i] for i in t]
                if np.linalg.norm(np.cross(X[1]-X[0],X[2]-X[0]))>1e-4: q.append((r,c,t))
    return q
def capas(p):
    out=[]
    for k,liga in enumerate(p.capas):
        if liga: out.append(0 if k==0 else p.R-1)
    return out
# ---- recortes: cada peça vira um retângulo (linhas × colunas), com o tamanho real
rects=[]; info={}
for p in PARTES:
    P=p.P; Q=np.concatenate([P,P[:,:1]],1) if p.fechado else P
    du=np.linalg.norm(np.diff(Q,axis=1),axis=2); dv=np.linalg.norm(np.diff(P,axis=0),axis=2)
    p.us=np.concatenate([[0],np.cumsum(du.mean(0)+1e-3)]); p.us/=p.us[-1]; lin=dv.mean(1)+.02; p.vs=np.concatenate([[0],np.cumsum(lin)]); p.vs/=p.vs[-1]
    w=np.percentile(du.sum(1),75)*p.dens; h=lin.sum()*p.dens
    if p.plano:
        A_,B_=p.plano(P.reshape(-1,3)); p.uvp=((A_-A_.min())/np.ptp(A_),(B_-B_.min())/np.ptp(B_)); w,h=np.ptp(A_)*p.dens,np.ptp(B_)*p.dens
    info[p.nome]=[w,h]
    if not p.espelho: rects.append(p)
PAD=3
def empacota(k):
    it=sorted(rects,key=lambda p:-info[p.nome][1]); pos={}; x=y=0; alt=0; linhas=[]
    # prateleiras com aproveitamento: encaixa em prateleira aberta que ainda caiba
    for p in it:
        w=max(6,int(round(info[p.nome][0]*k)))+2*PAD; h=max(4,int(round(info[p.nome][1]*k)))+2*PAD; 
        if w>TEX: return None
        ok=False
        for L in linhas:
            for S_ in L['cols']:
                if S_['w']>=w and L['h']-S_['y']>=h and S_['y']>0: pos[p.nome]=(S_['x'],L['y']+S_['y'],w,h); S_['y']+=h; ok=True; break
            if ok: break
            if TEX-L['x']>=w and L['h']>=h: pos[p.nome]=(L['x'],L['y'],w,h); L['cols'].append(dict(x=L['x'],w=w,y=h)); L['x']+=w; ok=True; break
        if not ok:
            if y+h>TEX: return None
            linhas.append(dict(y=y,h=h,x=w,cols=[dict(x=0,w=w,y=h)])); pos[p.nome]=(0,y,w,h); y+=h
    return pos
k=20.
while (pos:=empacota(k)) is None: k*=.98
print('textura: %.1f px por cm (densidade 1)'%k)
# ---- vértices
info_us={p.nome:p.us for p in PARTES}
V=[];N=[];UV=[];J=[];WW=[];F=[];chart=[]; faixa={}
for pi,p in enumerate(PARTES):
    dono=p.espelho or p.nome; x,y,w,h=pos[dono]; T=tris(p); C2=p.C+(1 if p.fechado else 0)
    # orientação: normal para fora do meio do anel
    cen=p.P.mean(1,keepdims=True); 
    if not p.fechado: cen=np.broadcast_to(p.P.reshape(-1,3).mean(0),cen.shape)
    s=0
    for r,c,t in T:
        X=[p.P[i] for i in t]; n=np.cross(X[1]-X[0],X[2]-X[0]); s+=n@((X[0]+X[1]+X[2])/3-(cen[t[0][0],0]+cen[t[2][0],0])/2)
    if p.nome in('coroa','mostrador') or p.nome.startswith('oculos'): # tampa chata: vira pelo lado de fora conhecido
        ref={'coroa':v3(0,0,1),'mostrador':FAout}.get(p.nome,v3(0,0,1)); s=sum(np.cross(p.P[t[1]]-p.P[t[0]],p.P[t[2]]-p.P[t[0]])@ref for r,c,t in T)
    flip=s<0; base0=len(V); usados={}
    # normais da malha (por posição)
    nm={}; key=lambda q: tuple(np.round(q,2))
    fs=[]
    for r,c,t in T:
        X=[p.P[i] for i in t]; n=np.cross(X[1]-X[0],X[2]-X[0])*(-1 if flip else 1)
        for q in X: nm[key(q)]=nm.get(key(q),0)+n
    pts=p.P.reshape(-1,3); ws=p.pesos(pts); gn=grad(p.normal,pts) if p.normal else None
    esp=p.nome[-1]=='D' and p.espelho; ious=info_us[p.espelho] if esp else p.us
    def vert(r,c):
        kk=(r,c)
        if kk in usados: return usados[kk]
        cc=c%p.C; i=r*p.C+cc; q=p.P[r,cc]; n=gn[i] if gn is not None else nz(nm.get(key(q),v3(0,1,0)))
        uu=ious[p.C-c] if esp else ious[c]
        vv=p.vs[r]
        if p.plano: uu,vv=p.uvp[0][i],p.uvp[1][i]
        V.append(q); N.append(n); UV.append(((x+PAD+uu*(w-2*PAD))/TEX,(y+PAD+vv*(h-2*PAD))/TEX))
        d=sorted(ws[i].items(),key=lambda a:-a[1])[:4]; d=[(a,b) for a,b in d if b>.01]; tt=sum(b for _,b in d)
        J.append([BI[a] for a,_ in d]+[0]*(4-len(d))); WW.append([b/tt for _,b in d]+[0]*(4-len(d))); usados[kk]=len(V)-1; return usados[kk]
    f0=len(F)
    for r,c,t in T:
        cols=[c if q[1]==c else c+1 for q in t]
        ids=[vert(q[0],cc) for q,cc in zip(t,cols)]; F.append(ids[::-1] if flip else ids)
    for r in capas(p):
        cx=p.P[r].mean(0); ids=[vert(r,c) for c in range(p.C)]; fora=cx-p.P[1 if r==0 else r-1].mean(0)
        t=[(ids[0],ids[i],ids[i+1]) for i in range(1,p.C-1)]; n=np.cross(p.P[r,1]-p.P[r,0],p.P[r,2]-p.P[r,0]); 
        F+= [a if sum(np.cross(V[b[1]]-V[b[0]],V[b[2]]-V[b[0]])@fora for b in t)>0 else a[::-1] for a in t]
    faixa[p.nome]=(f0,len(F),p)
V=np.array(V);N=np.array(N);UV=np.array(UV);J=np.array(J);WW=np.array(WW);F=np.array(F)
print('triângulos',len(F),'vértices',len(V),'ossos',len(BONES)); 
from collections import Counter
cc=Counter()
for n,(a,b,p) in faixa.items(): cc[p.seg if n not in('tronco',) else 'tronco']+=b-a
print(dict(cc))
import pinta
img=pinta.pintar(V,N,UV,F,faixa,TEX)
buf=io.BytesIO(); Image.fromarray(img).save(buf,'WEBP',quality=92,method=6); Image.fromarray(img).save(AQUI+'/textura.png'); print('textura KB',len(buf.getvalue())//1024)
import ossos
glb=ossos.glb(V*ESC+v3(0,SUBIDA*ESC,0),N,UV,J,WW,F,buf.getvalue(),ESC,SUBIDA)
open(AQUI+'/../pecas/heroi.glb','wb').write(glb); print('GLB KB',len(glb)//1024,'tempo %.1f s'%(time.time()-T0))
