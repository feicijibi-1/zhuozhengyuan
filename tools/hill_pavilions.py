"""Build the two walk-in hill pavilions, in metres from the paving plane.

blender -b --factory-startup --python tools/hill_pavilions.py

The script works in east, up, south axes. Garden layout and paving live in
Three.js. Both exported meshes have their local origins at their floor centres.
"""
from pathlib import Path
import sys
from math import pi, cos, sin
import bpy

ROOT = Path(__file__).resolve().parents[1]
blend=ROOT/'models/hill_pavilions.blend'
glb=ROOT/'public/models/hill_pavilions.glb'
if '--out' in sys.argv:
    folder=Path(sys.argv[sys.argv.index('--out')+1]).resolve()
    folder.mkdir(exist_ok=True,parents=True)
    blend,glb=folder/blend.name,folder/glb.name
sys.path.insert(0, str(ROOT / 'tools'))
sys.dont_write_bytecode = True
from garden_roofs import (Model, hip, roof_face, v, uv, UP, WOOD, TIMBER, RIDGE,
                          LIME, PLASTER, SIDES, MAT, scene, pack_attributes)

scene.name = '中园山岛 · 雪香云蔚与待霜'
origin = v(0, 0, 0)
R = 1.59
APOTHEM = R * cos(pi / 6)
EDGE = 2.63
WEST = [v(x, 0, z) for x, z in ((-1.47, 1.23), (1.47, 1.23),
                                 (1.47, -1.23), (-1.47, -1.23))]
EAST = [v(R * sin(i*pi/3), 0, R * cos(i*pi/3)) for i in range(6)]


def turned(m, base, profile, band, count=20, smooth=True, offset=0):
    """Revolve a stepped section around a vertical post or roof finial."""
    last = None
    for j, (h, radius) in enumerate(profile):
        ring = []
        for i in range(count):
            angle = offset + i * 2 * pi / count
            p = base + v(sin(angle)*radius, h, cos(angle)*radius)
            ring.append(m.vertex(p, uv(band, i/count, j/(len(profile)-1))))
        if last is None:
            m.face(ring[::-1])
        else:
            m.join(last + last[:1], ring + ring[:1], smooth)
        last = ring
    m.face(last)


def post(m, p, east):
    m.section('青石柱础')
    turned(m, p, [(0, .16), (.039, .16), (.052, .149), (.068, .143)],
           PLASTER, 8, False, pi/8)
    turned(m, p, [(.064, .129), (.075, .138), (.084, .14), (.094, .132),
                  (.116, .122), (.137, .124), (.148, .133), (.16, .13),
                  (.17, .112)], PLASTER)
    m.section('梭柱与抱箍')
    r = .088 if east else .101
    top = 2.81 if east else 2.91
    turned(m, p, [(.166, r+.007), (.204, r+.007), (.225, r), (1.5, r-.002),
                  (2.39, r-.006), (2.52, r-.003), (top, r)], TIMBER, 24)
    for y in (.197, 2.426 if east else 2.476):
        turned(m, p, [(y, r+.003), (y+.006, r+.011), (y+.019, r+.011),
                      (y+.026, r+.003)], WOOD)


class Bay:
    """In-plane coordinates follow one face of the post ring. Positive
    distance is outwards. The two open faces deliberately have no threshold.
    """
    def __init__(self, m, start, end, east):
        self.m = m
        self.east = east
        self.t = (end - start).normalized()
        self.n = self.t.cross(UP)
        self.c = (start + end) * .5
        self.half = (end - start).length * .5

    def at(self, x, y, d=0):
        return self.c + self.t * x + UP * y + self.n * d

    def box(self, x, y, d, w, h, depth, band=TIMBER):
        self.m.beam([self.at(x-w/2, y, d), self.at(x+w/2, y, d)],
                    depth/2, h/2, band)

    def carving(self, points, depth, width, band=TIMBER, rounded=0):
        self.m.beam([self.at(*p) for p in points], width*.5, depth*.5,
                    band, rounded, orient=self.n)

    def beam_frame(self):
        m, h = self.m, self.half
        y = 2.49 if self.east else 2.54
        m.section('额枋与承檩')
        for lift, height, depth, strip in [
                (-.141, .042, .086, TIMBER), (.029, .031, .112, WOOD),
                (.145, .208, .161, TIMBER), (.254, .025, .189, WOOD),
                (.306, .082, .2, TIMBER)]:
            self.box(0, y+lift, 0, 2*h+.009, height, depth, strip)
        for w, lift in [(.24, .152), (.304, .214), (.388, .272), (.476, .319)]:
            self.box(-h, y+lift, 0, w, .056, .214)
        # Pierced apron in two patterns, lozenges under the hexagonal eaves
        # and a succession of interlocked key frets under the straight bays.
        m.section('菱纹挂落' if self.east else '回纹挂落')
        n = round((h*2-.155)/.176)
        pitch = (h*2-.155)/n
        for j in range(n):
            x = (j-(n-1)*.5)*pitch
            self.box(x-pitch*.5, y-.052, 0, .019, .138, .054)
            if self.east:
                a = pitch/2-.007
                self.carving([(x-a,y-.052),(x,y+.012),(x+a,y-.052),
                              (x,y-.119),(x-a,y-.052)],.038,.016,WOOD)
            else:
                self.box(x-.021,y-.084,0,pitch-.039,.016,.046,WOOD)
                self.box(x+.021,y-.019,0,pitch-.039,.016,.046,WOOD)
                self.box(x-pitch*.5+.042,y-.041,0,.017,.055,.046,WOOD)
                self.box(x+pitch*.5-.042,y-.064,0,.017,.055,.046,WOOD)
        # Open scroll spandrels. Each is cut into a stepped heel and a
        # continuous S-shaped edge, with a smaller returned curl inside.
        m.section('透雕雀替')
        for s in SIDES:
            length = .336 if self.east else .44
            def point(x, drop):
                return s*(h-.075-length*x), y-.157-drop
            self.carving([point(0,.294),point(.18,.294),point(.18,.204),
                          point(.303,.204),point(.303,.121),point(.62,.121),
                          point(.62,.057),point(.86,.057),point(.86,-.004)],.049,.025)
            self.carving([point(i/15, .325*(1-i/15)**2-.012*sin(pi*i/5))
                          for i in range(16)], .061, .024, WOOD)
            self.carving([point(.08,.211),point(.08,.073),point(.31,.073),
                          point(.31,.034),point(.198,.034)],.043,.019)
            self.carving([point(.48,.111),point(.48,0)],.043,.019)

    def seat(self):
        m, h = self.m, self.half
        length = h*2-.17
        m.section('坐槛与承脚')
        for dx, ht, depth in [(-.168,.432,.114),(-.035,.433,.146),(.098,.432,.114)]:
            self.box(0, ht, dx, length, .061, depth, WOOD)
        for d in [-.175, .108]:
            self.box(0,.378,d,length-.032,.063,.065)
            self.box(0,.345,d,length-.045,.016,.058,WOOD)
        legs = [-h+.245,h-.245]
        if not self.east:
            legs.append(0)
        for x in legs:
            self.box(x,.046,-.035,.145,.092,.264,PLASTER)
            self.box(x,.207,-.035,.099,.24,.216)
            self.box(x,.33,-.035,.153,.058,.303)
        # Low guard rail leaves the full hillside view open at eye level.
        m.section('靠栏与方胜纹')
        for height, size, depth, d in [(.489,.058,.057,.085),(.722,.046,.068,.103),
                                       (.775,.061,.089,.106)]:
            self.box(0,height,d,length+.056,size,depth)
        n = 4 if self.east else round(length/.404)
        pitch = (length-.074)/n
        for j in range(n+1):
            x = (j-n/2)*pitch
            self.box(x,.61,.094,.032,.241,.047)
            if j == n:
                continue
            a = pitch*.5
            k = x+a
            if self.east:
                self.carving([(x,.61,.092),(k,.515,.088),(x+pitch,.61,.092),
                              (k,.709,.101),(x,.61,.092)], .038,.024,WOOD)
            else:
                self.box(k,.61,.094,.027,.209,.044,WOOD)
                for sign in SIDES:
                    self.box(k+sign*.5*a,.61,.094,a,.027,.044,WOOD)
        for s in SIDES:
            self.box(s*(h-.121),.774,.053,.085,.07,.184)

    def tablet(self):
        """Blank paint face at d=.188. The glyph plane sits 6 mm clear."""
        w, y = (1.075, 2.49) if self.east else (1.40, 2.54)
        self.m.section('匾框')
        self.box(0,y,.123,w+.15,.484,.102)
        for s in SIDES:
            self.box(0,y+s*.212,.178,w+.132,.053,.04,WOOD)
            self.box(s*(w*.5+.041),y,.178,.049,.387,.04,WOOD)
            self.box(0,y+s*.184,.188,w+.043,.011,.012)
            self.box(s*(w*.5+.015),y,.188,.011,.357,.012)
            self.box(s*w*.32,y+.186,.067,.063,.231,.09)
        self.m.section('髹漆匾心')
        self.box(0,y,.18,w+.034,.37,.016,PLASTER)


def eave_end(m, p, direction):
    """End grain trim and low relief plum blossom on the exposed hip timber."""
    n = direction.normalized()
    t = UP.cross(n)
    m.section('老戗头 · 梅花纹')
    m.beam([p-.074*n, p+.033*n],.072,.062,TIMBER)
    m.beam([p+.025*n,p+.047*n],.061,.054,WOOD)
    def point(angle,radius):
        return p+.048*n + radius*(t*cos(angle)+UP*sin(angle))
    petals = [point(i*pi/20, .028+.012*sin(i*pi/4)) for i in range(41)]
    m.beam(petals,.0045,.0055,TIMBER,orient=n)
    m.beam([p+.046*n,p+.058*n],.009,.009,TIMBER,8)


def west_roof(m):
    # An 88 cm drip overhang from each column line, with the full-length
    # principal ridge running east to west above the face towards Yuanxiang.
    hip(m, 0, 0, 2.735, 4.70, 4.22, 1.31, .574, '雪香云蔚 · 单檐歇山')
    m.section('抬梁与脊檩')
    def roof_y(z):
        q = 1-abs(z)/2.11
        return 2.735+1.31*(.46*q+.54*q*q)
    for s in SIDES:
        x = 1.065*s
        m.beam([v(x,2.923,a*1.278) for a in SIDES],.079,.076,TIMBER)
        m.beam([v(x,3.286,a*.821) for a in SIDES],.065,.074,TIMBER)
        for a in SIDES:
            m.beam([v(x,y,.712*a) for y in [2.962,3.255]], .054,.056,WOOD)
            m.beam([v(x,2.982,.85*a),v(x,3.238,.49*a)],.036,.041,TIMBER)
            m.beam([v(x,3.352,.395*a),v(x,3.745,0)],.04,.041,TIMBER)
        m.beam([v(x,y,0) for y in [3.33,3.821]], .058,.058,TIMBER)
        for a in SIDES:
            p = v(s*1.47,2.84,a*1.23)
            m.beam([p, v(s*1.87,2.838,a*1.716), v(s*2.318,3.105,a*2.079)],
                   .066,.064,TIMBER)
            n = v(1.0105*s,0,.844*a).normalized()
            eave_end(m,v(2.35*s,3.148,2.11*a),n)
            # Fine tapered ornament above the otherwise flat-cut end of
            # each diagonal ridge. Its collar seats over the last tile.
            tip = v(2.35*s,3.309,2.11*a) + n*.15192
            m.section('戗梢与莲瓣')
            turned(m,tip,[(.419,.065),(.452,.07),(.469,.071),(.496,.057),
                          (.536,.049),(.552,.055),(.581,.032),(.622,.012)],RIDGE,10)
        m.section('山花内衬')
        for a in SIDES:
            def lining(u,r):
                z = a*u*1.242
                return v(s*1.149, 2.992+r*(roof_y(z)-3.086), z)
            m.surface(lining,10,1,WOOD,1.46,.86)
            m.beam([v(s*1.159,roof_y(k*.153)-.156,a*k*.153) for k in range(9)],
                   .043,.054,TIMBER)
        m.beam([v(s*1.158,3.021,a*1.202) for a in SIDES],.049,.055,TIMBER)
    for z in [-1.195,-.713,0,.713,1.195]:
        m.beam([v(s*1.195,roof_y(z)-.221,z) for s in SIDES],.07,.07,TIMBER,12)
    m.section('椽档')
    for i in range(-6,7):
        m.beam([v(i*.186,roof_y(j*.17)-.125,j*.17) for j in range(-7,8)],
               .025,.035,WOOD)


def east_roof(m, bays):
    for bay in bays:
        n, t = bay.n, bay.t
        def plane(u, r):
            s, q = 2*u-1, 1-r*.985
            p = (n*cos(pi/6) + t*(s*.5)) * (EDGE*q)
            p.y = 2.706+1.855*(.235*r+.765*r*r)+.628*abs(s)**4.05*q**4.6
            return p
        m.section('待霜 · 攒尖筒瓦与勾滴')
        roof_face(m,plane,EDGE,2.85,12,True,1.265,True)
        m.section('垂脊与嫩戗')
        path = [plane(1, j/16) for j in range(17)]
        radial = n*cos(pi/6)+t*.5
        def lifted(u):
            return path[0] + radial*(.216*u) + UP*(.103*u+.158*u*u)
        tail = [lifted(i/7) for i in range(7,0,-1)]
        m.beam(tail+path,.075,.064,RIDGE)
        m.beam([p+UP*.064 for p in tail+path],.085,.018,LIME)
        m.beam([p+UP*.105 for p in tail+path],.055,.036,RIDGE,8)
        m.beam([p-UP*.129 for p in path[:12]],.082,.067,TIMBER)
        m.beam([p-UP*.193 for p in path[:10]],.047,.012,WOOD)
        turned(m, lifted(1), [(-.045,.047),(.051,.064),(.091,.063),
                            (.132,.048),(.179,.044),(.201,.022),(.25,.009)],RIDGE,9)
        m.section('老戗与承椽')
        m.beam([radial*R+UP*2.769,path[5]-UP*.228,path[2]-UP*.198,
                path[0]-UP*.168],.066,.062,TIMBER)
        eave_end(m,path[0]-UP*.157,radial)
        m.beam([plane(i/28,.093)-UP*.177 for i in range(29)],.032,.03,TIMBER)
        # Concentric hexagonal purlins meet the exposed radial truss.
        m.section('六角井口与辐梁')
        m.beam([radial*R+UP*2.738,radial*1.12+UP*2.963,
                radial*.455+UP*3.148,UP*3.225],.057,.075,TIMBER)
        for radius,height,width in [(1.54,2.818,.079),(1.235,2.928,.061),
                                  (.939,3.032,.054),(.53,3.134,.044),
                                  (.337,3.166,.035)]:
            bay.box(0,height,(radius-R)*cos(pi/6),radius+.026,width*1.65,width*1.325)
        def coffer(u,r):
            return (n*cos(pi/6)+t*(u-.5))*(R-1.413*r) + UP*(2.866+.457*r)
        m.surface(coffer, 5, 3, WOOD, 1.18, .96)
        for i in range(1,6):
            m.beam([coffer(i/6,r)-UP*.032 for r in [0,1]], .018,.028,WOOD)
    turned(m, origin, [(3.068,.054),(3.108,.137),(3.122,.147),(3.172,.183),
                        (3.218,.197),(3.279,.185),(3.336,.21)],WOOD,12)
    m.section('六棱宝顶')
    turned(m,origin,[(4.48,.198),(4.606,.198),(4.655,.177),(4.68,.192),
                     (4.702,.192),(4.721,.139),(4.755,.094),(4.791,.085),
                     (4.809,.11),(4.858,.123),(4.927,.099),(4.985,.054),
                     (5.011,.061),(5.045,.021)],RIDGE,12,False)


def build(name, vertices, entrance, plaque):
    m = Model(name)
    east = name == 'daishuang'
    bays = []
    for i, a in enumerate(vertices):
        b = vertices[(i+1)%len(vertices)]
        post(m,a,east)
        bay = Bay(m,a,b,east)
        bays.append(bay)
        bay.beam_frame()
        if i != entrance:
            bay.seat()
        if i == plaque:
            bay.tablet()
    if east:
        east_roof(m,bays)
    else:
        west_roof(m)
    m.finish()
    obj = bpy.data.objects[name]
    mesh = obj.data
    assert mesh.validate() is False
    mask = mesh.color_attributes.new(name='木石本色',type='FLOAT_COLOR',domain='POINT')
    stone = set(m.sections['青石柱础']+m.sections['坐槛与承脚'])
    tablet = set(m.sections['髹漆匾心'])
    tint = []
    for i, (_, _, h) in enumerate(m.points):
        u = m.uv[2*i+1]
        color = (1.,1.,1.)
        if i in tablet:
            color = (.035,.061,.051) if east else (.054,.077,.059)
        elif i in stone and h < .175 and PLASTER[0] <= u <= PLASTER[1]:
            color = (.33,.396,.436)
        elif WOOD[0] <= u <= TIMBER[1]:
            color = (.835,.914,1.) if east else (.92,1.,1.)
        tint.extend((*color,1.))
    mask.data.foreach_set('color',tint)
    mesh.color_attributes.active_color = mask
    return obj


west = build('xuexiang',WEST,1,0)
east = build('daishuang',EAST,4,4)
nodes, links = MAT.node_tree.nodes, MAT.node_tree.links
tex = next(node for node in nodes if node.type == 'TEX_IMAGE')
mix = nodes.new('ShaderNodeMixRGB')
mix.blend_type = 'MULTIPLY'
mix.inputs[0].default_value = 1
mix.location = (-24,280)
vertex = nodes.new('ShaderNodeVertexColor')
vertex.layer_name = '木石本色'
vertex.location = (-372,44)
links.new(tex.outputs[0], mix.inputs[1])
links.new(vertex.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], nodes.get('Principled BSDF').inputs['Base Color'])
west.location.x = -3.14
east.location.x = 3.14
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_distance = 12
            area.spaces.active.region_3d.view_location = (0,0,2.2)
            area.spaces.active.shading.color_type = 'TEXTURE'
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
# Embed the atlas and vertex colour independently in the two draw calls.
links.new(tex.outputs[0], nodes.get('Principled BSDF').inputs['Base Color'])
west.location.x = east.location.x = 0
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', export_yup=True,
                          export_animations=False, export_vertex_color='ACTIVE',
                          export_image_format='JPEG', export_jpeg_quality=94,
                          export_materials='EXPORT', export_texcoords=True, export_normals=True)
pack_attributes(glb)
print('Packed glTF bytes:',glb.stat().st_size)
