"""Original weathered limestone for the garden banks and island outcrops.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools/limestone.py
Append -- slate15a to place a working copy in screens/loops/slate15a.
All solids are sculpted at unit scale in a Z-up Blender scene. Locations
display the pieces side by side. Their mesh data stays local to each stone.
"""
import json
import math
from pathlib import Path
import re
import struct
import sys
from tempfile import TemporaryDirectory

import bpy
import bmesh
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from scholar_rock import aperture, geometry, surface_nets

ROOT = Path(__file__).resolve().parents[1]
ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
if ARGS:
    assert re.fullmatch(r'[a-zA-Z0-9_-]+', ARGS[0])
    ROOT = ROOT / "screens" / "loops" / ARGS[0]
BLEND = ROOT / 'models' / 'limestone.blend'
GLB = ROOT / 'public' / 'models' / 'limestone.glb'
sin, cos, absn = np.sin, np.cos, np.abs


def smooth_union(a, b, r):
    t = np.maximum(r-absn(a-b), 0)
    return np.minimum(a, b) - t*t*(.25/r)


def strata(k, u, v, w, peak=False):
    seed = k*1.632+.57
    # The same inclined beds determine silhouette, fractures and pale bands.
    h = w + .13*cos(seed*.87)*u + .11*sin(seed+.3)*v
    h += .038*sin(5.2*u-3*v+seed) + .014*cos(9*v+1.8*w+5*u)
    h += .01*sin(19*v+14*u-3*w)
    if peak:
        h += .06*sin(6*u-5*w+4.4*v)
    return h


def rough(k, x, y, z):
    s = k*1.37+.81
    a = .38*sin(11*x+7.5*y+4*z+s) + .46*cos(7*y-8.5*z+s+3*x)
    a += .29*cos(16*y+13*x+4*z+s) - .34*sin(6*x-14*z+5*y)
    b = .47*cos(24*x+8*y-16*z+s+2*a) - .29*sin(26*y+16*z-4*x+2*a)
    c = .35*sin(48*x-12*y+34*z+2*b)*cos(14*x-33*y+s)
    return a+.46*b+.33*c


def slab(x,y,z,a,b,c,rx,ry,rz,angle,edge):
    # Rounded, partly sheared limestone beds with broken corners.
    u = (x-a)*cos(angle)+(y-b)*sin(angle)
    v = (y-b)*cos(angle)-(x-a)*sin(angle)
    d = np.maximum(absn(u)-rx+edge,0)**2+np.maximum(absn(v)-ry+edge,0)**2
    d += np.maximum(absn(z-c)-rz+edge,0)**2
    shape = np.sqrt(d)-edge
    return np.maximum(shape, (.9*absn(u)+absn(v)-rx*.71-ry)*.685)


def bank(k,x,y,z):
    seed=k*1.632+.57
    h=strata(k,x,y,z)
    a=x+.063*sin(5*y+1.6*h+seed)+.032*sin(12*y-4*h+seed)+.14*h*cos(seed)
    b=y+.062*cos(6*x-4*h+seed)+.023*sin(11*x+2*h)+.16*h*sin(seed)
    cut=.45*sin(seed)*a+.23*cos(1.45*seed)*b
    body=slab(a,b,h,0,.006,-.39,.77,.63,.6,.19*sin(seed),.21)
    # A recessed bed forms a real ledge below the upper block.
    lift=.135*cos(.86*seed)
    ledge=.095*sin(seed*1.7)
    over=slab(a,b,h,.06*sin(seed),.12*cos(seed),.286+lift,.81,.64+ledge,
              .358,.12*sin(seed)-.1,.168)
    ridge=slab(a,b,h,.275*cos(seed),-.133*sin(seed),.57+lift,.449+.142*cos(seed),
               .47+.058*sin(seed),.246,.26*cos(seed),.168)
    flank=slab(a,b,h,-.448*cos(seed),.459*sin(seed),.06+lift,.39,.346,
               .591+.17*sin(seed),.39*cos(seed),.127)
    body=smooth_union(body,over,.074)
    body=smooth_union(body,ridge,.062)
    body=smooth_union(body,flank,.076)
    body=np.maximum(body,.78*a+.27*b+.37*h-.842)
    body=np.maximum(body,-.46*a-.58*b+.53*h-.964)
    # Cracks are partially healed. A stone must remain a single solid,
    # including the thin lip above the deep crack.
    outer=np.sqrt((a+.061)**2+(b-.079)**2)
    level=.201+lift-.125*sin(.86*seed)
    joint=np.maximum(absn(h-level)-(.042+.086*(outer-.67)),.47+.094*sin(seed)-outer)
    lens=np.maximum(absn(h-.49-lift+.13*cut)-.029,.52+.1*sin(seed)-outer)
    split=absn(.81*a+.58*b+.39*h+.206*cos(seed))-.068
    split=np.maximum(split,.27+lift+cut*.28-h)
    body=np.maximum(body,np.maximum(-joint,np.maximum(-lens,-split)))
    # Karst dimples occur preferentially in the lower, wetted layer.
    rng=np.random.default_rng(4723+k*81)
    for i in range(9):
        az=2.4*i+seed
        r=rng.uniform(.64,.86)
        depth=rng.uniform(.155,.265)
        v=((a-cos(az)*r)/depth)**2+((b-sin(az)*r)/(.80*depth))**2
        v+=((h-rng.uniform(-.28,.61))/(.52*depth))**2
        body=np.maximum(body,(1-np.sqrt(v))*.118)
    weather=rough(k,x,y,z)
    # Sharper stratified karst ledges replace the soft rounded clay look.
    return body+.068*weather+.024*sin(h*39+7*cut+weather)


def limestone_peak(k,x,y,z):
    # Slender, twisted penjing-like towers. Apertures cross between beds,
    # some north-south, others east-west. A common heel stays below grade.
    seed=1.741*k+.23
    h=strata(k,x,y,z,True)
    a=x+.097*sin(h*5.6+seed)+.073*cos(y*7-4*h)+.112*h*cos(seed)
    b=y+.086*cos(6.3*h+seed)-.047*sin(8*x-2*h+seed)
    fold=rough(k+5,x,y,z)
    long=.039*cos(23*x+2*h+11*y+1.6*cos(5*h+seed))
    body=10.
    for u,v,w,rx,ry,rz in [
        (0.,.04,-.521,.555,.424,.382),
        (-.28,.01,-.20,.293,.375,.539),
        (.279,-.06,-.164,.317,.389,.521),
        (.066,.05,.032,.426,.421,.327),
        (-.291,.038,.248,.272,.286,.407),
        (.214,-.029,.319,.315,.31,.422),
        (-.139,-.011,.56,.356,.268,.238),
        (.252*cos(seed),.11*sin(seed),.672,.197,.214,.279),
        (.48*cos(seed),.079,.39,.186,.195,.34)
    ]:
        rx*=1+.085*sin(seed+w*6)
        dist=np.sqrt(((a-u)/rx)**2+((b-v)/ry)**2+((h-w)/rz)**2)-1
        body=smooth_union(body,dist*min(rx,ry,rz),.052)
    cuts=[
        (a+.12+.098*sin(seed)-.135*b,h-.185+.14*b,.138+.024*sin(seed)),
        (a-.09-.098*cos(seed)+.19*b,h+.215-.11*b,.196),
        (a+.184+.024*cos(seed)+.17*b,h+.483+.171*b,.112),
        (a-.186+.121*sin(seed)+.23*b,h-.432+.121*b,.098),
        (b-.075+.057*sin(seed)+.214*a,h+.081-.268*a,.126),
        (b+.21-.071*cos(seed)-.173*a,h-.289+.112*a,.125),
        (b-.074+.154*a,h+.417+.189*a,.092),
    ]
    for i,(u,v,r) in enumerate(cuts):
        notch=np.sqrt(u*u+v*v)-r-.048*fold-.022*sin(15*x-5*y+seed*i)
        body=-smooth_union(-body,notch,.021)
    # Stronger vertical dissolution flutes for authentic Taihu "slender, wrinkled, perforated" profile.
    return body+.054*fold+long*.88+.021*sin(43*h+11*x-6*y)


def contours(k,peak):
    n=91 if peak else 73
    step=(2.44 if peak else 2.86)/(n-1)
    axis=(np.arange(n,dtype=np.float32)-(n-1)*.5)*step
    f=limestone_peak if peak else bank
    field=f(k,*np.ix_(axis,axis,axis))
    # Prevent accidental boundary openings and remove isolated voxels
    # without rounding the dominant fractured planes.
    for i in range(3):
        field=np.maximum(field,np.abs(np.ix_(axis,axis,axis)[i])-axis[-3])
        field=.712*field+.144*(np.roll(field,-1,i)+np.roll(field,1,i))
    return surface_nets(field,np.repeat(axis[0],3),step)


def clean(obj,k,peak):
    mesh=obj.data
    mesh.remesh_voxel_size=.027 if peak else .044
    bpy.ops.object.voxel_remesh()
    mesh=obj.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    # Keep the largest connected component of the remeshed body.
    unseen=set(bm.verts)
    keep=[]
    while unseen:
        queue=[unseen.pop()]
        for v in queue:
            for e in v.link_edges:
                other=e.other_vert(v)
                if other in unseen:
                    unseen.remove(other)
                    queue.append(other)
        if len(queue)>len(keep):
            keep=queue
    remove=set(bm.verts).difference(keep)
    if remove:
        bmesh.ops.delete(bm,geom=list(remove),context='VERTS')
    # Keep ridges crisp while giving the decimated mesh two light passes
    # so narrow karst crevices remain strictly non-self-intersecting.
    for _ in range(2):
        bmesh.ops.smooth_vert(bm,verts=list(bm.verts),factor=.36,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    target=6800 if peak else 1400
    decimate=obj.modifiers.new("Preserve ledges",'DECIMATE')
    decimate.ratio=min(1.,target/(2*len(mesh.polygons)))
    decimate.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    assert all(e.is_manifold for e in bm.edges)
    # Fit the existing metre-scale foothold. Water level and collision
    # envelopes are independent of the silhouette of the particular slab.
    radial=max(math.hypot(v.co.x,v.co.y) for v in bm.verts)
    low=min(v.co.z for v in bm.verts)
    high=max(v.co.z for v in bm.verts)
    base=-.78 if peak else -.97
    top=.849 if peak else [.886,.982,.676,.996,.792,.937,.659,.863][k]
    for v in bm.verts:
        v.co.xy=(v.co.x*(.666 if peak else .995)/radial,v.co.y*(.666 if peak else .995)/radial)
        v.co.z=base+(v.co.z-low)/(high-low)*(top-base)
    for _ in range(16):
        bm.normal_update()
        bvh=BVHTree.FromBMesh(bm)
        pairs=[(i,j) for i,j in bvh.overlap(bvh) if j>i and
               set(bm.faces[i].verts).isdisjoint(bm.faces[j].verts)]
        if not pairs:
            break
        hot={v for pair in pairs for i in pair for v in bm.faces[i].verts}
        halo={e.other_vert(v) for v in hot for e in v.link_edges}
        bmesh.ops.smooth_vert(bm,verts=sorted(hot|halo,key=lambda v:v.index),factor=.51,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    else:
        raise ValueError("Intersecting faces "+obj.name)
    holes=(2-len(bm.verts)+len(bm.edges)-len(bm.faces))//2
    assert bm.calc_volume(signed=True)>0
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth",np.ones(len(mesh.polygons),dtype=bool))
    mesh.update()
    return holes


def pigment(obj,k,peak,material):
    mesh=obj.data
    x,y,z=np.array([tuple(v.co) for v in mesh.vertices]).T
    normals=np.array([tuple(v.normal) for v in mesh.vertices])
    ao=aperture(mesh)
    h=strata(k,x,y,z,peak)
    thin=sin(41*h+4*x+sin(13*y))
    patina=rough(k,x,y,z)
    up=normals[:,2]
    moss=np.clip(.48*up-.33*h+.31*patina+.22*thin-.29,0.,1.)
    dry=.114+.011*sin(8*h+k)+.014*patina+.009*thin+.014*up
    intensity=dry*(.31+.69*ao**1.69)*(.88+.12*np.clip((z+.45)*2,0.,1.))
    rgb=np.array([intensity*(1.013-.39*moss),intensity*(1.048-.112*moss),intensity*(1.03-.53*moss)]).T
    color=mesh.color_attributes.new(name='Minerals',type='BYTE_COLOR',domain='POINT')
    rgba=np.column_stack((np.clip(rgb,.003,.282),np.ones(len(x)))).astype(np.float32)
    color.data.foreach_set('color',rgba.ravel())
    mesh.color_attributes.active_color=color
    mesh.materials.append(material)
    return round(float(ao.mean()),4)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system='METRIC'
    material=bpy.data.materials.new('Jiangnan limestone')
    if bpy.app.version<(5,0,0):
        material.use_nodes=True
    tree=material.node_tree
    shader=tree.nodes.get('Principled BSDF')
    paint=tree.nodes.new('ShaderNodeVertexColor')
    paint.layer_name='Minerals'
    paint.location=(-530,260)
    tree.links.new(paint.outputs['Color'],shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value=.824
    report=[]
    for peak,count in [(False,8),(True,4)]:
        for k in range(count):
            bpy.ops.object.select_all(action='DESELECT')
            name=('Peak' if peak else 'Ledge')+str(k)
            obj=geometry(name,*contours(k,peak))
            obj.select_set(True)
            holes=clean(obj,k,peak)
            visibility=pigment(obj,k,peak,material)
            obj.location=((k%4-1.5)*2.64, 2.72 if peak else (k//4-1)*2.72,0)
            obj['kind']='湖石' if peak else '驳岸'
            obj['apertures']=holes
            obj['mean_sky']=visibility
            print(name,len(obj.data.polygons),'faces',holes,'holes',visibility,flush=True)
            report.append((name,holes,visibility))
    assert sum(holes for name,holes,_ in report if name.startswith('Peak'))>=7
    bpy.ops.object.select_all(action='SELECT')
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    GLB.parent.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=BLEND.parent) as tmp:
        stage=Path(tmp)
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(stage/BLEND.name),copy=True,compress=True)
        bpy.ops.export_scene.gltf(filepath=str(stage/GLB.name),export_format='GLB',
            export_vertex_color='ACTIVE',export_yup=True,export_extras=True,
            export_cameras=False,export_lights=False,export_animations=False)
        data=(stage/GLB.name).read_bytes()
        doc=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
        parts=[p for m in doc['meshes'] for p in m['primitives']]
        assert len(parts)==12 and all('COLOR_0' in p['attributes'] for p in parts)
        print('Exported',len(data),'bytes')
        (stage/BLEND.name).replace(BLEND)
        (stage/GLB.name).replace(GLB)


if __name__=='__main__':
    build()
