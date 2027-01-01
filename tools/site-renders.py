# Renders the product pictures in site/media/photos with Blender's Cycles. Needs Python 3.13 and: pip install bpy numpy
# First run tools/site-models.py on a COPY of this repository with a third argument. Copy the .exr files from
# bpy's datafiles/studiolights/world (CC0, Poly Haven) into a folder called hdr here. Then:
# python tools/site-renders.py <that copy> <hoopoe|aetos|proteus|bowseye> <folder>/NAME-COLOUR.png 1200 976 48 env=studio colours=cream,navy [close]
# COLOUR in the file name is filled in for you. The colours are the ones in site/js/colours.js.
# Other words you can add: clear norail (a cut-out with a soft shadow, lit by a neutral room, for sites/shared/img/cut-*), night (beside dark water, for night-*).
# Fade the edges of a cut-out with tools/site-fade.py, then turn either into webp with ffmpeg.
import bpy,json,sys,base64,math,array,time
from mathutils import Vector,Matrix
import numpy as np
a=sys.argv[1:]; root,name,out,W,H,SPP=a[0],a[1],a[2],int(a[3]),int(a[4]),int(a[5]); clear='clear' in a[6:]
HUE=dict(hoopoe='f5b98b',aetos='e98069',proteus='a3cdc3',bowseye='bcc6e6')
SCREEN={('hoopoe',8),('hoopoe',23),('aetos',18),('aetos',22),('aetos',38),('aetos',39),('aetos',40),('proteus',11),('proteus',21),('proteus',22),('proteus',23),('proteus',26),('proteus',53),('proteus',75)}
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in(0,2,4)]; return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)+(1,)
RADIUS=dict(aetos=12.5,proteus=12.5)
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
d=json.load(open(f'{root}/site/models/{name}.json')); TIP=math.radians(-37) if name in('aetos','proteus') and 'stage' not in a else 0
mats={}
PAL={c['id']:c for c in json.loads(open(f'{root}/site/js/colours.js').read().split('export const COLOURS = ')[1].rstrip().rstrip(';'))}
def mat(c,k,screen,tint=False):
    key=(c,k,screen,tint)
    if key in mats: return mats[key]
    m=bpy.data.materials.new(str(key)); m.use_nodes=True; nt=m.node_tree; N=nt.nodes; L=nt.links; b=next(n for n in N if n.type=='BSDF_PRINCIPLED'); out_=next(n for n in N if n.type=='OUTPUT_MATERIAL')
    I=b.inputs; I['Base Color'].default_value=lin(c)
    bev=N.new('ShaderNodeBevel'); bev.samples=6; bev.inputs['Radius'].default_value=.0016
    last=bev.outputs[0]
    def bump(scale,strength,dist,detail=2):
        nonlocal last
        tc=N.new('ShaderNodeTexCoord'); n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; L.new(tc.outputs['Object'],n.inputs['Vector'])
        bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=strength; bp.inputs['Distance'].default_value=dist; L.new(n.outputs[0],bp.inputs['Height']); L.new(last,bp.inputs['Normal']); last=bp.outputs[0]
    if screen: I['Roughness'].default_value=.55; I['Coat Weight'].default_value=.6; I['Coat Roughness'].default_value=.02
    def smudge():
        tc=N.new('ShaderNodeTexCoord'); n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=5; n.inputs['Detail'].default_value=9; n.inputs['Distortion'].default_value=1.2; q=N.new('ShaderNodeMapRange'); q.inputs[1].default_value=.42; q.inputs[2].default_value=.7; q.inputs['To Min'].default_value=.03; q.inputs['To Max'].default_value=.2; L.new(tc.outputs['Object'],n.inputs['Vector']); L.new(n.outputs[0],q.inputs[0]); L.new(q.outputs[0],I['Coat Roughness'])
    if screen or c in('1a100c','15110f'): smudge()
    if screen: I['Base Color'].default_value=tuple(x*.9 for x in lin(c)[:3])+(1,)
    if screen:
        # the screen layers are flat; saying so directly avoids facets from the rounded coordinates
        x=d['axis']; nn=Matrix.Rotation(TIP,3,'X')@Vector((x[0],-x[2],x[1])); cx=N.new('ShaderNodeCombineXYZ')
        for i in range(3): cx.inputs[i].default_value=nn[i]
        L.new(cx.outputs[0],I['Normal']); L.new(cx.outputs[0],I['Coat Normal']); mats[key]=m; return m
    elif c in('dfe8ea','cfe0e4'):
        # clear window: see straight through it, with a true reflection on top
        tr=N.new('ShaderNodeBsdfTransparent'); gl=N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value=.02; fr=N.new('ShaderNodeFresnel'); fr.inputs[0].default_value=1.49; mx=N.new('ShaderNodeMixShader')
        tr.inputs[0].default_value=(.96,.97,.97,1); L.new(fr.outputs[0],mx.inputs[0]); L.new(tr.outputs[0],mx.inputs[1]); L.new(gl.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],out_.inputs['Surface']); mats[key]=m; return m
    elif k=='glass' or (c=='1a100c' and (name in('aetos','proteus'))): I['Roughness'].default_value=.12; I['Coat Weight'].default_value=1; I['Coat Roughness'].default_value=.015
    elif k in('metal','brass'):
        I['Metallic'].default_value=1; I['Roughness'].default_value=.34; bump(60,.06,.001)
        tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(900,14,14); n=N.new('ShaderNodeTexNoise'); L.new(tc.outputs['Object'],mp.inputs[0]); L.new(mp.outputs[0],n.inputs['Vector']); q=N.new('ShaderNodeMapRange'); q.inputs['To Min'].default_value=.24; q.inputs['To Max'].default_value=.46; L.new(n.outputs[0],q.inputs[0]); L.new(q.outputs[0],I['Roughness'])
    elif k=='rubber': I['Roughness'].default_value=.78; I['Specular IOR Level'].default_value=.35; I['Base Color'].default_value=lin(c) if tint else tuple(x*.45+.006 for x in lin(c)[:3])+(1,); bump(500,.6,.0012,1) 
    else:
        I['Specular IOR Level'].default_value=.42
        bump(330,.8,.0016,1); bump(900,.5,.0009,1)
        tc=N.new('ShaderNodeTexCoord')
        def patch(scale,lo_,hi_,det=8):
            n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=det; n.inputs['Roughness'].default_value=.65; q=N.new('ShaderNodeMapRange'); q.inputs[1].default_value=.35; q.inputs[2].default_value=.65; q.inputs['To Min'].default_value=lo_; q.inputs['To Max'].default_value=hi_; L.new(tc.outputs['Object'],n.inputs['Vector']); L.new(n.outputs[0],q.inputs[0]); return q.outputs[0]
        L.new(patch(4,.5,.62),I['Roughness'])
        hs=N.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=1.0; hs.inputs['Color'].default_value=lin({'ebe1d6':'e6d6c2','d9cdbf':'d6c6b0'}.get(c,c)); L.new(patch(2.5,.98,1.02),hs.inputs['Value']); L.new(hs.outputs[0],I['Base Color'])
    L.new(last,I['Normal']); mats[key]=m; return m
R=Matrix.Rotation(TIP,4,'X'); lo=Vector((9e9,)*3); hi=-lo; obs=[]
for p in d['parts']:
    v=np.frombuffer(base64.b64decode(p['p']),np.int16).reshape(-1,3)/1e4; f=np.frombuffer(base64.b64decode(p['i']),np.uint16).reshape(-1,3)
    v=np.stack([v[:,0],-v[:,2],v[:,1]],1)
    u,inv=np.unique(np.round(v,5),axis=0,return_inverse=True); f=inv.reshape(-1)[f]; f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])]
    me=bpy.data.meshes.new(str(p['n'])); me.from_pydata(u.tolist(),[],f.tolist()); me.update(); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(32))
    o=bpy.data.objects.new(str(p['n']),me); me.materials.append(mat(p['c'],p['k'],(name,p['n']) in SCREEN)); sc.collection.objects.link(o); o.matrix_world=R; obs.append(o)
    for q in u: w=R@Vector(q); lo=Vector(map(min,lo,w)); hi=Vector(map(max,hi,w))
off=Matrix.Translation((-(lo.x+hi.x)/2,-(lo.y+hi.y)/2,-lo.z))
LO0,HI0=lo.copy(),hi.copy(); LIFTZ=.55 if name in('aetos','proteus') and TIP else 0
for o in obs: o.matrix_world=off@o.matrix_world
RAIL=dict(aetos=(-36.9,),proteus=(-45.5,)).get(name)
if RAIL and TIP and 'norail' not in a:
    ym=17.4/100; cz=RAIL[0]/100; rad=float(RADIUS[name])/100
    bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=rad,depth=14,rotation=(0,math.pi/2,0)); o=bpy.context.object; o.location=(-(LO0.x+HI0.x)/2,-cz-(LO0.y+HI0.y)/2,ym); bpy.ops.object.shade_smooth()
    m=mat('b8babd','metal',False).copy(); o.data.materials.append(m)
size=hi-lo; print(name,'size',[round(x*100) for x in size])
# studio
def hexmat(c,rough):
    m=bpy.data.materials.new('s'); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=lin(c); b.inputs['Roughness'].default_value=rough; return m
FL=-LIFTZ
vs=[];n=24;prof=[(-14,0),(3.2,0)]+[(3.2+2.6*math.sin(t*math.pi/2/n),2.6-2.6*math.cos(t*math.pi/2/n)) for t in range(1,n+1)]+[(5.8,16)]
for y,z in prof: vs+=[(-22,y,z+FL),(22,y,z+FL)]
me=bpy.data.meshes.new('sweep'); me.from_pydata(vs,[],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(prof)-1)]); me.shade_smooth(); s=bpy.data.objects.new('sweep',me); me.materials.append(hexmat('d9d6d0' if clear else HUE[name],.7)); sc.collection.objects.link(s)
if clear: s.is_shadow_catcher=True; sc.render.film_transparent=True
def area(loc,size,power,at,col=(1,1,1),sy=None):
    l=bpy.data.lights.new('l','AREA'); l.energy=power; l.size=size; l.color=col; l.shape='RECTANGLE'; l.size_y=sy or size; o=bpy.data.objects.new('l',l); o.location=loc; o.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
mid=Vector((0,0,size.z*.5))
area((-3.4,-2.2,4.2),2.6,190,mid,(1,.95,.88)); area((4.2,-1.2,2.4),1.1,90,mid,(.9,.95,1),3); area((.6,2.6,4),3,130,mid,(1,.98,.95),1); area((0,-1,6),4,60,mid)
for l in list(sc.collection.objects):
    if l.type=='LIGHT': l.data.energy*=(.8 if l.location.x<-1 else .4)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,.97,.93,1); w.node_tree.nodes['Background'].inputs[1].default_value=.28
import glob,os
env=next(x[4:] for x in a if x.startswith('env=')); wn=w.node_tree.nodes; wl=w.node_tree.links; im=wn.new('ShaderNodeTexEnvironment'); im.image=bpy.data.images.load(os.path.abspath('hdr/'+env+'.exr')); mp=wn.new('ShaderNodeMapping'); tc=wn.new('ShaderNodeTexCoord'); wl.new(tc.outputs['Generated'],mp.inputs[0]); mp.inputs['Rotation'].default_value[2]=math.radians(float(next((x[4:] for x in a if x.startswith('rot=')),'0'))); wl.new(mp.outputs[0],im.inputs[0]); hs=wn.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.25 if env=='studio' else .9; wl.new(im.outputs[0],hs.inputs['Color']); wl.new(hs.outputs[0],wn['Background'].inputs[0]); wn['Background'].inputs[1].default_value=.42
if 'outdoor' in a: bpy.data.objects.remove(bpy.data.objects['sweep'])
if 'night' in a:
    import random; random.seed(7)
    bpy.data.objects.remove(bpy.data.objects['sweep'])
    for l in [o for o in sc.collection.objects if o.type=='LIGHT']: bpy.data.objects.remove(l)
    rail=name in('aetos','proteus'); wz=-2.6 if rail else -.002
    bpy.ops.mesh.primitive_plane_add(size=160,location=(0,60,wz)); wp=bpy.context.object; wm=bpy.data.materials.new('water'); wm.use_nodes=True; N=wm.node_tree.nodes; L=wm.node_tree.links; B=next(n for n in N if n.type=='BSDF_PRINCIPLED'); I=B.inputs
    I['Base Color'].default_value=(.004,.007,.014,1); I['Roughness'].default_value=.06 if rail else .2; I['Specular IOR Level'].default_value=.6
    tc=N.new('ShaderNodeTexCoord'); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1.1,2.6,1) if rail else (3,3,3); L.new(tc.outputs['Object'],mp.inputs[0]); last=None
    for sc_,st,di in (((.8,.5,.35),(3.5,.35,.1)) if rail else ((14,.25,.012),(60,.2,.004))):
        n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=sc_; n.inputs['Detail'].default_value=4; L.new(mp.outputs[0],n.inputs['Vector']); bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=st; bp.inputs['Distance'].default_value=di; L.new(n.outputs[0],bp.inputs['Height'])
        if last: L.new(last,bp.inputs['Normal'])
        last=bp.outputs[0]
    L.new(last,I['Normal']); wp.data.materials.append(wm)
    for k in list(w.node_tree.links): w.node_tree.links.remove(k)
    tc=wn.new('ShaderNodeTexCoord'); se=wn.new('ShaderNodeSeparateXYZ'); ra=wn.new('ShaderNodeValToRGB'); wl.new(tc.outputs['Generated'],se.inputs[0]); wl.new(se.outputs[2],ra.inputs[0]); e=ra.color_ramp.elements; e[0].position=0; e[0].color=(.085,.13,.25,1); e[1].position=.42; e[1].color=(.006,.01,.026,1); m_=e.new(.1); m_.color=(.035,.06,.13,1); wl.new(ra.outputs[0],wn['Background'].inputs[0]); wl.new(wn['Background'].outputs[0],next(n for n in wn if n.type=='OUTPUT_WORLD').inputs[0]); wn['Background'].inputs[1].default_value=1.1
    em={}
    for col,k in(((1,.62,.28),16),((1,.85,.62),20),((.55,.75,1),18),((1,.25,.12),14)):
        m_=bpy.data.materials.new('e'); m_.use_nodes=True; q=next(n for n in m_.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs; q['Emission Color'].default_value=col+(1,); q['Emission Strength'].default_value=k; em[col]=m_
    ms=list(em.values())
    for i in range(130):
        y=random.uniform(26,60); bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=random.uniform(.04,.1)*y/40,location=(random.uniform(-.62,.62)*y,y,wz+random.choice((2.7,3,3.4,4.2,5.2))*random.uniform(.9,1.25)-(0 if rail else 2.3))); bpy.context.object.data.materials.append(random.choices(ms,(5,5,2,1))[0])
    top=Vector((0,0,size.z*.6))
    area((-4.5,3.2,3.2),1.0,420,top,(.55,.72,1),4); area((4.8,2.4,2.2),.8,300,top,(.7,.82,1),4); area((-1.5,-3.5,5),2.4,70,top,(1,.9,.78)); area((2.5,-4.5,1.2),1.2,18,top,(.6,.75,1))
VIEW=dict(hoopoe=(-24,12),aetos=(-20,27),proteus=(-18,27),bowseye=(-32,20))
yaw,pit=map(math.radians,VIEW[name]);cam=bpy.data.cameras.new('c'); cam.lens=85; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
dirn=Vector((math.sin(yaw)*math.cos(pit),-math.cos(yaw)*math.cos(pit),math.sin(pit))); ext=max(size.x+size.y*.5,(size.z+size.y*.35)*W/H*1.0); dist=ext*1.22*cam.lens/cam.sensor_width; at=Vector((0,0,size.z*.47)); co.location=at+dirn*dist; co.rotation_euler=(at-co.location).to_track_quat('-Z','Y').to_euler()
if 'close' in a:
    C=dict(hoopoe=((.12,-.32,.62),(-38,16),.62),aetos=((-.1,-.3,.72),(-42,30),.62),proteus=((.05,-.3,1.0),(38,24),.6),bowseye=((.1,-1.0,.45),(-34,12),.55))[name]
    yaw,pit=map(math.radians,C[1]); dirn=Vector((math.sin(yaw)*math.cos(pit),-math.cos(yaw)*math.cos(pit),math.sin(pit))); at=Vector(C[0]); co.location=at+dirn*dist*C[2]; co.rotation_euler=(at-co.location).to_track_quat('-Z','Y').to_euler()
if 'night' in a:
    V=dict(hoopoe=((-27,4.5),1.95,.2,-.02),aetos=((-32,8),1.75,.19,-.05),proteus=((-30,8),1.62,.17,-.05),bowseye=((-30,6.5),1.85,.17,-.03))[name]
    if 'close' in a: V=dict(proteus=((30,22),.72,.1,.0),aetos=((36,20),.8,.1,0),hoopoe=((28,12),.8,.12,0),bowseye=((24,8),.8,.1,0))[name]
    yaw,pit=map(math.radians,V[0]); dirn=Vector((math.sin(yaw)*math.cos(pit),-math.cos(yaw)*math.cos(pit),math.sin(pit))); at=Vector((0,0,size.z*.5)); dist=size.x*1.5*V[1]*cam.lens/cam.sensor_width; co.location=at+dirn*dist; co.rotation_euler=(at-co.location).to_track_quat('-Z','Y').to_euler(); cam.shift_x=-V[2]; cam.shift_y=-V[3]
cam.dof.use_dof=True; cam.dof.focus_distance=(co.location-(at if 'close' in a else Vector((0,-size.y*.4,size.z*.55)))).length; cam.dof.aperture_fstop=1.4*dist/8 if False else (.5 if 'night' in a else 2.2 if 'outdoor' not in a else .9)
sc.render.engine='CYCLES'; cy=sc.cycles; cy.device='CPU'; cy.samples=SPP; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.02; cy.use_denoising=True; cy.max_bounces=8; cy.sample_clamp_indirect=6
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.view_settings.view_transform='Khronos PBR Neutral'; sc.view_settings.exposure=-.6 if 'outdoor' in a else .1 if 'night' in a else -.15; sc.render.image_settings.file_format='PNG'
sc.render.use_persistent_data=True
for c in next((x[8:] for x in a if x.startswith('colours=')),'cream').split(','):
    for o,p in zip(obs,d['parts']):
        t_=PAL[c].get(p.get('r','')) ; o.data.materials[0]=mat(t_[1:],p['k'],False,True) if t_ else mat(p['c'],p['k'],(name,p['n']) in SCREEN)
    sc.render.filepath=os.path.abspath(out.replace('COLOUR',c)); t=time.time(); bpy.ops.render.render(write_still=True); print(name,c,'took',round(time.time()-t),'s',flush=True)
