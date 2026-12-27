"""Create a library of Suzhou garden window bays and openwork spandrels.

blender -b --factory-startup --python-exit-code 1 --python tools/garden_joinery.py

Each template is drawn in metres, facing -Y. Template origins sit on the
centreline of the sill. Object positions form a display sheet in the blend;
the garden uses local geometry and fits each unit between existing columns.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import math
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BLEND = ROOT / "models/garden_joinery.blend"
GLB = ROOT / "public/models/garden_joinery.glb"
W, H = 2.70, 3.0
TAU = math.tau
FRAME, EDGE, DARK, CARVE = "603729", "8e5940", "39231e", "774431"
IVORY, STONE, BRASS = "f9f5e9", "93928a", "c39758"
CLEAR, SHELL, VIOLET, BLUE = "aacbca", "ede8d9", "413fb2", "2039b4"


def rgba(tint):
    return tuple((int(tint[i:i+2], 16)/255)**2.2 for i in (0, 2, 4)) + (1.,)


def create_materials():
    # Oak grain runs along each batten, not across the whole elevation.
    n = 512
    rng = np.random.default_rng(700)
    y, x = np.mgrid[0:n, 0:n] / n * TAU
    bands = 45*x + 3*np.sin(4*x+2*y) + 1.5*np.sin(x-4*y) + .33*np.sin(24*x+5*y)
    knot = 14*np.sin(6*x+y) + 2*np.sin(13*x)
    value = .905 + .037*np.sin(bands) + .022*np.sin(bands*2+knot) + .029*np.cos(knot)
    value -= .078*np.maximum(0,np.sin(bands*3.1))**12
    value += .027*rng.normal(size=(n,n)) + .036*rng.normal(size=(1,n))
    pixels = np.ones((n,n,4),dtype=np.float32)
    pixels[:,:,:3] = np.clip(value[:,:,None]*[1.014,.998,.975],0,1)
    grain = bpy.data.images.new("木丝与漆纹", width=n, height=n, alpha=False)
    grain.pixels.foreach_set(pixels.ravel())
    grain.pack()
    materials = []
    for transparent in [False, True]:
        mat = bpy.data.materials.new("蓝紫彩窗与明瓦" if transparent else "深褐木作")
        if bpy.app.version < (5,0,0):
            mat.use_nodes = True
        tree = mat.node_tree
        shader = tree.nodes.get("Principled BSDF")
        shader.inputs['Roughness'].default_value = .15 if transparent else .55
        attr = tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Lacquer"
        attr.location = (-745,50)
        if transparent:
            shader.inputs['Alpha'].default_value = .46
            mat.surface_render_method = 'BLENDED'
            tree.links.new(attr.outputs[0], shader.inputs["Base Color"])
        else:
            tex = tree.nodes.new("ShaderNodeTexImage")
            tex.image = grain
            tex.location = (-745,420)
            mix = tree.nodes.new("ShaderNodeMixRGB")
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            mix.location = (-380,300)
            tree.links.new(tex.outputs[0],mix.inputs[1])
            tree.links.new(attr.outputs[0],mix.inputs[2])
            tree.links.new(mix.outputs[0],shader.inputs["Base Color"])
        materials.append(mat)
    return materials


class Relief:
    """Extrusions in the local elevation plane, with optional hinged sash."""
    def __init__(self):
        self.v, self.tint, self.faces, self.uv = [], [], [], []
        self.hinge = None

    def vertex(self, x, h, depth, color):
        if self.hinge is not None:
            pivot,angle = self.hinge
            c,s = math.cos(angle),math.sin(angle)
            h,depth = pivot+(h-pivot)*c+depth*s, depth*c-(h-pivot)*s
        self.v.append((x,-depth,h))
        self.tint.append(rgba(color))
        return len(self.v)-1

    def face(self, indices, along=False):
        self.faces.append(indices)
        if self.tint[indices[0]] in (rgba(IVORY),rgba(STONE)):
            self.uv.extend([(.37,.56)]*len(indices))
            return
        a,b,c = [self.v[i] for i in indices[:3]]
        width, length = math.dist(a,b), math.dist(b,c)
        if len(indices) == 4:
            if along:
                self.uv.extend([(0,0),(0,width),(length,width),(length,0)])
            else:
                self.uv.extend([(0,0),(width,0),(width,length),(0,length)])
        else:
            self.uv.extend([(self.v[i][0],self.v[i][2]) for i in indices])

    def pane(self, points, color):
        self.face([self.vertex(x,h,0,color) for x,h in points])

    def rod(self, a, b, width, depth, color=FRAME, out=0, caps=False):
        x,h = a
        u,z = b
        length = math.dist(a,b)
        du,dv = (h-z)*width/(2*length), (u-x)*width/(2*length)
        ring = [(x-du,h-dv),(u-du,z-dv),(u+du,z+dv),(x+du,h+dv)]
        back, front = [[self.vertex(i,j,out+t*depth/2,color) for i,j in ring] for t in [-1,1]]
        self.face(front,True)
        self.face(back[::-1],True)
        for j in (range(4) if caps else [1,3]):
            self.face([back[j-1],back[j],front[j],front[j-1]],True)

    def slab(self, x, low, w, high, depth, color=FRAME, out=0):
        if high-low > w:
            self.rod((x,low),(x,high),w,depth,color,out,True)
        else:
            h = (high+low)*.5
            self.rod((x-w/2,h),(x+w/2,h),high-low,depth,color,out,True)

    def scroll(self, points, width, depth, color=CARVE, out=0):
        # Continuous mitres keep the carved profile intact at sharp returns.
        last = None
        for j,(x,h) in enumerate(points):
            a = points[max(0,j-1)]
            b = points[min(j+1,len(points)-1)]
            length = math.dist(a,b)
            r = width[j] if isinstance(width,list) else width
            u,v = (a[1]-b[1])*r/(2*length),(b[0]-a[0])*r/(2*length)
            ring = [self.vertex(x+s*u,h+s*v,out+t*depth/2,color) for s,t in [(-1,-1),(-1,1),(1,1),(1,-1)]]
            if last is not None:
                for k in range(4):
                    self.face([last[k-1],ring[k-1],ring[k],last[k]],True)
            else:
                self.face(ring)
            last = ring
        self.face(last[::-1])

    def boss(self,x,h,w,rise,depth,color,points=8):
        outline = [self.vertex(x+w*math.cos(k*TAU/points),h+rise*math.sin(k*TAU/points),depth,color)
                   for k in range(points)]
        center = self.vertex(x,h,depth+.012,color)
        for i in range(points):
            self.face([outline[i-1],outline[i],center])

    def skirt(self,x,low,w,high):
        """Recessed panels with raised double-sided bevels."""
        front = None
        for depth,inset,color in [(-.043,.034,CARVE),(-.062,.023,EDGE),(-.056,0,FRAME),
                                  (.056,0,FRAME),(.062,.023,EDGE),(.043,.034,CARVE)]:
            a,b = x-w/2+inset,x+w/2-inset
            low_y,high_y = low+inset,high-inset
            ring = [self.vertex(i,j,depth,color) for i,j in [(a,low_y),(b,low_y),(b,high_y),(a,high_y)]]
            if front:
                for j in range(4):
                    self.face([front[j-1],front[j],ring[j],ring[j-1]])
            else:
                self.face(ring[::-1])
            front = ring
        self.face(front)
        mid = (low+high)/2
        for i in range(8):
            a = i*TAU/8
            dx,dy = math.cos(a), math.sin(a)
            reach = min(w, high-low)*(.29 if i%2==0 else .20)
            outline = [(0,0),(.47,-.18),(1,0),(.47,.18)]
            petals = [self.vertex(x+reach*(u*dx-v*dy),mid+reach*(u*dy+v*dx),.043,FRAME)
                      for u,v in outline]
            peak = self.vertex(x+.58*reach*dx,mid+.58*reach*dy,.059,EDGE)
            for j in range(4):
                self.face([petals[j-1],petals[j],peak])
        self.boss(x,mid,.022,.022,.056,BRASS)

    def pull(self,x,y):
        self.boss(x,y,.034,.036,.06,BRASS,10)
        self.boss(x,y,.019,.019,.071,DARK,8)
        circle = [(x+.034*math.sin(k*TAU/14),y-.03+.04*math.cos(k*TAU/14)) for k in range(15)]
        self.scroll(circle,.008,.009,BRASS,.083)

    def emit(self, name, location, mat):
        if not self.v:
            return
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.faces)
        mesh.update()
        tint = mesh.color_attributes.new(name="Lacquer",type='BYTE_COLOR',domain='POINT')
        tint.data.foreach_set("color",np.array(self.tint,dtype=np.float32).ravel())
        mesh.color_attributes.active_color = tint
        uv = mesh.uv_layers.new(name="Grown")
        uv.data.foreach_set("uv",np.array(self.uv,dtype=np.float32).ravel())
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.location = location
        return obj


def frame(wood,x,lo,hi,w,d=.105):
    for s in [-1,1]:
        wood.slab(x+s*(w/2-.021),lo,.042,hi,d,DARK)
    for y in (lo+.024,hi-.024):
        wood.slab(x,y-.024,w-.084,y+.024,d,FRAME)
    for s in [-1,1]:
        a = x+s*(w/2-.034)
        wood.rod((a,lo+.026),(a,hi-.026),.009,d+.005,CARVE)
        h = (lo+.037) if s==-1 else (hi-.037)
        wood.rod((x-w/2+.034,h),(x+w/2-.034,h),.009,d+.005,CARVE)


def diamond(wood,glass,x,lo,hi,w,rows):
    """Four-lobed begonia lights and blue lozenges of the western hall."""
    pitch = (hi-lo)/rows
    a,b = x-w*.5,x+w*.5
    for j in range(rows):
        base = lo+j*pitch
        top = base+pitch
        middle = base+pitch*.5
        points = []
        for i in range(25):
            angle = i*TAU/24
            r = .808+.192*math.cos(4*angle)
            points.append((x+w*.5*r*math.cos(angle), middle+pitch*.5*r*math.sin(angle)))
        glass.pane(points[:-1], CLEAR if rows>1 else VIOLET)
        wood.scroll(points,.022,.046,DARK)
        for i,corner in enumerate([(b,top),(a,top),(a,base),(b,base)]):
            shade = BLUE if j%2==0 else VIOLET
            glass.pane(points[i*6:i*6+7]+[corner],shade if rows>1 else CLEAR)
        if j:
            wood.boss(x,base,.043,.043,.021,CARVE,4)
            wood.boss(x,base,.017,.017,.033,BRASS,4)


def tracery(wood,glass,x,lo,hi,w,kind):
    a,b = x-w*.5,x+w*.5
    if kind == "ducks":
        diamond(wood,glass,x,lo,hi,w,max(3,round((hi-lo)/w)))
        return
    glass.pane([(a,lo),(b,lo),(b,hi),(a,hi)],SHELL if kind == "tower" else CLEAR)
    if kind == "tower":
        for i in (1,2):
            u = a+i*w/3
            wood.rod((u,lo),(u,hi),.021,.043,CARVE)
        for y in np.linspace(lo,hi,max(4,round((hi-lo)*4)))[1:-1]:
            wood.rod((a,y),(b,y),.02,.047,FRAME)
    elif kind == "boat":
        # A stepped frame and a narrow central light on each half-window.
        for i in [-1,1]:
            u = x+i*w*.285
            wood.rod((u,lo),(u,hi),.022,.045,FRAME)
        for y in (lo+.17,hi-.17):
            wood.rod((a,y),(b,y),.022,.05,FRAME)
            for i in [-1,1]:
                wood.rod((x+i*w*.13,y),(x+i*w*.13,lo if y<lo+.2 else hi),.022,.04,CARVE)
    else:
        # Willow-strip pattern with alternating steps at the head and foot.
        for i in [-1,1]:
            u = x+i*w*.265
            wood.rod((u,lo),(u,hi),.021,.047,FRAME)
            for origin,sign in [(lo,1),(hi,-1)]:
                pt = origin+sign*.24
                wood.rod((a if i<0 else b,pt),(u,pt),.021,.045,CARVE)
                wood.rod((u,pt-sign*.116),(x+i*w*.09,pt-sign*.116),.021,.045,CARVE)
                wood.rod((x+i*w*.09,pt-sign*.116),(x+i*w*.09,origin),.021,.043,CARVE)


def brackets(wood,full):
    for side in [-1,1]:
        def scroll(points,width,depth,out,col):
            wood.scroll([(side*(W/2-x),H-h) for x,h in points],width,depth,col,out)
        if full:
            scroll([(.071,.545),(.139,.49),(.207,.39),(.302,.291),(.431,.245),
                    (.538,.255),(.553,.315),(.497,.346),(.456,.314)],
                   [.075,.09,.095,.087,.075,.07,.057,.045,.027],.091,.0,FRAME)
            scroll([(.092,.31),(.14,.241),(.185,.22),(.212,.163),(.189,.114)],
                   .047,.064,.0,CARVE)
            scroll([(.126,.438),(.18,.376),(.19,.345),(.251,.292),(.324,.24),(.415,.211)],
                   .016,.024,.045,EDGE)
            wood.boss(side*(W/2-.215),H-.376,.036,.034,.045,BRASS)
        else:
            scroll([(.055,.322),(.121,.252),(.176,.207),(.246,.112),(.394,.041),(.496,.014)],
                   [.04,.057,.065,.07,.065,.037],.071,.087,CARVE)
            scroll([(.133,.246),(.201,.163),(.225,.123),(.301,.075)],.017,.018,.121,EDGE)


def open_bay(wood):
    # Referenced to the underside of the beam rather than the ground.
    wood.slab(0,H-.035,W-.19,H,.095,DARK)
    wood.slab(0,H-.227,W-.26,H-.183,.105,FRAME)
    wood.slab(0,H-.224,W-.31,H-.211,.112,EDGE)
    rise = H-.108
    pitch = .264
    for i in range(-4,5):
        x = i*pitch
        corners = [(x-pitch*.5,rise),(x,rise-.078),(x+pitch*.5,rise),(x,rise+.078)]
        for k in range(4):
            wood.rod(corners[k-1],corners[k],.024,.052,CARVE)
        wood.rod((x,rise-.079),(x,rise+.079),.023,.043,DARK)
        wood.boss(x,rise,.024,.024,.026,EDGE,4)
    brackets(wood,True)


def bay(kind,style):
    wood,glass = Relief(),Relief()
    if style == "open":
        open_bay(wood)
        return wood,glass
    high, low, width = 2.95,.07,2.51
    wall,upper = style == "wall",style == "upper"
    if wall:
        low,high,width = .79,2.56,1.91
        wood.slab(0,.0,W,.305,.172,STONE)
        wood.slab(0,.305,W,low,.144,IVORY)
        wood.slab(0,high,W,H,.144,IVORY)
        for s in [-1,1]:
            wood.slab(s*(W+width)/4,low,(W-width)/2,high,.144,IVORY)
        wood.slab(0,low-.066,width+.21,low,.24,FRAME)
        wood.slab(0,high,width+.21,high+.077,.205,FRAME)
        for s in [-1,1]:
            wood.slab(s*(width/2+.034),low,.068,high,.19,FRAME)
    else:
        wood.slab(0,0,width+.04,low,.143,DARK)
        wood.slab(0,high,width+.04,H,.145,FRAME)
        for s in [-1,1]:
            wood.slab(s*(width/2+.021),low,.042,high,.143,FRAME)
        if upper:
            wood.slab(0,low,width,.83,.13,IVORY if kind=="tower" else CARVE)
            wood.slab(0,.83,width+.056,.918,.19,DARK)
            low = .918
    count = 2 if upper else 3 if wall else 4
    step = width/count
    for i in range(count):
        x = (i+.5-count/2)*step
        if upper:
            mid = 1.83
            frame(wood,x,low,mid,step)
            tracery(wood,glass,x,low+.048,mid-.048,step-.084,kind)
            # Prop the top leaf open, pivoting around the real top rail.
            angle = .245 if kind=="tower" else .16
            for s in [-1,1]:
                u = x+s*(step/2-.026)
                # A diagonal stay from the inner frame to the swung leaf.
                save = wood.hinge
                wood.hinge = (mid-.29,-math.atan((high-mid)*math.sin(angle)/.32))
                wood.rod((u,mid-.29),(u,mid-.29+math.hypot(.32,(high-mid)*math.sin(angle))),
                         .039,.036,CARVE,.018,True)
                wood.hinge = save
            wood.hinge = glass.hinge = (high,angle)
            frame(wood,x,mid,high,step,.091)
            tracery(wood,glass,x,mid+.048,high-.048,step-.084,kind)
            wood.hinge = glass.hinge = None
            continue
        frame(wood,x,low,high,step)
        base = low+.048
        if not wall:
            wood.skirt(x,base,step-.084,.698)
            wood.slab(x,.698,step-.084,.827,.109,DARK)
            wood.slab(x,.722,step-.113,.798,.12,CARVE)
            wood.slab(x,.827,step-.084,.87,.124,EDGE)
            for s in [-1,1]:
                if i==1 and s==1 or i==2 and s==-1:
                    wood.pull(x+s*.17,.769)
                else:
                    wood.boss(x+s*.181,.761,.019,.018,.059,BRASS)
            base = .87
        transom = high-(.457 if not wall else .36)
        wood.slab(x,transom-.027,step-.084,transom+.027,.10,DARK)
        tracery(wood,glass,x,base,transom-.027,step-.084,kind)
        a,b = x-step*.5+.042,x+step*.5-.042
        c,d = transom+.027,high-.048
        if kind == "ducks":
            diamond(wood,glass,x,c,d,b-a,1)
        else:
            glass.pane([(a,c),(b,c),(b,d),(a,d)],SHELL if kind == 'tower' else CLEAR)
            mid = (c+d)/2
            points = [(x,c),(b,mid),(x,d),(a,mid)]
            for j in range(4):
                wood.rod(points[j-1],points[j],.025,.048,CARVE)
            wood.rod((x,c),(x,d),.021,.042,FRAME)
            wood.boss(x,mid,.036,.032,.023,EDGE,4)
    brackets(wood, False)
    if kind == "boat" and upper:
        wood.slab(0,H,W,H+.216,.187,FRAME)
        wood.slab(0,H+.08,W,H+.15,.195,DARK)
    return wood,glass


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    materials = create_materials()
    counts = {}
    kinds = {"main":["screen","wall"], "ducks":["screen","wall"],
             "tower":["screen","wall","upper"], "boat":["screen","upper","open"]}
    for i,(kind,variants) in enumerate(kinds.items()):
        for j,style in enumerate(variants):
            name = "open" if style=="open" else kind+"_"+style
            for index,part in enumerate(bay(kind,style)):
                obj = part.emit(name+("_glass" if index else ""),((i-1.5)*3.1,0,j*3.5),materials[index])
                if obj:
                    obj.select_set(True)
                    bpy.context.view_layer.objects.active = obj
                    counts[name] = counts.get(name,0) + len(obj.data.loop_triangles)
    print("Triangles per bay",counts)
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    GLB.parent.mkdir(exist_ok=True,parents=True)
    # No backup clutter and no writes to the user profile in background mode.
    with TemporaryDirectory(dir=BLEND.parent) as tmp:
        copy = Path(tmp)/BLEND.name
        prefs = bpy.context.preferences.filepaths
        previous = prefs.file_preview_type
        try:
            prefs.file_preview_type = 'NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(copy),copy=True,compress=True)
        finally:
            prefs.file_preview_type = previous
        copy.replace(BLEND)
    bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_yup=True,
                              export_vertex_color='ACTIVE',export_image_format='JPEG',
                              export_jpeg_quality=88,export_animations=False,
                              export_cameras=False,export_lights=False)
    print("Exported",GLB.stat().st_size,"bytes")


if __name__ == "__main__":
    build()
