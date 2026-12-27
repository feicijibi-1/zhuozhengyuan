"""Editable common carp. X points to the nose, Z points up, units are metres."""
import bpy
from math import sin, cos, pi
from pathlib import Path
from mathutils import Vector
import sys

base=Path(__file__).resolve().parents[1]
source=base/'models'/'carp.blend'
web=base/'public'/'models'/'carp.glb'
if '--out' in sys.argv:
    stage=Path(sys.argv[sys.argv.index('--out')+1]).resolve()
    source,web=stage/source.name,stage/web.name
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='池畔 · 锦鲤'
scene.unit_settings.system='METRIC'
vertices,colors,faces,regions=[],[],[],[]
def point(coord,color,u=0.,v=0.):
    vertices.append(tuple(coord))
    colors.append((*color,1.0))
    # U 0 = body, 2..3 = iris disc, 3.25 = barbels, >=8 = fin rays.
    # Fin V goes from the embedded root to the free edge. Blender stores
    # it the other way round so the glTF exporter flips it back.
    regions.append((u,1.-v))
    return len(vertices)-1
def join(a,b,closed=False):
    for i in range(len(a) if closed else len(a)-1):
        j=(i+1)%len(a)
        faces.append((a[i],b[i],b[j],a[j]))

# Stations follow the skull, shoulder, dorsal ridge and caudal peduncle.
rings=[
 (.231,.006,.004,-.014),(.229,.015,.009,-.011),(.222,.022,.017,-.007),
 (.207,.029,.026,-.003),(.188,.034,.032,-.001),(.164,.037,.038,0),
 (.151,.039,.041,0),(.142,.040,.042,0),(.14,.039,.041,0),
 (.133,.041,.044,0),(.11,.043,.049,.001),(.088,.043,.053,.002),
 (.06,.042,.055,.002),(.039,.041,.055,.002),(.01,.038,.052,.002),
 (-.029,.034,.046,.003),(-.071,.028,.039,.005),(-.107,.022,.03,.007),
 (-.142,.013,.022,.009),(-.156,.01,.019,.009),(-.168,.008,.018,.01),
 (-.178,.004,.016,.011),(-.186,.001,.010,.012)]
last=None
for j,(x,w,h,z) in enumerate(rings):
    row=[]
    for k in range(32):
        a=k*pi/16
        col=(.84,.81,.74) if j==8 else (.94,.91,.847)
        row.append(point((x,w*cos(a)*(1-.09*sin(a)),z+h*sin(a)),col))
    if last:join(last,row,True)
    else:faces.append(tuple(row))
    last=row
faces.append(tuple(last[::-1]))

def surface(x,z):
    """Distance to the flank at a point on the tapering skull."""
    for a,b in zip(rings,rings[1:]):
        if a[0]>=x>=b[0]:
            f=(a[0]-x)/(a[0]-b[0])
            width,height,lift=[u*(1.-f)+v*f for u,v in zip(a[1:],b[1:])]
            h=(z-lift)/height
            return width*max(0.,1.-h*h)**.5*(1.-.09*h)
    raise ValueError('Outside the head')


def eye(side):
    # Drape the socket on the same longitudinal stations as the skull,
    # then raise the clear cornea above the iris. Tuck the outer lip under
    # the cheek so there is no cylindrical step at the base of either eye.
    def spot(u,v,r):
        x=.1914+.00783*u
        z=.0118+.00659*v
        dome=max(0.,1.-r*r)
        h=.00296*dome**1.31+.00028*(1.-r)-.00068*r**14
        y=surface(x,z)+h
        colour=(.014,.011,.009) if r<.5 else (
            (.61,.37,.081) if r<.82 else (.34,.242,.114))
        return point((x,y*side,z),colour,2.5+.5*u,.5+.5*v)

    origin=spot(0.,0.,0.)
    last=None
    for radius in (.23,.406,.496,.544,.642,.729,.804,.852,.913,.979,1.):
        row=[]
        for k in range(28):
            angle=-side*k*pi/14
            row.append(spot(radius*cos(angle),radius*sin(angle),radius))
        if last:
            join(last,row,True)
        else:
            for i in range(len(row)):
                faces.append((origin,row[i],row[(i+1)%len(row)]))
        last=row


def barbels(sign,short):
    # Two tapering sensory barbels on each side of the upper lip.
    last=None
    for j in range(10):
        t=j/9
        x=.2236-(.009 if short else .017)*t
        y=.0166+(.0089 if short else .0129)*t**.64+.0021*sin(pi*t)
        z=-.0127-(.0046 if short else .009)*t-.0032*sin(pi*t)
        row=[]
        for k in range(7):
            a=2*pi*k/7
            w=(.00128 if short else .00152)*(1-.90*t)
            row.append(point((x,y*sign+w*cos(a),z+w*sin(a)),
                             (.691,.457,.235),3.25,t))
        if last:
            join(last,row,True)
        last=row
    faces.append(tuple(last[::-1]))


def fin(origin,outline,width,kind=0):
    # Preserve every leading and trailing control point. Each rib branches
    # in its free half and tapers into a corrugated translucent margin.
    count=2*(len(outline)-1)
    prior=None
    for j in range(count+1):
        first=Vector(origin(j/count))
        a=Vector(outline[j//2])
        b=Vector(outline[(j+1)//2])
        end=a.lerp(b,.5)
        row=[]
        for t in (0,.084,.218,.411,.612,.785,.917,1.):
            q=first.lerp(end,t)
            q+=Vector(width)*sin(pi*t)*(1.22+.14*cos(pi*j)+.075*cos(t*9+.42*j))
            if j%2:
                q=first.lerp(q,1.-.023*t*t*t)
            v=(1-.264*t)*(.883+.117*cos(pi*j))
            row.append(point(q,(v,.786*v,.573*v),8.+kind*24+.5*j,t))
        if prior:
            join(prior,row)
        prior=row


for sign in (-1,1):
    eye(sign)
    barbels(sign,False)
    barbels(sign,True)
    fin(lambda t:(.135-.028*t,sign*.032,-.014-.01*t),
        [(.108-.067*t,sign*(.07+.014*sin(pi*t)-.02*t*t),-.021-.011*t) for t in [i/10 for i in range(11)]],
        (0,0,.004*sign))
    fin(lambda t:(.006-.028*t,sign*.018,-.032),
        [(-.024-.042*t,sign*(.045+.006*sin(pi*t)-.014*t*t),-.041) for t in [i/8 for i in range(9)]],(0,0,-.003),1)

fin(lambda t:(.087-.20*t,0,.049-.018*t*t-.01*t),
    [(.054-.181*t,0,.08-.031*t-.018*t*t+.003*cos(pi*t*2)) for t in [i/18 for i in range(19)]],(0,.003,0),2)
fin(lambda t:(-.165-.01*sin(t*pi),0,.026-.032*t),
    [(-.224-.048*abs(t*2-1)**1.7,0,.066-.109*t+.004*sin(t*pi)) for t in [i/20 for i in range(21)]],(0,.006,0),3)
mesh=bpy.data.meshes.new('鲤鱼 · 躯体与鳍条')
mesh.from_pydata(vertices,[],faces)
mesh.update()
uv=mesh.uv_layers.new(name='Scales and membranes')
for corner in mesh.loops:
    uv.data[corner.index].uv=regions[corner.vertex_index]
color=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
for item,c in zip(color.data,colors):item.color=c
for f in mesh.polygons:f.use_smooth=True
obj=bpy.data.objects.new('Koi',mesh)
scene.collection.objects.link(obj)
parts=['躯干和鳃盖','眼眶和角膜','须','胸鳍','腹鳍','背鳍','尾鳍']
groups={}
for i,(u,v) in enumerate(regions):
    if u>=8:
        part=3+int((u-8)//24)
    elif u==3.25:
        part=2
    else:
        part=1 if u else 0
    label=parts[part]
    if 1<=part<=4:
        label+=' · 左' if vertices[i][1]>0 else ' · 右'
    groups.setdefault(label,[]).append(i)
for label,indices in groups.items():
    obj.vertex_groups.new(name=label).add(indices,1.,'REPLACE')
mat=bpy.data.materials.new('月白鲤 · 底色')
if bpy.app.version < (5,0,0):
    mat.use_nodes=True
nodes=mat.node_tree.nodes
pigment=nodes.new('ShaderNodeVertexColor')
pigment.layer_name='Color'
pigment.location=(-440,310)
mat.node_tree.links.new(pigment.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
mesh.materials.append(mat)
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_distance=.85
            area.spaces.active.shading.color_type='VERTEX'
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.ops.export_scene.gltf(filepath=str(web),export_format='GLB',
    export_yup=True,export_animations=False, export_vertex_color='ACTIVE',export_normals=True)

# The web shader shades individual rays with the garden's changing sun.
# Supply an editable, static membrane for Blender material preview as well.
links=mat.node_tree.links
def preview(op,x,y,a,b):
    n=nodes.new('ShaderNodeMath')
    n.operation=op
    n.location=(x,y)
    for index,value in enumerate((a,b)):
        if isinstance(value,float):
            n.inputs[index].default_value=value
        else:
            links.new(value,n.inputs[index])
    return n.outputs[0]
field=nodes.new('ShaderNodeUVMap')
field.uv_map=uv.name
field.location=(-1500,-230)
split=nodes.new('ShaderNodeSeparateXYZ')
split.location=(-1290,-230)
links.new(field.outputs[0],split.inputs[0])
membrane=preview('GREATER_THAN',-1040,-80,split.outputs[0],7.5)
along=preview('MULTIPLY',-1040,-320,split.outputs[1],.36)
thin=preview('SUBTRACT',-830,-320,.76,along)
opacity=preview('SUBTRACT',-390,-90,1.,preview('MULTIPLY',-620,-100,thin,membrane))
links.new(opacity,nodes.get('Principled BSDF').inputs['Alpha'])
bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
print('Carp, vertices:',len(vertices),'faces:',len(faces))
