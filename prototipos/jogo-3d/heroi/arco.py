# O arco de bambu (peça solta, presa no osso maoE pelo jogo): cabo na origem, +Y para a ponta de cima, +Z para onde a flecha vai. Cor por vértice.
import json, struct
from forma import *
E=1.045/100; pts=[];ra=[];co=[]; B=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)])**2.2
bam,esc,cou,pon=B('#d3a548'),B('#8a5f22'),B('#5b2c18'),B('#3a2413')
def ponto(y): t=max(0,(abs(y)-5)/56); return v3(0,y,-(13*t*t-2.6*t**6))
ys=[0,4.8,5.2,14,14.8,15.6,28,28.8,29.6,42,42.8,43.6,56,61]; rr=[1.75,1.75,1.45,1.4,1.7,1.4,1.3,1.6,1.25,1.1,1.4,1.05,.9,.55]; cc=[cou,cou,bam,bam,esc,bam,bam,esc,bam,bam,esc,bam,pon,pon]
ys=[-y for y in ys[:0:-1]]+ys; rr=rr[:0:-1]+rr; cc=cc[:0:-1]+cc; n=5; V=[];N=[];C=[]; F=[]
for i,y in enumerate(ys):
    c=ponto(y); t=nz(ponto(y+.5)-ponto(y-.5)); x=v3(1,0,0); z=np.cross(x,t)
    for k in range(n):
        a=2*np.pi*k/n+.3; d=np.cos(a)*x+np.sin(a)*z; V.append((c+d*rr[i])*E); N.append(d); C.append(cc[i])
m=len(ys)
for i in range(m-1):
    for k in range(n): a,b,c,d=i*n+k,i*n+(k+1)%n,(i+1)*n+k,(i+1)*n+(k+1)%n; F+=[(a,c,d),(a,d,b)]
for i,s in((0,1),(m-1,-1)): F+=[(i*n,i*n+k,i*n+k+1)[::s] for k in range(1,n-1)]
V=np.array(V,'<f4');N=np.array(N,'<f4');C=np.array(C,'<f4');F=np.array(F,'<u2').reshape(-1)
q=F.reshape(-1,3); fn=np.cross(V[q[:,1]]-V[q[:,0]],V[q[:,2]]-V[q[:,0]]); 
if (fn*N[q[:,0]]).sum()<0: F=q[:,::-1].reshape(-1).copy()
bb=b'';vi=[];ac=[]
for a,t,ct in((V,'VEC3',5126),(N,'VEC3',5126),(C,'VEC3',5126),(F,'SCALAR',5123)):
    vi.append(dict(buffer=0,byteOffset=len(bb),byteLength=a.nbytes)); d=dict(bufferView=len(vi)-1,componentType=ct,count=len(a),type=t)
    if a is V: d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
    ac.append(d); bb+=a.tobytes(); bb+=b'\0'*(-len(bb)%4)
g=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(name='arco',mesh=0,extras=dict(pontas=[(ponto(61)*E).tolist(),(ponto(-61)*E).tolist()]))],meshes=[dict(name='arco',primitives=[dict(attributes=dict(POSITION=0,NORMAL=1,COLOR_0=2),indices=3,material=0)])],materials=[dict(name='arco')],accessors=ac,bufferViews=vi,buffers=[dict(byteLength=len(bb))])
js=json.dumps(g).encode(); js+=b' '*(-len(js)%4); open(AQUI+'/../pecas/arco.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(js)+len(bb))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(bb),b'BIN\0')+bb); print('arco tris',len(F)//3)
# encaixes (no espaço de cada osso da mão, que na modelagem está alinhado com o mundo)
from malha import HA,HD,HS3,mp
z=nz(.96*HA+.26*HD); y=nz(HS3-z*(HS3@z)); x=np.cross(y,z); R=np.stack([x,y,z],1)
from ossos import qdeR
print(json.dumps(dict(arco=dict(osso='maoE',p=((mp(9.9,-2.3,0)-W)*E).round(4).tolist(),q=qdeR(R).round(4).tolist()),corda=dict(osso='maoD',p=((mp(9.6,-2.6,1.2)-W)*v3(-1,1,1)*E).round(4).tolist()))))
