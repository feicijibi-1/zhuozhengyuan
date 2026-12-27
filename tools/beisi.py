"""Distant Beisi (Bao'en) Pagoda for the garden. Blender Z up, metres.

blender -b --factory-startup --python-exit-code 1 --python tools/beisi.py

The gazetteer documents a 76 m octagonal tower, three bays per face, a
30 m lower enclosure and a single continuous slope over the first storey.
https://dfzb.suzhou.gov.cn/dfzb/szdq/201811/aa0d8f93533a4ff993a6f6f6db284f88.shtml
The conservation report describes an iron finial about one fifth as tall.
https://news.2500sz.com/doc/2025/08/13/1165157.shtml
Intermediate proportions and paint are visual estimates for a distant view.
"""
from math import cos, sin, pi, tan
from pathlib import Path
import sys
import bpy
from mathutils import Vector

root=Path(__file__).resolve().parents[1]
source=root/'models'/'beisi.blend'
web=root/'public'/'models'/'beisi.glb'
if '--out' in sys.argv:
    stage=Path(sys.argv[sys.argv.index('--out')+1]).resolve()
    stage.mkdir(exist_ok=True,parents=True)
    source,web=stage/source.name,stage/web.name

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='北寺塔 · 借景'
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.
octant=pi/4
k=tan(pi/8)
axis=[(cos(i*octant),sin(i*octant)) for i in range(8)]
vertices=[]
colors=[]
faces=[]
groups=[]
lookup={}
smooth=[]
tones={}


def rgb(hexadecimal):
    col=bytes.fromhex(hexadecimal)
    return tuple(v/255 for v in col)


def fade(colour,amount):
    return tuple(min(1,v*amount) for v in colour)


def channel(v):
    return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4


def point(p,col):
    loc=tuple(round(q,5) for q in p)
    key=loc,col
    if key not in lookup:
        index=len(vertices)
        lookup[key]=index
        vertices.append(loc)
        if col not in tones:
            tones[col]=tuple(channel(v) for v in col)+(1.,)
        colors.append(tones[col])
    return lookup[key]


def piece(label):
    groups.append((label,len(vertices)))


def quad(p,q,r,s,low,high=None,soft=False):
    if high is None:
        high=low
    faces.append((point(p,low),point(q,low),point(r,high),point(s,high)))
    smooth.append(soft)


def at(side,r,u,z):
    # Radial distance to the face, distance along that face and elevation.
    a,b=axis[side]
    return r*a-u*b,r*b+u*a,z


def band(r,z,r1,z1,colour,upper=None):
    for j in range(8):
        quad(at(j,r,-r*k,z),at(j,r,r*k,z),
             at(j,r1,r1*k,z1),at(j,r1,-r1*k,z1),colour,upper)


def panel(side,r,u,v,z0,z1,colour,upper=None):
    quad(at(side,r,u,z0),at(side,r,v,z0),
         at(side,r,v,z1),at(side,r,u,z1),colour,upper)


def post(side,r,u,w,d,z0,z1,colour,shade=.77,cap=1.):
    ring=[(r+d/2,u-w/2),(r+d/2,u+w/2),(r-d/2,u+w/2),(r-d/2,u-w/2)]
    for i,(x,y) in enumerate(ring):
        a,b=ring[(i+1)%4]
        c=fade(colour,(1.,.86,.6,.88)[i])
        quad(at(side,x,y,z0),at(side,a,b,z0),at(side,a,b,z1),
             at(side,x,y,z1),fade(c,shade),fade(c,cap))


def corbel(side,r,u,z):
    # Flared bracket under a beam. Its taper remains visible in silhouette
    # when the individual arms are below a pixel at garden distance.
    def section(x,a,h):
        return [at(side,r-.105,u-a,h),at(side,r+x,u-a,h),
                at(side,r+x,u+a,h),at(side,r-.105,u+a,h)]
    base=section(.207,.175,z-.44)
    head=section(.465,.431,z+.11)
    for i in range(3):
        quad(base[i],base[i+1],head[i+1],head[i],wood,girt)
    quad(*reversed(base),soot)


# Palette is stored as linear vertex colours in the GLB. The shaded gallery
# and the underside of each cornice stay legible without cast shadows.
tile=rgb('393f44')
edge=rgb('666b6d')
soot=rgb('232427')
wood=rgb('48291f')
lacquer=rgb('7c3828')
girt=rgb('5a3026')
cream=rgb('d4c2a3')
recess=rgb('261f1d')
stone=rgb('807e78')
iron=rgb('2a2d2b')
patina=rgb('4a4b44')

# Each terrace is a little narrower and lower than the previous one.
# Values are elevations of the galleries and radii to their masonry faces.
floors=[.56,9.34,15.77,21.9,27.77,33.37,38.72,43.86,48.81]
core=[14.98,8.05,7.74,7.4,7.07,6.72,6.41,6.12,5.83]
aprons=[16.03,11.47,11.06,10.66,10.25,9.87,9.46,9.07,8.76]
curves=[1.75,1.59,1.54,1.51,1.47,1.42,1.38,1.35,1.64]
# Extra samples near the corners resolve the fast rise of the flying eave.
lateral=(-1.,-.949,-.847,-.705,-.426,0.,.426,.705,.847,.949,1.)


def masonry(n,low,deck,wall):
    width=wall*k
    h=low-deck
    plaster=rgb('cebdab') if n else rgb('c39a62')
    top=low+(.64 if n else .013)
    door=width*(.25 if n else .213)
    head=deck+h*.727
    lintel=head+.185
    plinth=deck+(.134 if n else .34)
    jamb=door+.101
    stile=width*.357
    # The narrow piers are inlaid directly in the facade. Millimetre-scale
    # decals would flicker under a near plane intended for a walking camera.
    bays=[(jamb,stile-.103,plaster),(stile-.103,stile+.103,girt),
          (stile+.103,width-.176,plaster),(width-.176,width,wood)]
    for side in range(8):
        for sign in (-1,1):
            for a,b,tone in bays:
                u,v=sorted((sign*a,sign*b))
                assert v>u
                if tone==plaster:
                    panel(side,wall,u,v,plinth,head,fade(tone,.782),fade(tone,.683))
                    panel(side,wall,u,v,head,top,fade(tone,.683),fade(tone,.244))
                else:
                    panel(side,wall,u,v,plinth,top,fade(tone,.782),fade(tone,.306))
            a,b=sorted((sign*door,sign*width))
            panel(side,wall,a,b,deck,plinth,fade(stone,.49),fade(stone,.73))
            a,b=sorted((sign*door,sign*jamb))
            panel(side,wall,a,b,plinth,head,wood,fade(wood,.71))
            # Inward-facing reveals close both sides of the central opening.
            x=sign*door
            a,b=(wall,wall-.315) if sign<0 else (wall-.315,wall)
            quad(at(side,a,x,deck),at(side,b,x,deck),at(side,b,x,head),
                 at(side,a,x,head),fade(wood,.77))
        panel(side,wall,-jamb,jamb,head,lintel,wood)
        panel(side,wall,-jamb,jamb,lintel,top,fade(plaster,.625),fade(plaster,.244))
        panel(side,wall-.315,-door,door,deck,head,recess,fade(recess,.62))
        for z in (deck,head):
            r,t=(wall-.315,wall) if z==deck else (wall,wall-.315)
            quad(at(side,r,-door,z),at(side,t,-door,z),at(side,t,door,z),at(side,r,door,z),wood)
    if n:
        band(wall-.021,top,wall-.021,top+.32,soot)


def gallery(n,deck,low,wall):
    railing=wall+(1.63 if n else .135)
    if n:
        # Stepped octagonal timber and stone platform on top of the eave.
        band(wall-.31,deck-.96,railing-.22,deck-.51,soot,wood)
        band(railing-.22,deck-.51,railing+.107,deck-.29,girt,wood)
        band(railing+.107,deck-.29,railing+.107,deck-.12,stone)
        band(railing+.107,deck-.12,railing+.139,deck,wood,lacquer)
        band(railing+.139,deck,wall-.05,deck,fade(stone,.48))
        for t,hue in ((.15,wood),(.53,girt),(.93,lacquer)):
            radius=railing+.028
            band(radius,deck+t-.058,radius,deck+t+.064,hue,fade(hue,1.13))
            band(radius,deck+t+.064,radius-.151,deck+t+.064,fade(hue,1.22))
        for side in range(8):
            for j in (1,2,4,5,7,8):
                u=railing*k*(2*j/9-1)
                post(side,railing-.042,u,.11,.112,deck,deck+.965,lacquer,.74,1.07)
    # The corner posts are shared. Two others align with the central bay.
    radius=railing-.148 if n else wall+.082
    for side in range(8):
        for column in (-1.,-1/3,1/3):
            u=radius*k*column
            width=.237 if n else .34
            corner=n and column==-1.
            ceiling=low+(.553 if corner else 0)
            socket=.309 if corner else .132 if n else .128 if column==-1. else .004
            post(side,radius,u,width,width,deck,ceiling+socket,lacquer,.95,.66)
            if n:
                corbel(side,radius,u,ceiling)
    if n:
        band(radius+.205,low-.122,radius+.205,low+.203,wood,girt)
        band(radius+.216,low+.172,radius+.216,low+.254,fade(cream,.68))


def eave(n,inner,outer,low,high,lift):
    # One continuous skirt, including the wide first storey. The flying
    # corners rise in the last part of each hip, with a level central span.
    top=n==8
    spans=(0,.17,.39,.62,.82,1.) if top else (0,.29,.67,1.) if not n else (0,.484,1.)
    samples=lateral if top or not n else (-1.,-.923,-.794,-.554,0.,.554,.794,.923,1.)
    def skin(i,v,t,raise_by=0,advance=0):
        corner=abs(t)**4
        radius=inner+(outer-inner)*v+(.728 if top else .609)*corner*v**3+advance
        level=low+(high-low)*(1-v)**(1.53 if top else 1.63)
        z=level+lift*corner*(.116*v+.884*v**2.2)
        return at(i,radius,radius*k*t,z+raise_by)
    for i in range(8):
        def ceramic(v,t):
            variation=.99+.032*cos(i*3.1+t*4.+n)
            light=fade(tile,variation*(.841+.19*v))
            return point(skin(i,v,t),light)
        for a,b in zip(samples,samples[1:]):
            for v,w in zip(spans,spans[1:]):
                faces.append((ceramic(v,a),ceramic(w,a),ceramic(w,b),ceramic(v,b)))
                smooth.append(True)
            # Light rolled tile lip and the shaded timber fascia.
            p=skin(i,1.,a)
            q=skin(i,1.,b)
            for dz,dr,c in ((-.124,.006,edge),(-.386,-.108,fade(wood,.75))):
                u,v=skin(i,1.,a,dz,dr),skin(i,1.,b,dz,dr)
                quad(u,v,q,p,c)
                p,q=u,v
            # The soffit closes at the lintel. Its near-black inner part
            # is baked into the vertex gradient.
            under=low+(.5 if n else 0)
            u=at(i,core[n]-.035,(core[n]-.035)*k*a,under)
            v=at(i,core[n]-.035,(core[n]-.035)*k*b,under)
            quad(p,u,v,q,fade(wood,.69))
    # Raised ceramic hip caps, each with a short curved return past the drip.
    for i in range(8):
        angle=(i+.5)*octant
        x,y=cos(angle),sin(angle)
        # A slight taper keeps the ridge bed embedded at the fast-rising
        # corners, where the adjacent roof panels are lower than the crest.
        rows=[(skin(i,s,1.),.176-.055*s,.176,-.052-.161*s**2) for s in spans]
        for extension,h,w,bed in ((.243,.176,.115,-.098),(.442,.514,.057,-.049)):
            rows.append((skin(i,1.,1.,h,extension),w,.136,bed))
        previous=None
        for j,((a,b,c),w,h,bed) in enumerate(rows):
            cross=[(a-y*t,b+x*t,c+z) for t,z in
                   ((-w,bed),(-w*.55,h),(w*.55,h),(w,bed))]
            if previous:
                for q,tone in enumerate((tile,edge,tile)):
                    quad(previous[q],cross[q],cross[q+1],previous[q+1],tone)
                if j>=len(spans)-1:
                    quad(previous[0],previous[3],cross[3],cross[0],tile)
            previous=cross
        quad(*reversed(previous),tile)


def lathe(profile,segments=12):
    ring=None
    for z,r,col in profile:
        row=[(r*cos(2*pi*i/segments),r*sin(2*pi*i/segments),z) for i in range(segments)]
        if ring:
            for i in range(segments):
                j=(i+1)%segments
                quad(ring[i],ring[j],row[j],row[i],col)
        ring=row


def finial():
    piece('塔刹 · 刹柱与相轮')
    # The central post continues through the wheels, with sky visible in
    # the intervals. Each lip has a shaded underside and a shallow top.
    lathe([(59.72,1.61,iron),(59.93,1.74,iron),(60.04,1.76,patina),
           (60.19,1.326,iron),(60.57,.891,patina),(60.84,.812,iron),
           (61.16,1.52,iron),(61.31,1.563,patina),(61.57,1.383,iron),
           (61.94,.91,patina),(62.25,.56,iron),(62.32,.411,iron),(72.53,.265,iron)])
    for i in range(7):
        z=62.5+i*1.072
        r=1.46-.087*i
        lathe([(z-.123,.311,iron),(z,r,iron),(z+.164,r,patina),
               (z+.205,r-.116,iron),(z+.347,.325,patina)])
    lathe([(69.92,.24,iron),(70.12,.62,iron),(70.4,.685,patina),
           (70.6,.824,iron),(70.82,1.352,iron),(70.98,1.377,patina),
           (71.18,.881,iron),(71.716,.422,patina),(72.03,.37,iron),
           (72.17,.62,patina),(72.49,.69,iron),(72.86,.464,patina),
           (73.02,.206,iron),(73.41,.304,iron),(73.65,.488,patina),
           (73.91,.45,iron),(74.21,.188,patina),(74.46,.131,iron),
           (76.,.02,iron)])
    # Tension stays sag slightly between the top plate and the raised hips.
    for i in range(8):
        az=(i+.5)*octant
        direction=Vector((cos(az),sin(az),0))
        tangent=Vector((-sin(az),cos(az),0))
        previous=None
        for j in range(7):
            t=j/6
            end=(aprons[-1]+.728)/cos(pi/8)
            low=52.49+curves[-1]+.04
            p=direction*(.91+(end-.91)*t)+Vector((0,0,70.88-(70.88-low)*t-1.42*sin(pi*t)))
            ring=[tuple(p-tangent*.063),tuple(p+tangent*.063),tuple(p+direction*.072)]
            if previous:
                for m in range(3):
                    quad(previous[m-1],previous[m],ring[m],ring[m-1],iron)
            previous=ring


piece('八角石台')
band(16.18,0,16.18,.21,stone)
band(16.18,.21,15.95,.265,fade(stone,1.12))
band(15.95,.265,15.95,.47,fade(stone,.73))
band(15.95,.47,16.12,.56,stone)
band(16.12,.56,14.72,.56,fade(stone,.78))
for n,(floor,wall,out,lift) in enumerate(zip(floors,core,aprons,curves)):
    piece('第'+str(n+1)+'层 · 塔身与平座')
    end=floors[n+1] if n<8 else 60.8
    eaves=5.46 if n==0 else 52.49 if n==8 else floor+(end-floor)*.646
    masonry(n,eaves,floor,wall)
    gallery(n,floor,eaves,wall)
    piece('第'+str(n+1)+'层 · 八角挑檐')
    # The clay plane meets the octagonal beam of the floor above exactly.
    inner=.607 if n==8 else core[n+1]+1.41
    eave(n,inner,out,eaves,end-(.073 if n==8 else .51),lift)
finial()
mesh=bpy.data.meshes.new('苏州 · 报恩寺塔')
mesh.from_pydata(vertices,[],faces)
mesh.update()
for f,soft in zip(mesh.polygons,smooth):
    f.use_smooth=soft
attribute=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
for datum,col in zip(attribute.data,colors):
    datum.color=col
obj=bpy.data.objects.new('Beisi',mesh)
scene.collection.objects.link(obj)
for (label,start),(_,stop) in zip(groups,groups[1:]+[('',len(vertices))]):
    obj.vertex_groups.new(name=label).add(list(range(start,stop)),1.,'REPLACE')
mat=bpy.data.materials.new('北寺塔 · 木、砖、瓦与铁')
if bpy.app.version < (5,0,0):
    mat.use_nodes=True
nodes=mat.node_tree.nodes
shader=nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value=.88
shader.inputs['Metallic'].default_value=0
colour=nodes.new('ShaderNodeVertexColor')
colour.layer_name=attribute.name
colour.location=(-500,300)
mat.node_tree.links.new(colour.outputs[0],shader.inputs['Base Color'])
mesh.materials.append(mat)
mesh.calc_loop_triangles()
print('Beisi',len(vertices),'vertices,',len(mesh.loop_triangles),'triangles')
assert len(mesh.loop_triangles)<=30000
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            region=area.spaces.active.region_3d
            region.view_distance=99.
            region.view_location=(0,0,36)
            region.view_rotation=Vector((-85,31,-4)).to_track_quat('-Z','Y')
            area.spaces.active.shading.color_type='VERTEX'
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
bpy.ops.export_scene.gltf(filepath=str(web),export_format='GLB',export_yup=True,
                          export_animations=False,export_vertex_color='ACTIVE',export_normals=True)
