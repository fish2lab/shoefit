import bpy,sys,numpy as np
W=sys.argv[1]
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1])
o=bpy.data.objects['GEO-body_female_realistic']
sc=bpy.context.scene
if o.name not in sc.collection.objects: sc.collection.objects.link(o)
m=o.modifiers[0]
for L in range(0,4):
    m.levels=L; bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    me=o.evaluated_get(dg).to_mesh()
    n=len(me.vertices); v=np.empty(n*3,np.float32); me.vertices.foreach_get('co',v); v=v.reshape(-1,3)
    f=np.array([(tuple(p.vertices)+(p.vertices[-1],))[:4] for p in me.polygons])
    print(L,n,len(f),v.min(0),v.max(0)); np.savez(f'{W}/body{L}.npz',v=v,f=f)
