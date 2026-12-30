# confere o GLB: ciclos fechados, limites, onde a colher bate
import struct, json, sys, numpy as np
b=open(sys.argv[1],'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); B=b[28+n:]
def rd(i):
    a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; c={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]; t={5126:'f4',5122:'i2'}[a['componentType']]; return np.frombuffer(B,t,a['count']*c,v['byteOffset']).reshape(-1,c)/(32767 if t=='i2' else 1)
for an in J.get('animations',[]):
    e=0; k=0
    for c in an['channels']:
        o=rd(an['samplers'][c['sampler']]['output']); k+=len(o); e=max(e,np.abs(o[0]-o[-1]).max())
    print(an['name'],'canais',len(an['channels']),'chaves',k,'diferenca fim-comeco',round(float(e),5))
p=J['meshes'][0]['primitives']; print('malhas',len(J['meshes']),'primitivas',sum(len(m['primitives']) for m in J['meshes']),'vertices',[J['accessors'][q['attributes']['POSITION']]['count'] for m in J['meshes'] for q in m['primitives']],'ossos',[len(s['joints']) for s in J.get('skins',[])],'imagens',[(i['mimeType'],J['bufferViews'][i['bufferView']]['byteLength']) for i in J.get('images',[])], 'ext', J.get('extensionsUsed'))
