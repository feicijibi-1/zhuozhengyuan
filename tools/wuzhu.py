"""Rebuild the Wu Zhu You Ju moon-gate pavilion at floor datum 0 in metres.

Run Blender -b --factory-startup --python tools/wuzhu.py. The pavilion is
independent of the paving and garden coordinates. Positive model Z is south
in Three, so the plaque and the paired inscriptions face west (-X).
The square plan, four apertures and the inscription text follow published
accounts. Dimensions here are a fitted reconstruction, not a measured survey.
"""
from pathlib import Path
from math import pi, sin, cos, tan, acos, sqrt
import sys
import tempfile

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
sys.dont_write_bytecode = True
import garden_roofs as r
from garden_roofs import Model, v, UP, SIDES, TIMBER, RIDGE, PLASTER

# Use the same detailed ridge, end-grain, pan tile and moulded end swatches
# as the five large roof models. Keep the dark and light timber strips apart.
scene = r.scene
scene.name = '梧竹幽居 · 四面月洞与攒尖'
old = r.MAT
r.MAT = r.atlas(True)
bpy.data.materials.remove(old)
r.WOOD = WOOD = (.417, .482)
r.LIME = (.834, .865)
model = Model('wuzhu', detailed=True)
POST = 1.93
WALL = 1.77
HALF = .09
SPRING = 1.17
RADIUS = 1.415
BORDER = RADIUS + .145
LINTEL = 2.824
PITCH = 2.79
EAVE = 3.286
RISE = 1.767
LIFT = .709
COLOURS = {}
SEAMS = []


def section(name, colour=(1., 1., 1.)):
    model.section(name)
    COLOURS[name] = colour


def lathe(origin, profile, band, segments=24, smooth=True, shaft=False):
    """Turned clay and stone. Keep the textile direction along the shaft."""
    last = None
    for i, (h, radius) in enumerate(profile):
        row = []
        for j in range(segments+1):
            angle = j*2*pi/segments
            point = origin + v(radius*cos(angle), h, -radius*sin(angle))
            if shaft:
                # The weathering shader reads U as the circumference and
                # derives long grain from height. Matching those coordinates
                # avoids projecting horizontal wood bands across the post.
                tc = (.09+j/segments, .753+.058*h/3.18)
            elif band == PLASTER:
                tc = (.06+h*.47, .754+.057*j/segments)
            else:
                tc = r.uv(band, j/segments, i/(len(profile)-1))
            row.append(model.vertex(point, tc))
        if last is not None:
            model.join(last, row, smooth)
        else:
            model.face(row[:-1][::-1])
        last = row
    model.face(last[:-1])


def column(x, z):
    p = v(x, 0, z)
    section('方磉 · 青石', (.235, .269, .294))
    for y, a, h in [(.028, .177, .028), (.066, .165, .011)]:
        model.beam([p+v(d*a, y, 0) for d in SIDES], a, h, PLASTER)
    section('鼓镜柱础', (.325, .353, .367))
    lathe(p, [(.068, .16), (.081, .175), (.103, .172), (.119, .153),
              (.13, .144), (.148, .141), (.159, .151), (.173, .157),
              (.201, .146), (.21, .133), (.216, .124)], PLASTER)
    section('朱漆檐柱', (.244, .029, .023))
    lathe(p, [(.209, .117), (.222, .131), (.254, .128), (.31, .122),
              (.60, .121), (1.49, .12), (2.43, .118), (2.78, .117),
              (2.925, .115), (3.131, .114)], PLASTER, 28, shaft=True)
    section('柱脚与柱头 · 退朱', (.128, .021, .015))
    lathe(p, [(.208, .123), (.213, .135), (.226, .136), (.23, .126)], PLASTER)
    lathe(p, [(2.744, .117), (2.756, .131), (2.796, .139),
              (2.80, .149), (2.819, .151), (2.847, .136)], PLASTER)


# A complete half-profile runs from the crown to the point where a true
# circle cuts the paving. Matching row indices give exact springing joints
# even though each successively larger stone border has a different chord.
DIVISIONS = 48
CORNER = .842


def ring(radius, k):
    t = abs(k)/(DIVISIONS/3)
    if t < 1:
        theta = t*CORNER
    elif t < 2:
        theta = CORNER+(t-1)*(pi/2-CORNER)
    else:
        theta = pi/2+(t-2)*(acos(-SPRING/radius)-pi/2)
    u = radius*sin(theta)*(1 if k >= 0 else -1)
    y = 0. if abs(k) == DIVISIONS else SPRING+radius*cos(theta)
    return u, y, theta


def field(u, y, depth, theta):
    sign = 1 if u >= 0 else -1
    if theta <= CORNER:
        return sign*depth*tan(theta)/tan(CORNER), LINTEL
    if theta <= pi/2:
        return sign*depth, SPRING+(LINTEL-SPRING)*tan(CORNER)/tan(theta)
    return sign*depth, y


class Side:
    def __init__(self, n):
        self.n = n
        self.t = UP.cross(n)

    def point(self, u, y, d):
        return self.t*u+UP*y+self.n*d

    def block(self, u, y, d, w, h, depth, band=TIMBER):
        line = [self.point(u+w*.5*j, y, d) for j in SIDES]
        model.beam(line, depth*.5, h*.5, band)

    def plaster(self, side):
        section('内外粉墙')
        depth = WALL+side*HALF
        last = None
        # Extra rows at the brick arch and corner give the return of light
        # near the reveal without repeating any of the arch polygons.
        for f in (0., .049, .207, .55, .92, 1.):
            row = []
            for k in range(-DIVISIONS, DIVISIONS+1):
                u, y, theta = ring(BORDER, k)
                x, h = field(u, y, depth, theta)
                u += (x-u)*f
                y += (h-y)*f
                tc = (1.25+u*.397+self.n.x*.077, .752+.061*y/LINTEL)
                row.append(model.vertex(self.point(u, y, depth), tc))
            if last is not None:
                if side > 0:
                    model.join(last, row)
                else:
                    model.join(row, last)
            last = row

    def stonework(self):
        # Radial shoulders are carved into the voussoirs. The deep reveal
        # is continuous across the thickness of the wall. Each joint darkens
        # into the same narrow bed in both front and back mouldings.
        shape = [(RADIUS, HALF-.009), (RADIUS+.009, HALF+.011),
                 (RADIUS+.022, HALF+.025), (RADIUS+.036, HALF+.025),
                 (RADIUS+.042, HALF+.019), (RADIUS+.103, HALF+.018),
                 (RADIUS+.115, HALF+.012), (RADIUS+.124, HALF+.017),
                 (RADIUS+.137, HALF+.017), (BORDER, HALF)]
        shape = [(radius, -offset) for radius, offset in shape[::-1]]+shape
        tint = (.171, .202, .216)
        for j in range(-DIVISIONS, DIVISIONS, 6):
            brightness = .95+.082*sin(2.1*j+.17*self.n.z-.71*self.n.x)
            section('月洞 · 细凿青石套 '+str(j), tuple(c*brightness for c in tint))
            last = None
            for radius, offset in shape:
                row = []
                for part in (0, .05, 1, 2, 3, 4, 5, 5.95, 6):
                    k = j+part
                    u, y, theta = ring(radius, k)
                    location = self.point(u, y, WALL+offset)
                    # A narrow mortar joint remains flush at the soffit.
                    tc = (3.2+(k+j*.43)*.021, .782+offset*.222)
                    row.append(model.vertex(location, tc))
                    if part in (0, 6):
                        SEAMS.append(row[-1])
                if last is not None:
                    model.join(last, row)
                last = row
        for side in SIDES:
            for sign in SIDES:
                section('青砖勒脚', (.19, .222, .235))
                last = None
                shape = [(0, .019), (.039, .018), (.05, .011),
                         (.152, .011), (.157, .019), (.17, .019), (.18, 0.)]
                for h, delta in shape:
                    face = WALL+side*(HALF+delta)
                    stop = sqrt(BORDER**2-(h-SPRING)**2)-.006
                    row = []
                    for i in range(5):
                        q = stop+(face-stop)*i/4
                        row.append(model.vertex(self.point(sign*q, h, face), (q, .751+h*.35)))
                    if last is not None:
                        if sign*side > 0:
                            model.join(last, row)
                        else:
                            model.join(row, last)
                    last = row
        
    def lintels(self):
        section('阑额与挑檐桁')
        self.block(0, 2.839, WALL, 3.82, .079, .241, WOOD)
        self.block(0, 2.944, 1.82, 3.846, .171, .286)
        self.block(0, 3.028, 1.83, 3.996, .044, .32, WOOD)
        self.block(0, 3.108, POST, 4.087, .154, .227)
        self.block(0, 3.19, POST, 4.052, .049, .268, WOOD)
        self.block(0, 3.236, POST, 4.003, .057, .185)
        section('额枋压线', (.911, .872, .86))
        for side in SIDES:
            self.block(0, 2.911, 1.82+side*.145, 3.655, .016, .017, WOOD)
            self.block(0, 3.077, POST+side*.117, 3.753, .016, .02, WOOD)
            self.block(0, 3.136, POST+side*.117, 3.753, .014, .02, WOOD)
        self.block(0, 3.043, 1.697, 3.475, .061, .128, WOOD)
        section('柱头承木')
        for sign in SIDES:
            if sign == 1:
                self.block(POST, 3.024, POST, .344, .11, .333)
                self.block(POST, 3.086, POST, .378, .08, .372, WOOD)
                self.block(POST, 3.233, POST, .417, .087, .417)
                self.block(POST, 3.299, POST, .452, .071, .452, WOOD)
            self.block(sign*1.54, 3.215, POST, .105, .16, .132)
            # Tapered timber brace and lower bead on either side of a post.
            for h, width, depth, band in [(0, .046, .084, TIMBER), (-.076, .022, .036, WOOD)]:
                pts = [self.point(sign*x, y+h, 1.973) for x,y in
                       [(1.804,2.879),(1.74,2.948),(1.627,3.012),(1.435,3.05)]]
                model.beam(pts, width, depth, band)

    def sign(self):
        # Face planes are supplied in JS so the same local inscription and
        # relief textures can be used across the garden. Keep the wooden
        # backs and wind-resistant cleats in the editable Blender object.
        section('髹漆匾托', (.234, .301, .342))
        self.block(0, 2.962, 1.984, 1.796, .484, .105)
        self.block(0, 2.962, 2.04, 1.744, .446, .022, WOOD)
        for sign in SIDES:
            self.block(sign*.58, 2.974, 1.929, .062, .431, .17)
            self.block(sign*.883, 2.962, 2.039, .029, .46, .022, WOOD)
            self.block(0, 2.962+sign*.231, 2.039, 1.766, .019, .022, WOOD)
            self.block(sign*POST, 1.525, 2.06, .196, 1.996, .062)
            self.block(sign*POST, 1.525, 2.093, .185, 1.967, .012, WOOD)
            for h in (.637, 2.413):
                self.block(sign*POST, h, 2.026, .16, .065, .072)

    def roof(self):
        n, t = self.n, self.t
        def shell(u, k):
            s = 2*u-1
            q = 1-k*.99
            y = EAVE+RISE*(.235*k+.765*k*k)+LIFT*abs(s)**4.12*q**4.6
            return (n+t*s)*(PITCH*q)+UP*y

        section('四角攒尖 · 筒瓦与勾头滴水')
        r.roof_face(model, shell, 2*PITCH, 3.42, steps=13, rafters=1.345, crown=True)
        section('翘角 · 老嫩戗与垂脊')
        edge = [shell(1, j/16) for j in range(17)]
        r.turned_corner(model, edge, .216)
        r.knee_brace(model, (n+t)*POST+UP*3.285, edge)
        # The rafter tails continue inwards under the four roof slopes.
        # Three closed purlin frames diminish toward the lantern-like crown.
        section('内檐顺水椽')
        courses = round(2*PITCH/.171)
        for j in range(1, courses, 2):
            # Outside rafters have their own cut tips. Meet them over the
            # plate beam and taper alternate courses into the second purlin.
            stop = .376 if j%4 == 1 else .794
            path = []
            for i in range(8):
                depth = 1.934+(stop-1.934)*i/7
                k = (1-depth/PITCH)/.99
                path.append(shell(j/courses,k)-UP*.138)
            model.beam(path, .026, .048, TIMBER)
        # Close the small wedge between the upper rail and the ceiling
        # boards with a dark, scribed soffit on each side of the square.
        section('檐口封檐板')
        for depth, inside in [(1.715,True),(1.797,False)]:
            def fascia(u, t):
                crown = shell(u, (1-depth/PITCH)/.99)
                return self.point((2*u-1)*depth, 3.37+(crown.y-.084-3.37)*t, depth)
            model.surface(fascia,24,1,TIMBER,1.4,.88,smooth=False,underside=inside)
        section('井字抹角梁架')
        for depth, width, height in [(1.928, .185, .165), (1.343, .128, .143),
                                     (.815, .115, .132), (.398, .128, .124)]:
            k = (1-depth/PITCH)/.99
            y = shell(.5,k).y-.146-height*.5
            self.block(0, y, depth, depth*2+.093, height, width)
            self.block(0, y-height*.5-.007, depth, depth*2+.072, .033, width*.77, WOOD)
            if depth < 1.8:
                for sign in SIDES:
                    a = self.point(sign*depth, y, depth)
                    b = (n+t*sign)*(depth+.37)
                    b.y = shell(.5, (1-(depth+.37)/PITCH)/.99).y-.226
                    model.beam([b,a], .054, .051, TIMBER)
        self.block(0, 3.252, 1.747, 3.64, .21, .087, WOOD)
        self.block(0, 3.373, 1.747, 3.676, .065, .122)
        for j in range(-4,5):
            self.block(j*.374, 3.255, 1.692, .028, .196, .025)
        section('抹角替木')
        a = self.point(1.195, 3.187, 1.759)
        b = self.point(1.759, 3.187, 1.195)
        model.beam([a, b], .093, .105)
        model.beam([a-UP*.107, b-UP*.107], .074, .017, WOOD)
        mid = (a+b)*.5
        model.beam([mid,mid+UP*.469], .079, .078, TIMBER, orient=n)
        for h in (.102, .411):
            model.beam([mid+UP*h+(b-a)*s*.215 for s in SIDES], .118, .052, WOOD)


def cap():
    base = v(0, EAVE+RISE+.046, 0)
    section('攒尖 · 灰陶宝顶')
    lathe(base, [(-.142,.172),(-.031,.232),(.038,.234),(.056,.199),
                 (.079,.191),(.088,.208),(.121,.21),(.132,.15),
                 (.167,.137),(.198,.151),(.216,.16),(.238,.145),
                 (.259,.091),(.292,.081),(.312,.116),(.334,.117),
                 (.351,.072),(.372,.067),(.398,.083),(.428,.091),
                 (.489,.085),(.543,.056),(.584,.013)], RIDGE, 20)
    section('顶心落榫')
    lathe(base, [(-.774,.072),(-.717,.122),(-.685,.116),(-.656,.084),
                 (-.634,.137),(-.588,.15),(-.572,.125),(-.465,.116),
                 (-.401,.17),(-.293,.174),(-.079,.124)], WOOD, 18)
    for axis in (v(1,0,0),v(0,0,1)):
        model.beam([base+axis*j*.458-UP*.677 for j in SIDES], .059, .066)


def assemble():
    for side in (v(-1,0,0),v(0,0,-1),v(1,0,0),v(0,0,1)):
        bay = Side(side)
        for j in SIDES:
            bay.plaster(j)
        bay.stonework()
        bay.lintels()
        if side.x == -1:
            bay.sign()
        bay.roof()
    for x in SIDES:
        for z in SIDES:
            column(x*POST, z*POST)
    cap()
    count = model.finish()
    obj = bpy.data.objects[model.name]
    mesh = obj.data
    mesh.name = '梧竹幽居 · 亭身、梁架、粉墙与月洞'
    assert not mesh.validate(verbose=True), 'Invalid pavilion mesh'
    assert min(p[2] for p in model.points) > -.00001
    # Roof joinery receives a short-range sixteen-direction visibility bake.
    # The wall receives its own subtle weathering along the plinth and eaves.
    atlas = r.contact_bake()
    attr = mesh.color_attributes.active_color
    tint = np.empty((len(model.points),4), np.float32)
    attr.data.foreach_get('color', tint.ravel())
    xyz = np.array(model.points)
    for name, indices in model.sections.items():
        if not indices:
            continue
        tint[indices,:3] *= COLOURS.get(name, (1.,1.,1.))
        if name == '内外粉墙':
            x,z,h = xyz[indices].T
            damp = np.clip(1-h/.55,0,1)**1.8
            eaves = np.clip((h-2.24)/.591,0,1)**1.65
            corner = np.clip((np.minimum(abs(x),abs(z))-1.56)*3.08,0,1)
            tone = 1.-.14*eaves-.116*corner-.22*damp
            tint[indices,:3] *= tone[:,None]*np.array([.985,1.,1.078])
        elif name == '朱漆檐柱':
            h = xyz[indices,2]
            tint[indices,:3] *= (1-.22*np.exp(-np.abs(h-.21)*8))[:,None]
    tint[SEAMS,:3] *= .448
    attr.data.foreach_set('color', np.clip(tint,0,1).ravel())
    print('WUZHU',count,'triangles, ground extents, top:',obj.dimensions[:],
          'door soffit',SPRING+RADIUS,'chord',2*sqrt(RADIUS**2-SPRING**2))
    return atlas


def save(atlas):
    blend = ROOT/'models'/'wuzhu.blend'
    glb = ROOT/'public'/'models'/'wuzhu.glb'
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                viewport = area.spaces.active
                viewport.region_3d.view_distance = 9.5
                viewport.region_3d.view_location = (0, 0, 2.464)
                viewport.shading.color_type = 'TEXTURE'
    bpy.context.view_layer.update()
    with tempfile.TemporaryDirectory(dir=blend.parent) as directory:
        source = Path(directory)/blend.name
        runtime = Path(directory)/glb.name
        prefs = bpy.context.preferences.filepaths
        previous = prefs.file_preview_type
        try:
            prefs.file_preview_type = 'NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(source), copy=True, compress=True)
        finally:
            prefs.file_preview_type = previous
        tree = r.MAT.node_tree
        tree.links.new(atlas.outputs[0], tree.nodes.get('Principled BSDF').inputs['Base Color'])
        bpy.ops.export_scene.gltf(filepath=str(runtime), export_format='GLB', export_yup=True,
                                  export_animations=False, export_texcoords=True,
                                  export_vertex_color='ACTIVE', export_image_format='JPEG',
                                  export_jpeg_quality=94, export_materials='EXPORT',
                                  export_normals=True)
        r.pack_attributes(runtime)
        r.compress_tiles(runtime)
        source.replace(blend)
        runtime.replace(glb)
    print('WUZHU exported bytes',glb.stat().st_size)


if __name__ == '__main__':
    save(assemble())
