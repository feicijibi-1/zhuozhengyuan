"""Parametric tea furniture for two reception halls in Suzhou.

D:\\blender\\blender.exe -b --factory-startup --python tools/furnishings.py
An optional -- tea16name saves a study in a new screens/tea16name directory.
All dimensions are metres. Blender front is -Y, glTF front is +Z. The
vessels below use millimetre profiles for legibility. Three materials keep
the four copies to three instanced draws. The short-range contact bake lives
in Tone, the directional fibre and throwing coordinates in the first UV set.
"""
from base64 import b64encode
from collections import defaultdict
import json
from math import atan2, cos, sin, pi, tau, sqrt
from pathlib import Path
import re
import struct
import sys
import tempfile

import bpy
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
import numpy as np

ROOT = next(p for p in Path(__file__).resolve().parents if (p/'tools/furnishings.py').is_file())


def output_paths():
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if args:
        if len(args) != 1 or not re.fullmatch('tea16[A-Za-z0-9_-]+', args[0]):
            raise ValueError('Expected one study name beginning with tea16')
        folder = ROOT/'screens'/args[0]
        folder.mkdir(exist_ok=False, parents=True)
        return folder/'furnishings.blend', folder/'furnishings.glb'
    return ROOT/'models/furnishings.blend', ROOT/'public/models/furnishings.glb'


BLEND, GLB = output_paths()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.name = '荷香茶席'
UP = V((0,0,1))
SIDES = (-1,1)
# Each surface uses one of sixteen strips. In a strip, u is the transverse
# coordinate or angle in turns, v is the length or distance from the origin.
GRAIN, TOP, REED, INLAY, TRAY, CREST = range(6)
VASE, POT, LID, DISH, CUP, LIQUID = range(6,12)
STEM, LEAF, PETAL, SEED = range(12,16)


def material(name, rough, spec):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    tree = m.node_tree
    shader = tree.nodes.get('Principled BSDF')
    paint = tree.nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Tone'
    paint.location = (-270,290)
    tree.links.new(paint.outputs['Color'],shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Specular IOR Level'].default_value = spec
    return m


def color(hue, gain):
    def channel(value):
        x = min(1,value*gain/255)
        return x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4
    return tuple(channel((hue>>shift)&255) for shift in (16,8,0))+(1.,)


def blend(a, b, f):
    t = min(1,max(0,f))
    return sum(round(((a>>j)&255)*(1-t)+((b>>j)&255)*t)<<j for j in (16,8,0))


class Batch:
    def __init__(self, name, mat):
        self.name, self.mat = name, mat
        self.vertices, self.tones, self.faces, self.smooth = [], [], [], []
        self.uv, self.far = [], {}
        self.parts = defaultdict(list)
        self.part = name
        self.pivot(0,0)

    def pivot(self, x, y, angle=0):
        self.offset = V((x,y,0))
        self.c, self.s = cos(angle), sin(angle)

    def point(self, p, hue, gain=1):
        x,y,z = p
        idx = len(self.vertices)
        self.vertices.append(V((self.c*x-self.s*y,self.s*x+self.c*y,z))+self.offset)
        self.tones.append(color(hue,gain))
        self.parts[self.part].append(idx)
        return idx

    def face(self, indices, uv, strip, smooth=True):
        self.faces.append(indices)
        self.smooth.append(smooth)
        for u,v in uv:
            assert -.149 <= u <= 1.849 and 0 <= v <= 2, (self.part,u,v)
            self.uv.extend(((2*strip+.15+u)/32,1-v/2))

    def distance_grid(self,rings,strip,closed,smooth):
        """Record a coarser parameter grid on the same physical surface.
        Never weld neighbouring solids or opposite sides of thin pottery."""
        m,n = len(rings[0]),len(rings)
        diameter = (self.vertices[rings[0][0]]-self.vertices[rings[0][m//2]]).length
        omit = (strip==INLAY or strip==SEED and m<=5 or
                strip==GRAIN and smooth and diameter<.009)
        if omit:
            for row in rings:
                for q in row:
                    self.far[q] = rings[0][0]
            return
        if strip in (GRAIN,CREST) and smooth and m!=13:
            columns = max(4,m//2)
        elif strip in (VASE,POT,DISH,CUP,LIQUID,LID):
            columns = min(m,max(6,round(m/3.6)))
        elif strip==STEM:
            columns = 4
        elif strip==LEAF:
            columns = 18
        elif strip==PETAL:
            columns = 10 if closed else 4
        else:
            columns = m
        # Keep abrupt changes of section, e.g. a bowl's rim and foot.
        chosen = [0,n-1]
        tolerance = .00135 if self is china else .0043
        pending = [(0,n-1)]
        if self is wood and not smooth:
            chosen = list(range(0,n,3))+[n-1]
            pending = []
        while pending:
            a,b = pending.pop()
            if b-a<2:
                continue
            largest = tolerance
            split = None
            for j in (0,m//2):
                p = self.vertices[rings[a][j]]
                line = self.vertices[rings[b][j]]-p
                length2 = max(1.e-14,line.length_squared)
                for i in range(a+1,b):
                    diff = self.vertices[rings[i][j]]-p
                    d = (diff-line*max(0.,min(1.,diff.dot(line)/length2))).length
                    if d>largest:
                        largest,split = d,i
            if split is not None:
                chosen.append(split)
                pending.extend(((a,split),(split,b)))
        chosen = sorted(set(chosen))
        nx,steps = (columns,m) if closed else (columns-1,m-1)
        across = [round(j*steps/nx) for j in range(nx+int(not closed))]
        for i,row in enumerate(rings):
            y = min(chosen,key=lambda k:abs(i-k))
            for j,q in enumerate(row):
                x = min(across,key=lambda k:abs(j-k))
                if i!=y or j!=x:
                    self.far[q] = rings[y][x]

    def loft(self, rings, strip, track, width=1., closed=True, smooth=True, cap=True, transverse=False):
        # A shared seam vertex has two UVs but only one geometric normal.
        m = len(rings[0])
        self.distance_grid(rings,strip,closed,smooth)
        steps = m if closed else m-1
        across = width if isinstance(width,list) else [width*i/steps for i in range(steps+1)]
        if cap:
            for i in (0,-1):
                ring = rings[i]
                if self is wood:
                    # Map the actual section width, even on the tiny square
                    # end grain of the wedges locking the crest overlap.
                    points = [self.vertices[index] for index in ring]
                    centre = sum(points,V())/m
                    x = (points[0]-centre).normalized()
                    y = x.cross(points[m//4]-centre).cross(x).normalized()
                    coords = [(.35+(p-centre).dot(x),.35+(p-centre).dot(y)) for p in points]
                else:
                    coords = [(.21+.07*cos(tau*j/m),.31+.07*sin(tau*j/m)) for j in range(m)]
                self.face(ring if i else ring[::-1],coords if i else coords[::-1],strip,False)
        for i,(lower,upper) in enumerate(zip(rings,rings[1:])):
            a,b = track[i:i+2]
            for j in range(steps):
                k = (j+1)%m
                u,v = across[j:j+2]
                coords = ((a,u),(a,v),(b,v),(b,u)) if transverse else ((u,a),(v,a),(v,b),(u,b))
                self.face((lower[j],lower[k],upper[k],upper[j]),coords,strip,smooth)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices,[],self.faces)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        layer = mesh.uv_layers.new(name='纹理走向')
        layer.data.foreach_set('uv',self.uv)
        paint = mesh.color_attributes.new(name='Tone',type='BYTE_COLOR',domain='POINT')
        paint.data.foreach_set('color',[v for rgba in self.tones for v in rgba])
        mesh.color_attributes.active_color = paint
        mesh.materials.append(self.mat)
        obj = bpy.data.objects.new(self.name,mesh)
        scene.collection.objects.link(obj)
        for name,indices in self.parts.items():
            obj.vertex_groups.new(name=name).add(indices,1.,'REPLACE')
        self.obj = obj


wood = Batch('翘头案与圈椅',material('髹蜡红木',.38,.36))
china = Batch('茶具与青釉瓶',material('粉青釉',.205,.49))
flora = Batch('瓶供荷花',material('荷叶与花瓣',.69,.28))
RED, LIGHT, DARK, BRASS = 0x723722, 0x965031, 0x48261b, 0xb78652
JADE, RIM, BLUE, FOOT = 0xa1c2ad, 0xd7e7d3, 0x719e93, 0x926e51


def spline(points, steps=3):
    """Catmull-Rom interpolation through the drawn joinery profile."""
    points = [V(p) for p in points]
    result = []
    for i in range(len(points)-1):
        a = points[max(0,i-1)]
        b,c = points[i:i+2]
        d = points[min(i+2,len(points)-1)]
        for j in range(steps):
            t = j/steps
            result.append(b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a))))
    return result+[points[-1]]


def tube(path, radius, hue=RED, n=9, batch=wood, strip=GRAIN):
    """Parallel transport of the grain along a bent rail or a cut stem."""
    path = [V(p) for p in path]
    direction = (path[1]-path[0]).normalized()
    axis = direction.orthogonal().normalized()
    rings, track = [], []
    length = .018+(.039*len(batch.vertices))%.093
    for i,p in enumerate(path):
        if i:
            length += (p-path[i-1]).length
        direction = (path[min(len(path)-1,i+1)]-path[max(0,i-1)]).normalized()
        axis = (axis-direction*direction.dot(axis)).normalized()
        second = direction.cross(axis)
        r = radius[i] if isinstance(radius,list) else radius
        tint = hue[i] if isinstance(hue,list) else hue
        rings.append([batch.point(p+r*(axis*cos(tau*j/n)+second*sin(tau*j/n)),tint,
                                  1+.014*cos(3*tau*j/n+.2)) for j in range(n)])
        track.append(length)
    nominal = sum(radius)/len(radius) if isinstance(radius,list) else radius
    width = tau*nominal if batch is wood else 1.
    batch.loft(rings,strip,track,width)


def plank(x,y,z,w,d,h,hue=RED,bevel=.003,strip=GRAIN):
    """Bevel all twelve edges and carry the long grain around the edge."""
    a,b,c = w/2,d/2,h/2
    k = min(bevel,a*.29,b*.29,c*.64)
    along_x = w>=d
    rings, uv = [], []
    offset = 0. if strip in (TOP,TRAY,REED) else (.85*x+.34*y+.17*z)% .087
    for r,t,gain in [(k,-c,.89),(0,-c+k,.96),(0,c-k,1.),(k,c,1.046)]:
        ring, coords = [], []
        for i,j in ((-1,-1),(1,-1),(1,1),(-1,1)):
            for q in ((1,0),(0,1)) if i*j<0 else ((0,1),(1,0)):
                xx,yy = i*(a-r-.48*k*q[0]), j*(b-r-.48*k*q[1])
                ring.append(wood.point((x+xx,y+yy,z+t),hue,gain))
                u,v = (yy+b,xx+a) if along_x else (xx+a,yy+b)
                if strip==GRAIN:
                    u += offset+.79*(t+c)
                coords.append((u,v+offset))
        rings.append(ring)
        uv.append(coords)
    wood.face(rings[0][::-1],uv[0][::-1],strip,False)
    wood.face(rings[-1],uv[-1],strip,False)
    for i in range(3):
        for j in range(8):
            order = [(i,j-1),(i,j),(i+1,j),(i+1,j-1)]
            wood.face([rings[a][b] for a,b in order],[uv[a][b] for a,b in order],strip,False)


def panel(path,depth,axis,hue=RED,thickness=.026):
    """Horizontal apron with a moulded, curved underside."""
    rings,track = [], []
    for t,low,high in path:
        ring = []
        for u,h,g in ((-.5,low+.003,.92),(-.32,low,1.),(.32,low,1.),
                      (.5,low+.003,.92),(.5,high,1.),(-.5,high,1.)):
            p = (t,depth+u*thickness,h) if axis==0 else (depth+u*thickness,t,h)
            ring.append(wood.point(p,hue,g))
        rings.append(ring if axis==0 else ring[::-1])
        track.append(t-path[0][0])
    wood.loft(rings,GRAIN,track,[0.,.004,.025,.029,.122,.14,.189],smooth=False)


def table():
    wood.pivot(0,.341)
    wood.part = '案足与侧枨'
    for s in SIDES:
        for leg in SIDES:
            x = .627*s
            tube([(x,leg*.214,0),(x,leg*.214,.004),(x,leg*.214,.021),
                  (x,.212*leg,.027),(x,.212*leg,.031),(x,.208*leg,.044),
                  (x*.96,.196*leg,.656),(x*.96,.196*leg,.779)],
                 [.029,.032,.032,.035,.035,.029,.036,.037],RED,12)
        for h in (.122,.188,.573):
            tube([(.618*s,-.207,h),(.618*s,.207,h)],.017)
        # Fitted double lozenge between the transverse stretchers.
        for sign in SIDES:
            for dz in (0.,.183):
                tube([(.618*s,0,.19+dz),(.618*s,sign*.139,.282+dz),
                      (.618*s,0,.374+dz)],.0105,RED,7)
        tube([(.618*s,-.209,.373),(.618*s,.209,.373)],.014)
    wood.part = '云头牙板'
    for leg in SIDES:
        curve = []
        for j in range(49):
            u = -1+2*j/48
            bottom = .713-.014*cos(2*pi*u)-.134*abs(u)**10+.006*cos(8*pi*u)
            curve.append((.589*u,bottom,.786))
        panel(curve,leg*.198,0,RED,.04)
        tube([(x,leg*.218,z+.012) for x,z,_ in curve],.0038,LIGHT,6)
        plank(0,.22*leg,.768,1.29,.012,.014,RED,.004)
        for s in SIDES:
            outer = [(.602,.57,.777),(.638,.592,.777),(.656,.634,.777),
                     (.68,.665,.777),(.719,.683,.777),(.741,.694,.777),
                     (.746,.716,.777),(.769,.735,.777),(.783,.754,.777)]
            if s<0:
                outer = [(-t,a,b) for t,a,b in outer[::-1]]
            panel(outer,leg*.196,0,RED,.036)
            curve0 = [(.604,.571),(.569,.601),(.543,.646),(.503,.664),(.456,.665),
                      (.44,.647),(.447,.631),(.467,.631),(.470,.643),(.461,.646)]
            curl = spline([(x*s,leg*.199,h) for x,h in curve0],3)
            tube(curl,[.016-.009*i/(len(curl)-1) for i in range(len(curl))],RED,7)
            tube([(x,y+leg*(.014-.008*i/(len(curl)-1)),z+.003) for i,(x,y,z) in enumerate(curl)],
                 .003,0x8b4b2c,5)
    wood.part = '翘头与攒边'
    plank(0,0,.796,1.674,.548,.035,DARK,.006)
    plank(0,0,.827,1.712,.56,.04,RED,.008)
    # Solid inset board with its lower shoulder directly seated on the frame.
    plank(0,0,.8485,1.533,.488,.007,0x713b26,.001,TOP)
    for s in SIDES:
        plank(0,s*.248,.848,1.533,.007,.008,0x965b37,.001)
        plank(0,s*.264,.846,1.543,.025,.011,RED,.002)
        plank(s*.771,0,.848,.008,.496,.008,LIGHT,.001)
        rings = []
        for i in range(15):
            t = i/14
            x = s*(.773+.134*t)
            z = .838+.089*t**2.58
            ring = [wood.point((x,y,z+dz),RED,g) for y,dz,g in
                    ((-.276,-.022,.84),(-.271,-.026,.91),(.271,-.026,.91),(.276,-.022,.84),
                     (.276,.008,1.),(.272,.013,1.05),(-.272,.013,1.05),(-.276,.008,1.))]
            rings.append(ring if s>0 else ring[::-1])
        outline = [0.,.006,.548,.554,.584,.59,1.134,1.14,1.17]
        wood.loft(rings,GRAIN,[.23+.011*i for i in range(15)],outline,smooth=False,transverse=True)
        tube([(s*.906,y,.927) for y in (-.281,-.278,.278,.281)],[.01,.014,.014,.01],LIGHT,12)
    wood.part = '髹漆茶盘'
    plank(-.253,-.031,.865,.632,.362,.026,DARK,.005)
    plank(-.253,-.031,.878,.597,.338,.009,0x8d4f30,.001,TRAY)
    for s in SIDES:
        plank(-.253,s*.174-.031,.884,.632,.013,.026,RED,.003)
        plank(-.253+s*.305,-.031,.8838,.017,.345,.026,RED,.003)
        tube([(-.558,s*.174-.031,.895),(.052,s*.174-.031,.895)],.003,0x94583a,6)


def splat():
    wood.part = '曲背板与嵌花'
    def front(x,h):
        u = (h-.442)/.543
        return .203+.094*u-.058*sin(pi*u)-1.06*x*x
    rings = []
    for i in range(19):
        u = i/18
        z = .442+.543*u
        w = .088-.022*sin(pi*u)
        ring = []
        for s,d,g in [(-1,.004,.94),(-.952,0,1.07),(-.78,0,.99),(-.37,0,1.),
                      (0,0,1.02),(.37,0,1.),(.78,0,.99),(.952,0,1.07),(1,.004,.94),
                      (1,.023,.94),(.935,.027,1.),(-.935,.027,1.),(-1,.023,.94)]:
            ring.append(wood.point((s*w,front(s*w,z)+d,z),0x753a25,g))
        rings.append(ring)
    width = [0.,.004,.016,.05,.08,.11,.144,.156,.16,.18,.184,.34,.344,.364]
    wood.loft(rings,GRAIN,[.31+.032*i for i in range(19)],width)
    for s in SIDES:
        path = []
        for i in range(16):
            h = .442+.543*i/15
            x = s*(.078-.022*sin(pi*i/15))
            path.append((x,front(x,h)+.0004,h))
        tube(path,.003,LIGHT,6)
    # Shallow five-lobed inset tangent to the front, not a floating decal.
    for radius,thick,tone,kind in [(.047,.0027,DARK,GRAIN),(.041,.0021,BRASS,INLAY),
                                  (.026,.00185,BRASS,INLAY),(.006,.0016,BRASS,INLAY)]:
        pts = []
        n = 50 if radius==.026 else 28 if radius>.026 else 12
        for i in range(n+1):
            t = tau*i/n
            r = radius if radius!=.026 else radius+.005*sin(5*t)-.0028*cos(10*t)
            x,z = r*cos(t),.826+r*sin(t)
            pts.append((x,front(x,z)-.00025,z))
        tube(pts,thick,tone,5,wood,kind)
    for i in range(5):
        a = i*tau/5+pi/2
        path = []
        for t in (-1.,-.72,-.415,0.,.415,.72,1.):
            dr = .009+.0112*cos(t*pi*.5)
            az = a+.299*sin(pi*t)
            x,z = dr*cos(az),.826+dr*sin(az)
            path.append((x,front(x,z)-.00023,z))
        tube(path,.00132,BRASS,5,wood,INLAY)


def crest_rail(path,radii):
    """Continuous outer envelope with a five-part arm and back layout. The
    four square pegs cross the section. The exposed lap line is shaded using
    the same indexed lengths, without a gap in the silhouette."""
    wood.part = '五接椅圈与楔钉'
    rings,track = [],[]
    count = 16
    for i,(p,radius) in enumerate(zip(path,radii)):
        direction = (path[min(len(path)-1,i+1)]-path[max(0,i-1)]).normalized()
        vertical = (UP-direction*direction.z).normalized()
        cross = direction.cross(vertical)
        delta = i-34
        tint = (0x743823 if abs(delta)<=6 else 0x713722 if abs(delta)<19 else 0x763924)
        rings.append([wood.point(p+radius*(vertical*cos(tau*k/count)+cross*sin(tau*k/count)),tint)
                      for k in range(count)])
        extra = delta-min(28,max(-28,delta))
        track.append(1.+.029*(delta-extra)+.005*extra)
        if abs(delta) in (6,19):
            peg = []
            for length,width,tone in ((-radius-.00014,.00294,0x62341f),
                                      (.0,.00312,0x502f1e),(radius-.0006,.00355,0x67321e),
                                      (radius+.00022,.00326,0x7d4127)):
                peg.append([wood.point(p+vertical*length+direction*(.0047*x)-cross*(width*y),tone)
                            for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))])
            wood.loft(peg,GRAIN,[0.,radius,2*radius-.0006,2*radius],.034,smooth=False)
    wood.loft(rings,CREST,track)
    wood.part = '椅圈与鹅脖'


def seat(sign):
    wood.pivot(sign*1.209,-.237,-sign*.205)
    wood.part = '椅足与步步高枨'
    for sx in SIDES:
        for sy in SIDES:
            tube([(sx*.289,sy*.235,0),(sx*.289,sy*.235,.004),(sx*.288,sy*.234,.019),
                  (sx*.282,sy*.228,.038),(sx*.258,sy*.206,.42)],
                 [.022,.026,.026,.021,.026],RED,10)
        tube([(sx*.276,-.222,.166),(sx*.276,.222,.166)],.016)
        h = .153+sx*.043
        tube([(-.277,sx*.22,h),(.277,sx*.22,h)],.017)
        path = [(.23*(-1+2*j/16),.349-.063*(-1+2*j/16)**8+.01*cos(j*2*pi/8),.398)
                for j in range(17)]
        panel([(x*1.102,b,h) for x,b,h in path],sx*.213,0)
        panel([(x*.87,b,h) for x,b,h in path],sx*.263,1)
    plank(0,-.222,.096,.529,.025,.026,RED,.005)
    wood.part = '藤屉与攒框'
    plank(0,0,.395,.607,.501,.036,DARK,.006)
    plank(0,0,.424,.628,.519,.038,RED,.008)
    plank(0,0,.444,.548,.439,.009,0xb79262,.003,REED)
    for s in SIDES:
        plank(s*.291,0,.443,.034,.476,.015,RED,.004)
        plank(0,s*.235,.443,.548,.031,.015,RED,.004)
        tube([(s*.274,-.22,.448),(s*.274,.22,.448)],.0027,DARK,6)
        tube([(-.274,s*.219,.448),(.274,s*.219,.448)],.0027,DARK,6)
    wood.part = '椅圈与鹅脖'
    span = 2.49
    def crest(t):
        return V((.33479*sin(t)+.109*(t/span)**9,
                  .31*cos(t)-.0313*(t/span)**6,
                  .82007+.166*cos(1.28*t)+.039*(t/span)**8))
    path = [crest(span*(i/28-1)) for i in range(57)]
    radii = [.0238+.0082*(1-abs(i-28)/28)**3 for i in range(57)]
    # The rolled terminals continue the same swept section and grain.
    roll = [(.004,-.004,.003),(.009,-.007,.006),(.014,-.009,.012),
            (.018,-.011,.017),(.022,-.012,.022),(.024,-.013,.025)]
    for s in SIDES:
        end = [crest(s*span)+V((s*dx,y,z)) for dx,y,z in roll]
        sizes = [.0238,.0237,.0221,.0187,.0125,.0054]
        path = end[::-1]+path if s<0 else path+end
        radii = sizes[::-1]+radii if s<0 else radii+sizes
    crest_rail(path,radii)
    for s in SIDES:
        for x,y,r in ((.269,-.238,.022),(.27,.230,.023),(.29,.006,.014)):
            tube([(s*x,y,.444),(s*x,y,.452),(s*x,y,.455),(s*x,y,.458)],
                 [r+.003,r+.003,r+.002,r-.001],0x65321f,10)
        front = spline([(s*.269,-.238,.441),(s*.258,-.224,.519),
                        (s*.265,-.213,.598),crest(s*2.216)],3)
        tube(front,[.021,.022,.019,.017,.016,.016,.016,.017,.018,.02],RED,10)
        rear = spline([(s*.27,.23,.439),(s*.248,.204,.607),
                       (s*.246,.196,.759),crest(s*.777)],3)
        tube(rear,[.023,.021,.019,.018,.018,.018,.018,.019,.02,.021],RED,10)
        brace = spline([(s*.29,.006,.44),(s*.283,-.021,.505),
                        (s*.291,.008,.64),crest(s*1.405)],3)
        tube(brace,[.014,.013,.011,.011,.01,.01,.01,.011,.011,.013],RED,9)
        tube(spline([(s*.261,-.214,.596),(s*.288,-.179,.643),crest(s*1.878)],3),
             [.012,.012,.011,.009,.009,.011,.012],RED,8)
    splat()


def vessel(x,y,base,section,strip,n,hue=JADE):
    """Turn a profile in mm, from recessed foot to rim to inner wall."""
    rings = []
    for step in section:
        r,h = step[:2]
        tone = step[2] if len(step)>2 else hue
        relief = step[3] if len(step)>3 else 0
        ring = []
        for i in range(n):
            a = tau*i/n
            grain = cos(a*10)
            # Small variation during turning, fading at each bearing surface.
            amplitude = min(1.,max(0,h/12))
            rad = r+.0015*r*amplitude*sin(3*a+.4+.008*h)+relief*grain
            ring.append(china.point((x+.001*rad*cos(a),y+.001*rad*sin(a),base+.001*h),
                                    tone,1+.096*relief*grain))
        rings.append(ring)
    track = [.001*s[1] for s in section]
    china.loft(rings,strip,track)


def bowls():
    for j,x in enumerate((-.482,-.079)):
        china.part = '盏托'
        vessel(x,.257,.8825,[(27,2.6),(29,.3,FOOT),(30,0,FOOT),(33,0,FOOT),
               (34,1.2,BLUE),(34.6,3.),(42,3.8),(52,5.8),(63,9.4),
               (68,12.),(69,13.4,RIM),(68.2,14.7,RIM),(66,14.9,RIM),
               (61,13.2),(54,11.6),(45,10.45),(33,10.,BLUE),(30,10.8),
               (27.8,9.55),(26.,9.25)],DISH,52)
        china.part = '仰莲瓣盏'
        y = .257
        base = .89175
        vessel(x,y,base,[(15,3),(17,1.7,BLUE),(17.4,.35,FOOT),
               (18.1,0,FOOT),(20.5,0,FOOT),(21.4,.64,FOOT),(21.9,3.4,BLUE),
               (21.7,5.,BLUE),(22.6,6.5),(27.7,8.9,JADE,.19),(32.3,12.3,JADE,.39),
               (36.4,17.7,JADE,.54),(39.6,24.9,JADE,.47),(42.5,35.,JADE,.31),
               (44.2,47.),(45.3,52.75),(46.9,56.1,RIM),(47.1,57.7,RIM),(46.4,58.5,RIM),
               (45.25,58.62,RIM),(44.25,57.85,RIM),(43.4,55.,RIM),(42.,48.),
               (39.8,40.),(34.8,25.,0x88ab91),(29.,14.5),(21.,11.4)],CUP,56)
        # Tea is independent of the cup. A raised meniscus meets the inner
        # glaze, and each pour reaches a slightly different level.
        china.part = '茶汤与弯液面'
        level = 40.8+j*1.15
        radius = 39.8+.275*(level-40)
        rings,track = [],[]
        n = 56
        for dr,h,tint in [( .74,1.59,0x69461d),(.19,.7,0xaa6a21),
                         (-.7,.18,0xc58429),(-2.,.025,0xb36a1d),
                         (-5.,0,0x9c5213),(-13,0,0x87410f)]:
            r = (radius+dr)*.001
            rings.append([china.point((x+r*cos(tau*k/n),y+r*sin(tau*k/n),base+.001*(level+h)),tint)
                          for k in range(n)])
            track.append(r)
        china.loft(rings,LIQUID,track,cap=False)
        china.face(rings[-1],[(k/n,track[-1]) for k in range(n)],LIQUID)


def spout(x,y,z):
    # S-curve with a proper mouth. Fold the section around the lip, then
    # return along the bore, retaining a deep shadow at the throat.
    china.part = '壶流与内膛'
    profile = spline([(59,38,23),(75,44,23),(91,55,20),(102,72,15.8),
                      (111,94,12.9),(123,110,11.4),(138,119,11.3),(153,124.6,12.7)],3)
    rings, track = [], []
    n = 24
    def circle(i,offset,radius,hue):
        a,h,_ = profile[i]
        dx,dz,_ = profile[min(i+1,len(profile)-1)]-profile[max(i-1,0)]
        direction = V((-dx,0,dz)).normalized()
        o = V((x-.001*a,y,z+.001*h))+.001*offset*direction
        axis = V((0,1,0))
        second = direction.cross(axis)
        rings.append([china.point(o+.001*radius*(axis*cos(tau*j/n)+second*sin(tau*j/n)),hue)
                      for j in range(n)])
        track.append(.01*(i+1)+.001*offset)
    for i,(_,_,radius) in enumerate(profile):
        circle(i,0,radius,JADE)
    k = len(profile)-1
    for offset,r,tone in [(1.,12.8,JADE),(2.,12.4,RIM),(2.65,11.35,RIM),
                          (2.44,10.15,RIM),(1.9,9.35,RIM),(.2,9.12,BLUE)]:
        circle(k,offset,r,tone)
    for i in range(k-1,6,-2):
        tone = blend(0x284238,0x778f7d,(i-15)/6)
        circle(i,0,profile[i].z-3.5,tone)
    china.loft(rings,LID,track)


def teapot():
    x,y,z = -.28,.338,.8825
    china.part = '壶身'
    vessel(x,y,z,[(38,4),(42,2.4,BLUE),(43,.45,FOOT),(44,0,FOOT),(47,0,FOOT),
           (48,.8,FOOT),(48.5,3.,BLUE),(49,5.),(59,9.),(68,14.),(75,21.),
           (80,30.),(83,41.),(84,52.),(83,63.),(80,73.),(75,82.),(69,89.),
           (61,95.),(52,99.),(48,101.,BLUE),(47.6,103.5,BLUE),(49.4,105.7),
           (49.8,107.),(48.4,108.,RIM),(43.,108.,RIM),(42.,106.,BLUE),
           (42.,98.,BLUE)],POT,48)
    china.part = '壶盖与钮'
    vessel(x,y,z,[(40,103.,BLUE),(41,103.5,BLUE),(41.45,107.,BLUE),
           (46.,107.8,0x577466),(50.,108.1,BLUE),(51.2,109.5),(50.6,111.1,RIM),
           (48.,112.2,RIM),(44.1,113.3),(40.,115.8),(35.,119.45),(30.,122.),
           (22.,124.5),(15.,125.5),(12.,126.),(10.,127.8,BLUE),
           (8.8,129.4,BLUE),(9.6,131.6),(12.4,133.8),(14.6,137.4),
           (15.1,141.5),(14.,145.3),(11.9,148.6),(8.1,151.3),
           (4.2,152.2,RIM),(2.,152.9,RIM),(1.35,152.,BLUE),(1.15,146.,0x3a584c)],LID,36)
    spout(x,y,z)
    china.part = '壶把'
    curve = spline([(51,93,13),(69,96,12.8),(93,95.,10.8),(114,84.,9.4),
                    (124,65.,9.2),(122,45.,8.8),(111,29.,8.25),
                    (91,18.8,8.2),(75,18.2,9.2),(57,23.,11.7)],3)
    path = [(x+.001*dx,y,z+.001*h) for dx,h,r in curve]
    tube(path,[.001*r for dx,h,r in curve],JADE,12,china,LID)


def vase():
    china.part = '弦纹长颈瓶'
    vessel(.447,.373,.852,[(51,5),(57,4.8,BLUE),(58,1.,FOOT),(59,0,FOOT),
           (64,0,FOOT),(66.5,1.55,FOOT),(67.,5.5,BLUE),(65.,13.),
           (64.,18.),(65.9,23.),(68.,25.),(69.,27.,RIM),(68.5,29.5),
           (69.4,33.),(75.,48.),(87.,70.),(99.,94.),(109.,118.),
           (115.,143.),(117.,163.),(115.,182.),(109.,203.),(99.,221.),
           (86.,235.),(68.,250.),(55.,263.),(46.,278.),(41.,294.),
           (39.2,313.),(39.,340.),(40.,351.),(41.,354.5),(42.2,356.,RIM),
           (42.1,358.),(41.5,359.),(42.8,364.),(47.,374.),(53.,380.),
           (55.,385.,BLUE),(55.1,390.),(54.,393.,RIM),(51.,395.,RIM),(48.,394.8,RIM),
           (45.,392.,RIM),(44.,389.),(43.,383.),(37.,374.),(33.,361.,BLUE),
           (31.6,342.,0x527469),(31.5,307.,0x243d33),(33.,291.,0x1e312b)],VASE,52)


def basis(normal):
    pole = V(normal).normalized()
    axis = V((1,0,0))
    axis = (axis-pole*pole.dot(axis)).normalized()
    return pole,axis,pole.cross(axis)


def calyx(o,frame,levels,n=17):
    pole,axis,cross = frame
    rings = []
    for h,r,tone in levels:
        rings.append([flora.point(o+h*pole+r*(axis*cos(tau*k/n)+cross*sin(tau*k/n)),tone)
                      for k in range(n)])
    flora.loft(rings,SEED,[.015+h for h,r,tone in levels])


def stamens(center,frame):
    pole,axis,cross = frame
    calyx(center,frame,[(-.005,.004,0x748442),(.008,.016,0x889247),(.027,.011,0xb5a649),
                         (.04,.017,0xdbb443),(.046,.016,0xe4c351),(.0468,.013,0xf2d870)])
    for j in range(11):
        t = j*2.39996323
        v = axis*cos(t)+cross*sin(t)
        p = center+v*(.003+.009*j/11)
        calyx(p,frame,[(.0461,.0019,0xbba439),(.0479,.0016,0xb19428),(.0481,.0009,0x8f7421)],5)
    for i in range(36):
        a = tau*i/36
        along = axis*cos(a)+cross*sin(a)
        across = pole.cross(along)
        r = .019+.006*sin(i*2.591)
        h = .046+.006*cos(7*a)
        p = center+.015*pole+.009*along
        tip = center+r*along+h*pole+across*.0036
        tube([p,center+(r+.001)*along+pole*.036,tip,tip+.0034*pole],
             [.00064,.00076,.0015,.0012],[0xf9cb5f,0xffdd83,0xf3a222,0xf8d079],4,flora,SEED)


def opening(center,frame):
    """Sweep curved sectors around the receptacle. A small asymmetry in the
    section lets adjacent petals nest without becoming a flat radial disk."""
    pole,axis,cross = frame
    for layer,(count,reach,height,breadth) in enumerate([
            (4,.069,.008,.025),(7,.098,.043,.043),(6,.079,.067,.039),(5,.057,.083,.031)]):
        for i in range(count):
            a = tau*i/count+layer*.62
            seed = i*2.39996+4.064*layer
            radius = reach*(1+.046*cos(seed))
            rise = height*(1+.086*sin(seed))
            sep = layer==0
            tip = blend(0xce4169,0xf3a3ae,.54+.37*cos(seed))
            base = 0x728746 if sep else 0xe2b16e
            body = 0xb2a66c if sep else 0xffe6dd
            rows = []
            track = [.5-.5*cos(pi*j/12) for j in range(13)]
            span = [.5-.5*cos(pi*j/8) for j in range(9)]
            for t in track:
                wave = sin(pi*t)
                half = breadth*(.021+wave**.515*(.712+.48*t))
                arch = .004+.0044*layer
                downturn = .004+.0031*cos(seed)
                radial = .008+radius*t+arch*wave
                vertical = rise*t-.007*wave-downturn*t**6
                dr = radius+pi*arch*cos(pi*t)
                dh = rise-.007*pi*cos(pi*t)-6*downturn*t**5
                length = sqrt(dr*dr+dh*dh)
                sector = min(.751,1.064*atan2(half,radial))
                ring = []
                for frac in span:
                    m = 2*frac-1
                    ray = a+m*sector+.09*t*t*sin(seed)+.033*sin(4*t+seed)*t
                    ripple = .0023*sin(7.2*m+seed+2.*t)*wave*t*t
                    fold = half*(.181*m*m+.176*m-.082*m**6)*min(1.,.43+t)+ripple
                    distance = radial-dh*fold/length
                    p = center+(vertical+dr*fold/length)*pole+distance*(axis*cos(ray)+cross*sin(ray))
                    stain = t+.065*wave*sin(seed+3.55*m+t)
                    tint = blend(blend(base,body,stain*3.1),tip,max(0,stain)**2.29)
                    gain = .85+.154*t-.029*m*m+.044*sin(2.9*m+seed)
                    ring.append(flora.point(p,tint,gain))
                rows.append(ring)
            flora.loft(rows,PETAL,track,span,False,True,False)


def blossom(center,bud=False):
    flora.part = '含苞' if bud else '盛放'
    frame = basis((.29,.074,1.) if bud else (-.154,-.82,1.))
    if not bud:
        stamens(center,frame)
        opening(center,frame)
        return
    pole,axis,cross = frame
    # A tapered envelope with overlapping petals and cupped green sepals.
    def size(t):
        return .038*sin(pi*t)**.756*(1.18-.604*t)+.0043*(1-t)**3+.00023
    rows = []
    for j in range(15):
        t = j/14
        hue = blend(blend(0x819243,0xf6c3b2,min(1,2.25*t)),0xb52d5a,t**2.187)
        ring = []
        for i in range(30):
            ray = tau*i/30-.472*t
            k = (i%6)/5
            r = size(t)*(.947+.085*k+.027*sin(3*ray+3*t))
            p = center+.117*t*pole+r*(axis*cos(ray)+cross*sin(ray))
            ring.append(flora.point(p,hue,.849+.191*k))
        rows.append(ring)
    flora.loft(rows,PETAL,[i/14 for i in range(15)])
    for j in range(5):
        a = j*tau/5+.71
        limit = .42+.061*sin(j*3.91)
        track = [0.,.113,.268,.441,.655,.813,.924,1.]
        rows = []
        for t in track:
            h = t*limit
            hue = blend(blend(0x657530,0x9f9e4c,t*1.45),0xb85c62,t**2.3)
            ring = []
            for i in range(7):
                m = i/3-1
                ray = a+.71*m*(.018+sin(pi*min(1,.297+.703*t))**.54)-.27*t
                r = size(h)*(1.018+.052*sin(pi*t)+.059*m-.38*(1.-t)**12)+.0021*t**4
                p = center+pole*(h*.117-.0019)+r*(axis*cos(ray)+cross*sin(ray))
                ring.append(flora.point(p,hue,.983+.049*cos(j+8*m)))
            rows.append(ring)
        flora.loft(rows,PETAL,track,1.,False,True,False)


def blade(center,left):
    flora.part = '瓶荷叶片'
    frame = basis((-.22,-.53,.92) if left else (.33,-.87,.76))
    pole,axis,cross = frame
    phase = 2.36 if left else -.94
    scale = .126 if left else .118
    rings = []
    track = [.012,.055,.115,.22,.36,.53,.69,.811,.903,.965,1.]
    angles = 72
    for t in track:
        ring = []
        for i in range(angles):
            a = tau*i/angles
            ray = a+.076*sin(4*a+phase)*(t-.27)+.053*sin(2*a+t*t)+.016*sin(9*a+phase)*t
            vein = .5+.5*cos(18*a)
            edge = (.99+.056*cos(a+2.)+.048*sin(3*a+phase)+.029*cos(5*a-.3)
                    +.031*cos(7*a+phase)+.021*sin(14*a)+.013*cos(23*a+phase))
            r = scale*t*(1+(edge-1)*t)
            roll = -.12*t**6*(1+sin(3*a+phase))+.037*t**8*cos(9*a+phase)
            curl = (.243*t+.126*t*t+.10*t*sin(3*a+phase)-.103*t*t*cos(2*a+.1)
                    +.065*sin(6*a+.5+phase)*t*t+.026*sin(11*a+phase)*t**3)
            lift = scale*(roll+curl-.033*vein*t+.026*t**7*sin(19*a+phase))
            hue = blend(0xb7bf75,0x416c43 if left else 0x4f7441,t**.43)
            hue = blend(hue,0x98a85b,max(0,t-.952)*9*(.49+.45*sin(7*a)))
            tone = .997+.087*vein+.056*cos(3*a+phase)+.039*cos(7*a+1.4*t)
            p = center+r*(axis*cos(ray)+.916*cross*sin(ray))+pole*lift
            ring.append(flora.point(p,hue,tone))
        rings.append(ring)
    flora.loft(rings[::-1],LEAF,track[::-1],cap=False)
    flora.face(rings[0],[(j/angles,0.) for j in range(angles)],LEAF)
    calyx(center,frame,[(-.006,.004,0x64733c),(.0005,.0069,0xb1ba73),(.003,.0037,0xc8c37e)],10)


def bouquet():
    x,y,z = .447,.373,.852
    for j,(dx,dy,h,fx,fy) in enumerate([(-.142,-.04,.83197,-.009,-.009),
            (.163,.019,.665,.013,.008),(-.198,.051,.578,-.016,.005),(.093,-.108,.551,.007,-.014)]):
        flora.part = '花梗'
        branch = [V((x+.7*fx,y+.7*fy,z+.286)),V((x+fx,y+fy,z+.357))]
        for k in range(14):
            t = k/13
            growth = .155*t+.845*(1-cos(.5*pi*t))
            branch.append(V((x+fx+(dx-fx)*growth,y+fy+(dy-fy)*(.58*t+.42*t*t),
                             z+.382+(h-.382)*t)))
        tube(branch,[.0058-.0017*i/15 for i in range(16)],
             [blend(0x748048,0x637035,.5+.46*sin(j+3.*i/15)) for i in range(16)],8,flora,STEM)
        if j<2:
            blossom(branch[-1],j==1)
        else:
            blade(branch[-1],j==2)


def shade_contacts():
    """Bake close contact only. The two rooms keep their own sky, lanterns,
    weather, shadow and moving reflections in the renderer."""
    batches = (wood,china,flora)
    points,faces = [],[]
    for batch in batches:
        n = len(points)
        points.extend(batch.vertices)
        faces.extend(tuple(n+j for j in f) for f in batch.faces)
    tree = BVHTree.FromPolygons(points,faces)
    rays = []
    samples = 24
    for i in range(samples):
        h = (i+.5)/samples
        a = i*2.39996323
        rays.append((sqrt(1-h)*cos(a),sqrt(1-h)*sin(a),sqrt(h)))
    for batch,reach,power in ((wood,.078,.67),(china,.023,.58),(flora,.019,.39)):
        mesh = batch.obj.data
        scale = np.ones(len(mesh.vertices),np.float32)
        for i,v in enumerate(mesh.vertices):
            normal = v.normal
            tangent = normal.orthogonal().normalized()
            axis = normal.cross(tangent)
            start = v.co+normal*(.00065 if batch is wood else .00019)
            blocked = 0.
            for x,y,z in rays:
                ray = tangent*x+axis*y+normal*z
                hit = tree.ray_cast(start,ray,reach)[3]
                if hit is not None:
                    blocked += (1-hit/reach)**2
            scale[i] = 1.012-power*blocked/samples
        data = mesh.color_attributes['Tone'].data
        colors = np.empty(4*len(data),np.float32)
        data.foreach_get('color',colors)
        values = colors.reshape((-1,4))
        values[:,:3] = np.minimum(1.,values[:,:3]*scale[:,None])
        data.foreach_set('color',colors)


def distant_index(meta,raw):
    """Transfer the sparse surface grids through glTF seam splitting. Give
    each node just one optional index stream, with no duplicate vertices."""
    def attribute(accessor,dtype,width):
        desc = meta['accessors'][accessor]
        view = meta['bufferViews'][desc['bufferView']]
        offset = view.get('byteOffset',0)+desc.get('byteOffset',0)
        return np.frombuffer(raw,offset=offset,count=desc['count']*width,dtype=dtype).reshape((-1,width))
    for node in meta['nodes']:
        if 'mesh' not in node:
            continue
        batch = next(b for b in (wood,china,flora) if b.name==node['name'])
        prim = meta['meshes'][node['mesh']]['primitives'][0]
        ids = prim['attributes']
        pos = attribute(ids['POSITION'],'<f4',3)
        uv = attribute(ids['TEXCOORD_0'],'<f4',2)
        normals = attribute(ids['NORMAL'],'<f4',3)
        assert len(pos)<65535
        typ = meta['accessors'][prim['indices']]['componentType']
        index = attribute(prim['indices'],{5123:'<u2',5125:'<u4'}[typ],1).reshape((-1,3))
        vertices = [(p.x,p.z,-p.y) for p in batch.vertices]
        lookup = defaultdict(list)
        for i,p in enumerate(pos.tolist()):
            lookup[tuple(p)].append(i)
        remap = np.arange(len(pos),dtype='<u2')
        for old,new in batch.far.items():
            target = lookup[vertices[new]]
            assert target, (batch.name,new,vertices[new])
            for i in lookup[vertices[old]]:
                if len(target)==1:
                    remap[i] = target[0]
                else:
                    # Keep the correct side of seams and bevelled hard edges.
                    delta = 5.*(uv[target]-uv[i])
                    score = np.sum(delta*delta,axis=1)-normals[target]@normals[i]
                    remap[i] = target[np.argmin(score)]
        tri = remap[index]
        a,b,c = pos[tri].transpose(1,0,2)
        area2 = np.linalg.norm(np.cross(b-a,c-a),axis=1)
        tri = tri[area2>1.e-10]
        print(batch.name,'distance triangles',len(tri))
        node.setdefault('extras',{})['distanceIndex'] = b64encode(tri.tobytes()).decode('ascii')


def compact(path):
    """Use core glTF normalized unsigned shorts for UVs and bytes for RGB.
    Keep float positions and high-precision normals on reflective surfaces."""
    src = path.read_bytes()
    count = struct.unpack_from('<I',src,12)[0]
    meta = json.loads(src[20:20+count])
    raw = memoryview(src)[28+count:]
    distant_index(meta,raw)
    packed = {}
    for mesh in meta['meshes']:
        for prim in mesh['primitives']:
            normal = meta['accessors'][prim['attributes']['NORMAL']]
            idx = normal['bufferView']
            total = normal['count']
            view = meta['bufferViews'][idx]
            if (not normal.get('byteOffset',0) and normal['componentType']==5126
                    and view['byteLength']==12*total):
                vectors = np.frombuffer(raw,offset=view.get('byteOffset',0),count=3*total,
                                        dtype='<f4').reshape((total,3))
                # Use the finer angular step on glazed surfaces. The remaining
                # normals have a wider, less reflective lobe.
                glazed = mesh['name']==china.name
                dst = np.zeros((total,4),dtype='<i2' if glazed else np.int8)
                dst[:,:3] = np.rint(vectors*(32767 if glazed else 127))
                normal.update(componentType=5122 if glazed else 5120,normalized=True)
                normal.pop('min',None)
                normal.pop('max',None)
                view['byteStride'] = 8 if glazed else 4
                packed[idx] = dst.tobytes()
                for key in ('extensionsUsed','extensionsRequired'):
                    if 'KHR_mesh_quantization' not in meta.setdefault(key,[]):
                        meta[key].append('KHR_mesh_quantization')
            for name,n,size,code in [('TEXCOORD_0',2,65535,5123),('COLOR_0',3,255,5121)]:
                accessor = meta['accessors'][prim['attributes'][name]]
                idx = accessor['bufferView']
                view = meta['bufferViews'][idx]
                total = accessor['count']
                if (accessor.get('byteOffset',0) or accessor['componentType']!=5126 or
                        view['byteLength']!=4*n*total or accessor['type']!='VEC'+str(n)):
                    continue
                field = np.frombuffer(raw,offset=view.get('byteOffset',0),count=n*total,
                                      dtype='<f4').reshape((total,n))
                assert field.min()>=0 and field.max()<=1
                output = np.zeros((total,4 if n==3 else 2),np.uint8 if n==3 else '<u2')
                output[:,:n] = np.rint(field*size)
                accessor['componentType'] = code
                accessor['normalized'] = True
                accessor.pop('min',None)
                accessor.pop('max',None)
                view['byteStride'] = 4
                packed[idx] = output.tobytes()
    binary = bytearray()
    for i,view in enumerate(meta['bufferViews']):
        start = view.get('byteOffset',0)
        buf = packed.get(i,raw[start:start+view['byteLength']])
        view.update(byteOffset=len(binary),byteLength=len(buf))
        binary.extend(buf)
        binary.extend(bytes((-len(buf))%4))
    meta['buffers'][0]['byteLength'] = len(binary)
    js = json.dumps(meta,separators=(',',':'),ensure_ascii=False).encode('utf8')
    js += b' '*((-len(js))%4)
    header = struct.pack('<4sIII4s',b'glTF',2,28+len(js)+len(binary),len(js),b'JSON')
    path.write_bytes(header+js+struct.pack('<I4s',len(binary),b'BIN\x00')+binary)


def assemble():
    table()
    for side in SIDES:
        seat(side)
    bowls()
    teapot()
    vase()
    bouquet()
    for batch in (wood,china,flora):
        batch.finish()
    scene.view_layers[0].update()
    shade_contacts()
    for obj in scene.objects:
        obj.data.calc_loop_triangles()
        print(obj.name,len(obj.data.loop_triangles),'triangles')
    for path in (BLEND,GLB):
        path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=BLEND.parent) as folder:
        editable, model = Path(folder)/BLEND.name, Path(folder)/GLB.name
        prefs = bpy.context.preferences.filepaths
        old_preview = prefs.file_preview_type
        try:
            prefs.file_preview_type = 'NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(editable),compress=True,copy=True)
        finally:
            prefs.file_preview_type = old_preview
        bpy.ops.export_scene.gltf(filepath=str(model),export_format='GLB',export_yup=True,
                                  export_materials='EXPORT',export_normals=True,export_texcoords=True,
                                  export_vertex_color='MATERIAL',export_animations=False)
        compact(model)
        editable.replace(BLEND)
        model.replace(GLB)


if __name__=='__main__':
    assemble()
