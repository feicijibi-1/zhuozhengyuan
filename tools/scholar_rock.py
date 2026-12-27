"""Build a freestanding Taihu stone and its carved Suzhou-style pedestal.

blender -b --factory-startup --python-exit-code 1 --python tools/scholar_rock.py

Blender coordinates are metres, Z up, front towards -Y. The glTF exporter maps
these to metres, Y up, front towards +Z. No external textures are needed.
"""
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory
import math
import json
import struct

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


ROOT = Path(__file__).resolve().parents[1]
BLEND = ROOT / "models" / "scholar_rock.blend"
GLB = ROOT / "public" / "models" / "scholar_rock.glb"
TAU = math.tau
sin, cos = np.sin, np.cos
NOISE = np.random.default_rng(1074).uniform(-1., 1., (48,48,48)).astype(np.float32)


def cloudy(x,y,z):
    """Smooth, stationary mineral variation in stone space, independent of UVs."""
    p = [np.floor(a).astype(np.int32) for a in (x,y,z)]
    f = [a-i for a,i in zip((x,y,z),p)]
    f = [a*a*(3.-2.*a) for a in f]
    result = 0.
    for i,j,k in product(range(2),repeat=3):
        weight = ((f[0] if i else 1.-f[0]) * (f[1] if j else 1.-f[1])
                  * (f[2] if k else 1.-f[2]))
        result += weight*NOISE[(p[0]+i)%48,(p[1]+j)%48,(p[2]+k)%48]
    return result


def merge(a, b, width):
    """Round a junction without changing the surface outside that junction."""
    return np.minimum(a, b) - .25 / width * np.maximum(width - np.abs(a - b), 0) ** 2


def limestone(x, y, z):
    # The axis wanders in two planes. The low branch and high overhang are
    # deliberately offset, so that the openings change as one passes by.
    u = x + .048*sin(7*z+4*y) + .019*cos(17*z-5*y+9*x)
    v = y + .058*cos(5*z+4*x) + .021*sin(13*x+6*z)
    w = z + .042*cos(7*x-4*y+3*z) + .018*sin(15*y+12*x)
    d = 10.
    for a,b,c,rx,ry,rz,k in [
        (-.09, .00, .45, .52,.335,.24,.14),
        (-.24,-.05, .72, .34,.32,.33,.14),
        ( .19, .10, .64, .24,.23,.28,.14),
        ( .09, .07, .93, .205,.20,.34,.13),
        (-.38,-.02,1.10, .21,.23,.41,.12),
        (-.17, .00,1.27, .44,.30,.28,.15),
        ( .26, .04,1.28, .225,.23,.36,.18),
        (-.56, .02,1.49, .16,.20,.34,.11),
        (-.45, .07,1.81, .30,.265,.22,.10),
        (-.62, .08,1.98, .135,.17,.245,.11),
        (-.26, .00,1.66, .28,.32,.46,.14),
        (-.09,-.07,1.98, .22,.25,.33,.105),
        ( .18,-.02,1.65, .37,.30,.29,.11),
        ( .48,-.10,1.78, .22,.21,.28,.09),
        ( .50, .05,2.04, .20,.21,.36,.11),
        ( .65, .07,2.18, .155,.16,.24,.10),
        ( .16, .03,2.29, .43,.29,.245,.13),
        ( .40,-.06,2.46, .305,.23,.25,.12),
        ( .20,-.04,2.61, .17,.165,.21,.08),
        (-.04, .04,2.42, .20,.16,.18,.08),
    ]:
        bulb = (np.sqrt(((u-a)/rx)**2+((v-b)/ry)**2+((w-c)/rz)**2)-1) * min(rx,ry,rz)
        d = merge(d, bulb, k)
    # Scoured channels, cut obliquely through the front, then in cross section.
    for a,b,rx,rz,lean,tilt,depth in [
        (-.14, .96,.118,.211,-.25, .11, .10),
        (-.39, .67,.078,.058, .36, .08,-.19),
        ( .18,1.31,.102,.119, .31, .06, .04),
        (-.435,1.55,.127,.213,-.26,-.14, .20),
        (-.17,1.85,.068,.085, .11, .08,-.20),
        ( .235,2.02,.175,.218, .37, .09, .18),
        ( .43,2.42,.093,.112,-.33, .13,-.27),
        ( .50,1.79,.064,.078, .14,-.20,-.03),
        (-.33,1.19,.052,.077,-.17, .23,-.06),
        ( .06,2.38,.049,.058, .28,-.01, .02),
        (-.23, .48,.082,.051, .14,-.11,-.12),
    ]:
        dz = w-b+v*tilt
        dx = u-a-dz*lean+v*depth
        tunnel = (np.sqrt((dx/rx)**2 + (dz/rz)**2)-1)*min(rx,rz)
        d = -merge(-d, tunnel, .078)
    for a,b,r,slope in [(.00,.52,.062,.10),(-.02,1.35,.084,-.17),(.02,2.32,.065,.23)]:
        tunnel = np.sqrt((v-a)**2 + (w-b+u*slope)**2)-r
        d = -merge(-d, tunnel, .06)
    # Shallow pockets, reverse undercuts, and narrow folded vertical ribs.
    for a,b,c,r in [
        (-.10,-.36,.58,.168),(-.41,-.28,.93,.147),(.10,-.19,1.04,.115),
        (-.16,-.29,1.35,.149),(.35,-.17,1.46,.149),(-.04,-.31,1.73,.198),
        (-.47,-.19,1.85,.12),(.13,-.27,2.34,.15),(.48,-.24,2.57,.11),
        (.47,.25,2.09,.105),(-.10,.24,1.56,.155),(.27,.29,.81,.108),
    ]:
        bowl = np.sqrt((u-a)**2+(v-b)**2+.71*(w-c)**2)-r
        d = -merge(-d, bowl, .045)
    # Restrict the smaller cuts to the exposed skin. Water carves deeper,
    # longer flutes in the vertical direction than across a bedding plane.
    active = np.abs(d)<.128
    a,b,c = u[active],v[active],w[active]
    bed = cloudy(6*a,7*b,5*c)
    stream = cloudy(14*a+bed,14*b-.32*bed,4.9*c+2*a)
    flute = np.maximum(0.,1.-np.abs(stream+.17*bed)*3.37)**1.65
    hollows = np.maximum(0.,cloudy(17*a,18*b,13*c)-.19)
    splits = cloudy(31*a,31*b,24*c)
    folds = 27*a+8*b-6*c+sin(13*c+9*b)
    mix = np.clip((c-.41)/.16,.08,1.)
    d[active] += .020*sin(folds)*cos(18*b+6*a+8*c)-.025*bed
    d[active] += mix*(.042*flute + .049*hollows + .009*splits)
    d[active] += .008*cos(42*b+19*c+5*a)*sin(39*a-4*c+7*b)
    d[active] += .007*np.abs(sin(52*a+22*b+9*c+sin(14*c)))-.012
    return np.maximum(d, .355-z)


def contours():
    """Surface nets. One vertex per boundary cell, one quad per crossed edge."""
    step = .014
    origin = np.array([-1.02,-.75,.24])
    gx,gy,gz = [np.arange(n,dtype=np.float32)*step+float(p) for n,p in zip((148,110,201),origin)]
    field = limestone(*np.ix_(gx,gy,gz))
    # A sub-centimetre low pass avoids pinholes where two sharp cuts graze.
    for axis in range(3):
        field = .54*field+.23*(np.roll(field,-1,axis)+np.roll(field,1,axis))
    return surface_nets(field,origin,step)


def surface_nets(field,origin,step):
    """Extract a closed level set from a regular 3D lattice."""
    low, high = field[:-1,:-1,:-1].copy(), field[:-1,:-1,:-1].copy()
    for offset in product(range(2), repeat=3):
        sample = field[tuple(slice(i,i+n) for i,n in zip(offset,low.shape))]
        np.minimum(low,sample,out=low)
        np.maximum(high,sample,out=high)
    cells = np.argwhere((low < 0) & (high >= 0))
    index = np.full(low.shape,-1,dtype=np.int32)
    index[tuple(cells.T)] = np.arange(len(cells))
    points, counts = np.zeros_like(cells,dtype=float), np.zeros(len(cells))
    faces = []
    for axis in range(3):
        n,u,v = np.roll(np.eye(3,dtype=int),-axis,axis=0)
        for i,j in product(range(2), repeat=2):
            start = cells + u*i + v*j
            f = field[tuple(start.T)]
            g = field[tuple((start+n).T)]
            mask = (f < 0) != (g < 0)
            t = f[mask]/(f[mask]-g[mask])
            points[mask] += start[mask] + n*t[:,None]
            counts[mask] += 1
            if i == j == 0:
                base = cells[mask]
                sides = np.array([index[tuple((base-delta).T)] for delta in (u+v,v,0,u)]).T
                swap = f[mask] > 0
                sides[swap] = sides[swap,::-1]
                faces.extend(sides.tolist())
    vertices = origin + step * (points / counts[:,None])
    return vertices.tolist(), faces


def geometry(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    return obj


def sculpt():
    obj = geometry("湖石 · 岫云", *contours())
    obj.select_set(True)
    # A second isosurface pass resolves ambiguous saddles where opposite
    # tunnels meet. A short relaxation rounds the narrowest passage edges.
    obj.data.remesh_voxel_size = .015
    bpy.ops.object.voxel_remesh()
    # Discard detached grains created where two narrow channels just graze.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    root = min(bm.verts,key=lambda v:v.co.z)
    queue = [root]
    keep = {root}
    for p in queue:
        for e in p.link_edges:
            q = e.other_vert(p)
            if q not in keep:
                keep.add(q)
                queue.append(q)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep],context='VERTS')
    for _ in range(4):
        bmesh.ops.smooth_vert(bm,verts=list(bm.verts),factor=.49,use_axis_x=True,
                              use_axis_y=True,use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    decimate = obj.modifiers.new("保留峰脊", 'DECIMATE')
    decimate.ratio = min(1., 24100 / (2*len(obj.data.polygons)))
    decimate.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    # Collapsing edges in narrow cavities can fold a lip through itself.
    # Relax only the vertices of intersecting faces and their direct neighbours.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    assert all(e.is_manifold for e in bm.edges)
    # Seat the foot in the top slab. No disconnected flecks should rise
    # above that plane just because the stone is wider below the surface.
    top = .415
    crown = [max(bm.verts,key=lambda v:v.co.z)]
    exposed = {v for v in bm.verts if v.co.z>top}
    exposed.remove(crown[0])
    for v in crown:
        for edge in v.link_edges:
            w = edge.other_vert(v)
            if w in exposed:
                exposed.remove(w)
                crown.append(w)
    for v in exposed:
        v.co.z = top-.001
    for _ in range(9):
        tree = BVHTree.FromBMesh(bm)
        overlaps = [(i,j) for i,j in tree.overlap(tree)
                    if j>i and set(bm.faces[i].verts).isdisjoint(bm.faces[j].verts)]
        if not overlaps:
            break
        hot = {v for pair in overlaps for j in pair for v in bm.faces[j].verts}
        halo = {e.other_vert(v) for v in hot for e in v.link_edges}
        bmesh.ops.smooth_vert(bm,verts=sorted(hot|halo,key=lambda v:v.index),factor=.46,
                              use_axis_x=True,use_axis_y=True,use_axis_z=True)
    else:
        raise ValueError("Self-intersecting stone after decimation")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", np.ones(len(obj.data.polygons),dtype=bool))
    obj.data.update()
    return obj


def plinth():
    """A stepped, chamfered stone plinth with a continuous raised key fret."""
    verts, faces, tones = [], [], []
    def vertex(x,y,z,tone):
        verts.append((x,y,z))
        tones.append(tone)
        return len(verts)-1

    sections = [
        (.000,.802,.54), (.019,.812,.79), (.024,.837,1.02), (.035,.850,1.10),
        (.084,.850,.92), (.097,.837,1.12), (.101,.802,.95), (.113,.793,.83),
        (.126,.786,.98), (.131,.767,1.05), (.138,.743,.62), (.151,.738,.73),
        (.251,.738,.73), (.260,.744,.56), (.265,.770,1.02), (.279,.773,.85),
        (.288,.758,.57), (.307,.792,.94), (.317,.821,1.02), (.329,.832,1.07),
        (.376,.832,.94), (.387,.824,1.09), (.392,.806,1.03), (.392,.727,.89),
        (.406,.716,1.00), (.415,.706,1.09), (.415,.622,.94)
    ]
    last = None
    for z,r,tone in sections:
        ring = []
        radius = .067
        for k in range(4):
            a = r-radius if k in (0,3) else radius-r
            b = r-radius-.25 if k in (0,1) else .25+radius-r
            for j in range(6):
                theta = (k+j/5)*TAU/4
                ring.append(vertex(a+radius*math.cos(theta), b+radius*math.sin(theta), z, tone))
        if last is None:
            faces.append(ring[::-1])
        else:
            for j in range(len(ring)):
                faces.append((last[j-1],last[j],ring[j],ring[j-1]))
        last = ring
    faces.append(last)

    motif = [(0,-1),(.82,-1),(.82,.98),(.19,.98),(.19,-.26),(.52,-.26),(.52,.28)]
    for side in range(4):
        long = side % 2 == 0
        span,offset,count = (1.29,.488,11) if long else (.80,.738,7)
        for j in range(count):
            points = [((j+a)*span/count-span/2,.201+.035*b) for a,b in motif]
            previous = None
            for k,(u,z) in enumerate(points):
                def normal(i):
                    a,b = points[i]
                    c,d = points[i+1]
                    length = math.hypot(c-a,d-b)
                    return (b-d)/length,(c-a)/length
                du,dz = normal(max(0,k-1))
                if 0 < k < len(points)-1:
                    su,sz = normal(k)
                    du,dz = du+su,dz+sz
                loop = []
                for width,depth,tint in [(-.008,-.002,.52),(-.005,.012,.94),(.005,.012,1.16),(.008,-.002,.66)]:
                    x,y = u+du*width,-offset-depth
                    for _ in range(side):
                        x,y = -y,x
                    loop.append(vertex(x,y,z+dz*width,tint))
                if previous:
                    for i in range(4):
                        faces.append((previous[i-1],previous[i],loop[i],loop[i-1]))
                else:
                    faces.append(loop[::-1])
                previous = loop
            faces.append(previous)
    obj = geometry("青石须弥座 · 回纹",verts,faces)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    return obj,np.asarray(tones)


def grain():
    """A tile of fine mottling and pores, shared by stone and pedestal."""
    size = 256
    rng = np.random.default_rng(172)
    rough = np.zeros((size,size))
    for n in (8,16,32,64,128,256):
        tile = rng.normal(size=(n,n))
        pos = np.arange(size)*n/size
        i = pos.astype(int)
        s = pos-i
        line = tile[:,i]*(1-s)+tile[:,(i+1)%n]*s
        rough += (line[i]*(1-s[:,None])+line[(i+1)%n]*s[:,None])/6
    fleck = rng.normal(size=(size,size))
    values = np.clip(.87+.135*rough+.052*fleck-.23*(fleck < -2.04),0,1)
    pixels = np.ones((size,size,4),dtype=np.float32)
    pixels[:,:,:3] = values[:,:,None]
    image = bpy.data.images.new("石灰岩 · 细孔",width=size,height=size,alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    return image


def aperture(mesh):
    """Cosine-weighted view of open sky around each point of the actual mesh."""
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                               [p.vertices[:] for p in mesh.polygons])
    directions = []
    for i in range(54):
        z = 1-(i+.5)/27
        d = math.sqrt(1-z*z)
        theta = i*2.39996323
        directions.append(Vector((math.cos(theta)*d,math.sin(theta)*d,z)))
    values = []
    for point in mesh.vertices:
        normal = point.normal
        origin = point.co + normal*.0019
        sky, weight = 0.,0.
        for direction in directions:
            cosine = direction.dot(normal)
            if cosine < .033:
                continue
            gap = tree.ray_cast(origin,direction,1.23)[3]
            weight += cosine
            sky += cosine if gap is None else cosine*(1.-math.exp(-gap*3.3))
        values.append(sky/max(weight,.001))
    return np.array(values)


def finish(obj, image, tones=None):
    mesh = obj.data
    xyz = np.array([tuple(p.co) for p in mesh.vertices])
    x,y,z = xyz.T
    if tones is None:
        normals = np.array([tuple(p.normal) for p in mesh.vertices])
        ao = aperture(mesh)
        layer = cloudy(x*5,y*5,z*9)
        grain = cloudy(x*13+layer,y*16,z*13)
        pale = (.32+.64*ao**1.5+.19*layer+.09*grain)*(.92+.08*normals[:,2])
        contact = np.clip((z-.41)*7.,0.,1.)
        pale *= .72+.28*contact
        lichen = .44*cloudy(4*x,3*y,5*z)+.30*grain+.18*layer
        moss = np.clip((lichen+.39*normals[:,2]+.21*(1.-contact)-.30)*2.37,0,1)
        rgb = (np.array([.206,.215,.217]) - moss[:,None]*[.105,.072,.166]) * pale[:,None]
        rgb = np.clip(rgb,.018,.31)
    else:
        rgb = np.array([.211,.221,.219])*tones[:,None]
    attr = mesh.color_attributes.new(name="Stone",type='BYTE_COLOR',domain='POINT')
    colors = np.column_stack((rgb,np.ones(len(x)))).astype(np.float32)
    attr.data.foreach_set("color",colors.ravel())
    mesh.color_attributes.active_color = attr
    uv = mesh.uv_layers.new(name="Mineral")
    for poly in mesh.polygons:
        axis = max(range(3),key=lambda i:abs(poly.normal[i]))
        for i in poly.loop_indices:
            p = mesh.vertices[mesh.loops[i].vertex_index].co
            uv.data[i].uv = (p[(axis+1)%3]*1.85,p[(axis+2)%3]*1.85)
    material = bpy.data.materials.new(obj.name)
    if bpy.app.version < (5,0,0):
        material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .87 if tones is None else .8
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-770,350)
    tint = tree.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = attr.name
    tint.location = (-760,0)
    mult = tree.nodes.new('ShaderNodeMixRGB')
    mult.location = (-370,240)
    mult.blend_type = 'MULTIPLY'
    mult.inputs[0].default_value = 1
    tree.links.new(tex.outputs[0],mult.inputs[1])
    tree.links.new(tint.outputs[0],mult.inputs[2])
    tree.links.new(mult.outputs[0],shader.inputs['Base Color'])
    mesh.materials.append(material)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    stone = sculpt()
    pedestal, tones = plinth()
    image = grain()
    finish(stone,image)
    finish(pedestal,image,tones)
    for obj in (stone,pedestal):
        obj.select_set(True)
        vertices = np.array([tuple(p.co) for p in obj.data.vertices])
        print(obj.name, len(vertices), vertices.min(axis=0), vertices.max(axis=0))
    bpy.context.view_layer.objects.active = stone
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    GLB.parent.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=BLEND.parent) as tmp:
        out = Path(tmp) / BLEND.name
        # Only the isolated factory session is touched. Suppress the automatic
        # thumbnail cache write, then restore the flag without saving preferences.
        paths = bpy.context.preferences.filepaths
        preview = paths.file_preview_type
        try:
            paths.file_preview_type = 'NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(out),copy=True,compress=True)
        finally:
            paths.file_preview_type = preview
        out.replace(BLEND)
    # Complete and inspect the new binary outside the served model directory.
    with TemporaryDirectory(dir=BLEND.parent) as tmp:
        out = Path(tmp) / GLB.name
        bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
                                  export_vertex_color='ACTIVE',export_image_format='JPEG',
                                  export_jpeg_quality=87,export_animations=False,
                                  export_cameras=False,export_lights=False)
        data = out.read_bytes()
        doc = json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
        parts = [p for m in doc['meshes'] for p in m['primitives']]
        tris = sum(doc['accessors'][p['indices']]['count']//3 for p in parts)
        print("Export:",tris,"triangles,",len(data),"bytes")
        assert all("COLOR_0" in p["attributes"] for p in parts)
        assert len(data) < 1_500_000 and tris < 28000
        out.replace(GLB)


if __name__ == '__main__':
    build()
