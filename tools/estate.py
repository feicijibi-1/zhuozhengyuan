"""Blender 5, --background --factory-startup --python tools/estate.py.

Dimensioned families for the additions to the three gardens. The editable
plate keeps both viewing distances. The GLB stores each assembly at the
origin and carries its own column/bay schedule in node extras. Lengths in m.
"""
from pathlib import Path
from math import pi, cos, sin, hypot
import json
import struct
import sys
import tempfile
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import garden_roofs as g
from garden_roofs import (Model, v, UP, WOOD, TIMBER, RIDGE, LIME, PLASTER,
                          TILES, SIDES, scene)
import estate_craft as craft

BLEND = ROOT / 'models/estate.blend'
GLB = ROOT / 'public/models/estate.glb'
if '--' in sys.argv:
    args = sys.argv[sys.argv.index('--')+1:]
    if len(args)!=2 or args[0]!='--study' or not args[1].isalnum():
        raise ValueError('Expected --study and an alphanumeric study name')
    folder=ROOT/'screens'/('estateCraft'+args[1])
    folder.mkdir(exist_ok=True,parents=True)
    BLEND,GLB=folder/BLEND.name,folder/GLB.name
scene.name = '三园 · 厅榭亭阁与扇面轩'
# The importable roof library also serves the older two-stamp atlas.
# Request the eight-stamp version, including its dedicated end-grain strip.
unused = g.MAT
unused_image = next(n.image for n in unused.node_tree.nodes if n.type=='TEX_IMAGE')
g.MAT = g.atlas(True)
bpy.data.batch_remove(ids=(unused,unused_image))
old_uv = g.uv


def atlas_coord(band, u, t):
    if band == WOOD:
        return u, .417 + t*.065
    if band == LIME:
        return u, .832 + t*.032
    return old_uv(band, u, t)


g.uv = atlas_coord


class Assembly(Model):
    def __init__(self, key, far):
        super().__init__(key + ('_far' if far else ''), True)
        self.site = key
        self.far = far
        self.levels = []
        self.hooks = []
        self.stops,self.panes,self.reliefs,self.tints = [],[],[],[]
        self.theatre_leaf = 0

    def finish(self):
        n = super().finish()
        if not self.far:
            schedule = dict(levels=self.levels, hooks=self.hooks, stops=self.stops,
                            panes=self.panes, reliefs=self.reliefs)
            bpy.data.objects[self.name]['schedule'] = json.dumps(schedule, separators=(',', ':'))
        return n

    def pigment(self, start, tone):
        if tone and start<len(self.points):
            self.tints.append((start,len(self.points),tone))

    def colour(self):
        if not self.tints:
            return
        mesh=bpy.data.objects[self.name].data
        attr=mesh.color_attributes.active_color.data
        colour=np.empty((len(self.points),4),np.float32)
        attr.foreach_get('color',colour.reshape(-1))
        for i,j,c in self.tints:
            colour[i:j,:3] *= c
        attr.foreach_set('color',colour.reshape(-1))

    def plane(self, fn, width, run, steps=8, crown=False, curved=False):
        if not self.far:
            g.roof_face(self, fn, width, run, steps, rafters=1.24,
                        crown=crown, curved=curved)
            return
        # Distant viewers see the continuous ridges, the same pitch and
        # actually rounded fascia. Only the tiny rolls go to the atlas.
        rows = max(4, steps-2)
        cols = max(9, round(width*1.8))
        count = max(8, round(width/.171))
        self.surface(lambda u,t: fn(u,t) + UP*.017, cols, rows, TILES,
                     count/12, min(.984, run/5.92))
        self.surface(lambda u,t: fn(u,t) - UP*.108, cols, rows, WOOD,
                     width/1.58, underside=True)
        self.surface(lambda u,t: fn(u,0)+UP*(.027-.153*t), cols, 1, RIDGE, width*.46)
        self.beam([fn(i/cols,0)-UP*.136 for i in range(cols+1)], .038, .032)

    def hip_edge(self, seat, path, length=.20, climb_scale=1.0):
        if not self.far:
            g.turned_corner(self, path, length, climb_scale)
            g.knee_brace(self, seat, path)
            return
        toe = path[0]
        direction = toe-path[1]
        direction.y = 0
        direction.normalize()
        line = [toe+direction*length*1.45*t+UP*((.128*t+.217*t*t)*climb_scale)
                for t in (1.12,.74,.36)] + path
        self.beam([p+UP*.082 for p in line], .103, .085, RIDGE)
        self.beam([p+UP*.155 for p in line], .061, .019, LIME)
        self.beam([seat, toe-UP*.171], .078, .072)

    def grid(self, xy, bays, y, h, radius):
        """Order facade points left-to-right when seen from the exterior."""
        assert len(xy) == len(bays)
        self.levels.append(dict(base=y, height=h, radius=radius, points=xy, bays=bays))
        craft.facades(self,self.levels[-1])
        self.section('上层 · 檐枋' if y else '柱头 · 檐枋')
        for j,(x,z) in enumerate(xy):
            xx,zz = xy[(j+1) % len(xy)]
            ux,uz = xx-x,zz-z
            a = hypot(ux,uz)
            ux,uz = ux/a,uz/a
            def at(t,dy,out=0):
                return v(x+ux*t-uz*out, y+h+dy, z+uz*t+ux*out)
            self.beam([at(t,.076) for t in (-.042,a+.042)], .109,.086)
            self.beam([at(t,.184) for t in (-.029,a+.029)], .132,.028,WOOD)
            if self.far:
                continue
            self.beam([at(t,.222) for t in (0,a)], .147,.016)
            # Graduated bearing pads and an upward-curved outrigger. Each
            # arm is a separate mortise on a real post of this precise grid.
            self.beam([at(0,.013,-.15),at(0,.034,.26)], .075,.043)
            self.beam([at(0,.08,-.14),at(0,.089,.383)], .086,.044,WOOD)
            self.beam([at(0,.149,-.102),at(0,.13,.447)], .071,.033)
            if a>2.28:
                for t in (.31,a-.31):
                    self.beam([at(t,.056,-.101),at(t,.081,.206)],.07,.062)
            self.beam([at(t,.041,.107) for t in (.09,a-.09)],.014,.016,WOOD)

    def hook(self, x, z, h, dx, dz, scale):
        """The pendant point exported here is the centre of its silk shade."""
        self.section('灯担与铜钩')
        base = v(x,h+.09,z)
        end = base+v(dx,-.025,dz)
        self.beam([base-v(dx,0,dz)*.24,end+v(dx,0,dz)*.29],.046,.048)
        point = end-UP*(.59*scale)
        self.beam([end+UP*.031,point+UP*(.342*scale)],.012,.012,TIMBER,6)
        self.hooks.append([round(q,6) for q in (*point,scale)])


def ring(w,d,n,returns):
    front = [-.5,-.307,-.115,.115,.307] if n==5 else [-.5,-.173,.173]
    side = [-.5] if returns==1 else [-.5,-.18,.18]
    return ([(w*q,d/2) for q in front]+[(w/2,-d*q) for q in side] +
            [(-w*q,-d/2) for q in front]+[(-w/2,d*q) for q in side])


def rect_frame(m,w,d,y,h,n,style):
    upper = y>0
    # The water-facing round light needs a single clear view. Carry the
    # returns on the four corner posts and deeper tie beams in facades().
    returns=1 if m.site=='furong' else 3
    bays = []
    for face in range(4):
        count = returns if face%2 else n
        for i in range(count):
            mid = i==count//2
            if upper:
                bays.append('upper')
            elif mid:
                bays.append('front' if not face else 'open')
            elif style=='terrace':
                bays.append('bench' if face in (0,2) else 'side')
            elif style=='loft' and face==0:
                bays.append('bench')
            elif face%2:
                bays.append('wall')
            else:
                bays.append('screen')
    points = ring(w,d,n,returns)
    m.grid(points, bays, y, h, .103 if upper else .126 if w>10 else .115)
    top = y+h
    for s in SIDES:
        if upper or style=='terrace':
            ends = [1]
        else:
            ends = SIDES
        for side in ends:
            m.hook(w*.245*s,d*.5*side,top,0,.418*side,.72 if upper else .86)
    m.section('梁架 · 穿枋与望板')
    # The upper boards close the ridge cavity. Below, passing ties meet
    # each pair of interior posts and carry a second set of narrow purlins.
    m.surface(lambda u,t:v(w*(u-.5),top+.123,d*(.5-t)),
              8,5,WOOD,w*.66,.9,underside=True)
    if m.far:
        return
    for x,_ in points[1:n]:
        m.beam([v(x,top-.005,z*d*.505) for z in SIDES],.083,.108)
        m.beam([v(x,top-.122,z*d*.49) for z in SIDES],.066,.016,WOOD)
    for i in range(-5,6):
        m.beam([v(x*w*.5,top+.067,i*d/12) for x in SIDES],.034,.054)
    for s in SIDES:
        # Short tenons and paired sloping braces at the inner gallery.
        for x,_ in points[1:n]:
            m.beam([v(x,top-.39,s*(d/2-.077)),v(x,top-.092,s*(d/2-.52))],.043,.047)
            m.beam([v(x,top-.263,s*(d/2-.07)),v(x,top-.251,s*(d/2-.36))],.025,.032,WOOD)


def hipped(m, w,d, h, over, rise, kick, rounded=False, skirt=None):
    """Hip and gable, or a shallow apron meeting the second-storey sill."""
    a,b = w/2+over,d/2+over
    base = h+.115
    half = skirt[0]/2 if skirt else a-min(b*.51,a*.435)
    joint = (1-skirt[1]/(2*b)) if skirt else .394
    def level(t):
        ratio = t/joint if skirt else t
        lift = .432*ratio+.568*ratio**2
        if rounded:
            lift = (.46*ratio+.54*ratio**2-.11*ratio**14)/.89
        return base+rise*lift
    def lift(q,t):
        return kick*(.208*q**4+.498*q**8+.294*q**16)*max(0,1-t/joint)**1.79
    def span(t):
        return half+(a-half)*max(0,1-t/joint)
    for s in SIDES:
        def face(u,t):
            q = u*2-1
            t = t*joint if skirt else t
            bend = max(0,1-t/joint)
            width = half+(a-half)*bend*(bend+(1-bend)*q**4)
            return v(s*q*width,level(t)+lift(q,t),s*b*(1-t))
        def side(u,t):
            q = u*2-1
            return v(s*span(t*joint),level(t*joint)+lift(q,t*joint),-s*q*b*(1-t*joint))
        m.section('腰檐 · 小青瓦' if skirt else '歇山 · 小青瓦')
        m.plane(face,2*a,b*joint if skirt else b,5 if skirt else 10,curved=rounded)
        m.plane(side,2*b,a-half,5)
        m.section('斜脊 · 发戗')
        for i in [0,1]:
            path = [side(i,k/8) for k in range(9)]
            seat = v(s*w/2,h+.172,s*(1-2*i)*d/2)
            m.hip_edge(seat,path,.148 if skirt else .207)
        if skirt:
            continue
        m.section('山花 · 博风板')
        for sign in SIDES:
            def edge(t):
                return v(s*half,level(joint+t*(1-joint)),sign*b*(1-joint)*(1-t))
            m.surface(lambda u,t:v(s*(half-.122),level(joint)-.124+t*(edge(u).y-level(joint)+.045),edge(u).z),
                      10,1,PLASTER,smooth=False)
            verge = [edge(i/10) for i in range(11)]
            m.beam([p+UP*.039 for p in verge],.102,.071,RIDGE)
            m.beam([p+UP*.114 for p in verge],.065,.03,LIME,6)
            m.beam([p-UP*.102 for p in verge],.085,.079)
            if not m.far:
                g.roll_course(m,[p+UP*.131 for p in verge],.067,.048,RIDGE,.24,5)
                g.gable_cap(m,verge[0])
                for t in (.41,.71):
                    p = edge(t)
                    m.beam([v(s*(half-.113),y,p.z) for y in (level(joint)-.067,p.y-.098)],.041,.041)
        m.beam([v(s*(half-.088),level(joint)-.061,k*b*(1-joint)) for k in SIDES],.091,.068)
        m.beam([v(s*(half-.083),y,0) for y in (level(joint)-.088,level(1)-.083)],.061,.062)
    if not skirt:
        m.section('卷棚' if rounded else '正脊')
        if rounded:
            if not m.far:
                g.rolled_ridge(m,0,0,half,level,b,2*a)
        elif m.far:
            m.beam([v(s*half,level(1)+.094,0) for s in SIDES],.127,.119,RIDGE)
            for s in SIDES:
                m.beam([v(s*(half+t*.284),level(1)+.164+.289*t*t,0) for t in (0,.4,.8,1)],
                       .058,.045,RIDGE)
        else:
            g.sculpted_ridge(m,v(-half,level(1),0),v(half,level(1),0))


def hall(m, w,d, height, n, kind, rounded=False):
    rect_frame(m,w,d,0,height,n,kind)
    if kind=='loft':
        uw,ud,base = w-1.16,d-1.16,height+.885
        hipped(m,w,d,height,.987,.644,.38,skirt=(uw-.054,ud-.054))
        m.section('二楼 · 绕廊槛枋')
        for s in SIDES:
            for level,r,t in [(base-.18,.086,.181),(base-.078,.156,.045),(base-.014,.14,.035)]:
                m.beam([v(i*(uw*.5+.114),level,s*ud*.5) for i in SIDES],r,t)
                m.beam([v(s*uw*.5,level,i*ud*.5) for i in SIDES],r,t)
        m.surface(lambda u,t:v(uw*(u-.5),base,ud*(.5-t)),5,3,WOOD,uw*.6)
        rect_frame(m,uw,ud,base,2.845,3,'upper')
        hipped(m,uw,ud,base+2.845,1.014,1.939,.566,rounded)
    else:
        over = .982 if kind=='terrace' else 1.077
        hipped(m,w,d,height,over,d*.173+.911,.483 if kind=='terrace' else .552,rounded)


def pinnacle(m, count, drum=False):
    """Pointed roof with the tie beams, diaphragm and corner struts exposed.

    Turn the hexagon half a half-bay to leave both axial walks unobstructed.
    The double eave carries a separate, lit-through clerestory at Tianquan.
    """
    # Suzhou Classical Garden Construction Record, pp. 97 and 101.
    # Taying uses the documented 1.70 m bay. Tianquan keeps its octagonal
    # double eave and 3.40 m cornice but fits the project's 6 m platform.
    tower = m.site=='fucui'
    if tower:
        h,radius,outer=3.17,3.881,5.003
    elif count==8:
        h = 3.40 if drum else 3.57
        radius = 2.832 if drum else .85/sin(pi/8)
        outer = 3.896 if drum else 3.286
    else:
        h,radius,outer = 2.976,2.65,3.676
    stride = 2*pi/count
    def radial(i):
        angle = (i-.5)*stride+(pi/12 if count==6 else 0)
        return v(sin(angle),0,cos(angle))
    corners = [radial(i) for i in range(count)]
    def ring_at(r):
        return [(p.x*r,p.z*r) for p in corners]
    facets = ['front','bench','open','bench','open','bench','open','bench'] if count==8 else [
        'front','open','short','open','open','short']
    if tower:
        facets=['screen' if i%2 else label for i,label in enumerate(facets)]
    m.grid(ring_at(radius),facets,0,h,.116 if tower else .119 if drum else .107)
    # Taying's measured 1.70 m bay is narrow. Carry its pendants directly
    # over the two columns so that the fringes do not cover the inscription.
    offset=.5 if m.site=='taying' else .379
    for s in SIDES:
        a = (radial(0)+radial(1))*.5*radius+(radial(1)-radial(0))*radius*offset*s
        direction = radial(.5)*(.467 if count==8 else .328)
        m.hook(a.x,a.z,h,direction.x,direction.z,.692)

    def crown(y, span, plate, inner, height, sweep, horn=.209, climb_scale=1.0):
        for i in range(count):
            left,right = radial(i),radial(i+1)
            size = span*(right-left).length
            def patch(u,t):
                q = 2*u-1
                r = span*(1-t)+inner*t
                level = y+.121+height*(.391*t+.609*t*t)
                toe = sweep*(.236*q**4+.764*q**10)*(1-t)**(3 if inner>.3 else 5)
                return left.lerp(right,u)*r+UP*(level+toe)
            m.section('攒尖 · 曲面瓦垄')
            m.plane(patch,size,(span-inner)*cos(pi/count),8,crown=inner<.2)
            m.section('冲出 · 起翘')
            m.hip_edge(left*plate+UP*(y+.166),[patch(0,j/10) for j in range(11)],horn,climb_scale)
            if not m.far:
                # Paired radial tie, lower ring purlin and merlon at a post.
                m.beam([left*pr+UP*(y+up) for pr,up in [
                    (plate+.12,.12),(plate*.65,.157),(plate*.41,.32),(.09,.448)]],.069,.084)
                m.beam([a*plate*.66+UP*(y+.189) for a in (left,right)],.076,.066)
                m.beam([a*plate*.64+UP*(y+.288) for a in (left,right)],.047,.035,WOOD)
        if inner<.2:
            m.section('攒尖 · 陶宝顶')
            base = UP*(y+.121+height)
            m.beam([base-UP*.222,base+UP*.044],.186,.186,RIDGE,10)
            g.ceramic_finial(m,base+UP*.041)
    if tower:
        # The octagonal upper room has a full window storey, quite separate
        # from the narrow ventilating drum of Tianquan in the eastern garden.
        r=2.813
        base=h+.882
        top=base+2.592
        crown(h,outer,radius,r-.076,.598,.220,.215,.44)
        m.section('浮翠阁 · 平座与八方楼板')
        for i,p in enumerate(corners):
            q=radial(i+1)
            for level,width,dy,band in [(base-.191,.11,.136,TIMBER),
                                       (base-.097,.16,.039,WOOD),(base-.043,.15,.022,TIMBER)]:
                m.beam([a*r+UP*level for a in (p,q)],width,dy,band)
        for y in (base,base-.124):
            cap=[m.vertex(p*r+UP*y,g.uv(WOOD,1.53+p.x*1.48,.5+p.z*.46)) for p in corners]
            m.face(cap if y==base else cap[::-1])
        m.grid(ring_at(r),['upper']*8,base,top-base,.101)
        crown(top,4.082,r,.051,2.334,.345,.225,.48)
    elif drum:
        r = 1.51
        crown(h,outer,radius,r-.054,.956,.340)
        y0 = h+1.056
        top = y0+.674
        m.section('重檐 · 八角透窗')
        for i,p in enumerate(corners):
            q = radial(i+1)
            m.beam([p*r+UP*level for level in [y0-.181,top+.21]],.087,.087,TIMBER,10)
            for level in (y0,y0+.083,top-.048,top,top+.129):
                m.beam([a*r+UP*level for a in (p,q)],.079,.04)
            n = 4 if m.far else 8
            for j in range(1,n):
                m.beam([p.lerp(q,j/n)*r+UP*level for level in [y0+.077,top-.046]],.021,.026)
        crown(top,2.623,r,.063,1.737,.370)
    else:
        sweep=.455 if m.site=='taying' else .520
        crown(h,outer,radius,.061,2.148 if count==8 else 2.09,sweep)


def fan_screen(m,z,w,h):
    """A real through-cut fan aperture. A paired stone mould wraps both
    reveals and the plaster returns around the radial edges at each end."""
    m.section('扇窗 · 粉壁与灰边')
    depth = .097
    def at(q,r,side):
        a = q*.356
        return v(sin(a)*r,cos(a)*r-.276,z+side*depth)
    inner,outer = 1.401,2.431
    n = 16 if m.far else 28
    def corner(q,p):
        return at(q,inner+(outer-inner)*p,1)
    for side in SIDES:
        def panel(a,b,rows=1):
            m.surface(lambda u,t:a(u).lerp(b(u),t), rows,1,PLASTER,1.89,.78,smooth=False,
                      underside=side<0)
        def here(x,y):
            return v(x,y,z+side*depth)
        # Infill above and below each arc follows its actual edge. The
        # remaining wall on each side is a wedge, not a transparent texture.
        low = lambda u:at(u*2-1,inner,side)
        high = lambda u:at(u*2-1,outer,side)
        panel(lambda u:here(low(u).x,0),low,n)
        panel(high,lambda u:here(high(u).x,h),n)
        for q in SIDES:
            x0,x1 = corner(q,0).x,corner(q,1).x
            def stripe(t):
                return at(q,inner+t*(outer-inner),side)
            panel(lambda u:here(x0*(1-u)+x1*u,0),stripe)
            panel(lambda u:here(x1*(1-u)+q*w*.5*u,0),lambda u:here(x1*(1-u)+q*w*.5*u,h))
        # The arcs and the two raking jambs have common mitred corners.
        # Offsetting the sweep angle preserves the width of the side bead.
        def profile(offset,d):
            loop=[]
            for direction,r in [(1,inner-offset),(-1,outer+offset)]:
                for k in range(n+1):
                    angle=direction*(2*k/n-1)*(.356+offset/r)
                    loop.append(v(sin(angle)*r,cos(angle)*r-.276,z+side*d))
            return loop+[loop[0]]
        mould=[(-.047,.063),(-.047,.136),(-.037,.145),(.037,.145),(.047,.136),(.047,.063)]
        if m.far:
            mould=[(-.046,.093),(-.046,.141),(.046,.141),(.046,.093)]
        def sweep(path,band):
            prev=None
            for a,d in path:
                ring=profile(a,d)
                if prev:
                    m.surface(lambda u,t:prev[round((2*n+2)*u)].lerp(ring[round((2*n+2)*u)],t),
                              2*n+2,1,band,2.871,.332,smooth=False,underside=side<0)
                prev=ring
        sweep(mould,RIDGE)
        if not m.far:
            sweep([(-.016,.144),(-.011,.155),(.012,.155),(.018,.144)],LIME)
    for r in (inner,outer):
        m.surface(lambda u,t:at(u*2-1,r,t*2-1),n,1,RIDGE,1.3)
    for q in SIDES:
        m.surface(lambda u,t:at(q,inner+u*(outer-inner),t*2-1),1,1,RIDGE)
    m.beam([v(q*w/2,.129,z) for q in SIDES],.128,.128,RIDGE)
    m.beam([v(q*w/2,.274,z) for q in SIDES],.14,.026,LIME)


def folded_fan(m):
    """The ridge is an arc. The two field widths differ and the tiles,
    purlins and rafters follow the changing radius instead of a scaled box."""
    # The measured 4.60 m spread is preserved. Compared with the recorded
    # 2.30 m eave we allow for the accessible route under the lowered sign.
    h,origin = 2.715,-3.07
    spread,inside,outside = .541,2.024,4.473
    def arc(t,r,y=0):
        return v(sin(t)*r,y,origin+cos(t)*r)
    cols = [arc(t*spread,outside) for t in [-1,-1/3,1/3,1]]
    cols.extend(arc(t*spread,inside) for t in [1,-1])
    m.grid([(p.x,p.z) for p in cols],['bench','front','bench','open','fanwall','open'],0,h,.108)
    fan_screen(m,cols[-1].z,2*cols[-2].x,h-.212)
    craft.fan_table(m)
    for s in SIDES:
        t = spread*.695*s
        a = cols[0 if s<0 else 3].lerp(cols[1 if s<0 else 2],.459)
        m.hook(a.x,a.z,h,.339*sin(t),.339*cos(t),.634)
    front,back,mid = 5.306,1.346,3.246
    def spread_at(r):
        # Offset the whole radial edge, retaining a sheltered return over
        # the short rear wall without flaring the far corners too broadly.
        return spread+.628/r
    def slope(r):
        t = 1-abs(r-mid)/((front-mid) if r>mid else (mid-back))
        return h+.119+1.139*(.557*t+.551*t*t-.108*t**13)
    def pos(q,r):
        kick = (.17*q**4+.83*q**8)*(.39 if r>mid else .207)*abs((r-mid)/2.06)**2.4
        return arc(q*spread_at(r),r,slope(r)+kick)
    m.section('折扇 · 辐射瓦垄')
    for sign,r in [(1,front),(-1,back)]:
        m.plane(lambda u,t:pos((2*u-1)*sign,r*(1-t)+mid*t),2*r*spread_at(r),
                abs(r-mid),9,curved=True)
    m.section('扇骨 · 博风板与卷棚')
    for s in SIDES:
        def edge(u):
            return pos(s,back+(front-back)*u)
        line = [edge(i/20) for i in range(21)]
        m.beam([p+UP*.047 for p in line],.101,.079,RIDGE)
        m.beam([p+UP*.139 for p in line],.064,.022,LIME)
        m.beam([p-UP*.097 for p in line],.073,.07)
        if not m.far:
            g.roll_course(m,[p+UP*.121 for p in line],.074,.066,RIDGE,.227,6)
        def infill(u,t):
            r = back+(front-back)*u
            return arc(s*(spread+.47/r),r,h+.061+(edge(u).y-h-.146)*t)
        m.surface(infill,20,1,PLASTER,smooth=False)
        m.beam([infill(i/20,0) for i in range(21)],.075,.071)
        for u in (.24,.37,.5,.63,.76):
            m.beam([infill(u,t) for t in (0,1)],.038,.04)
        for r in (inside,outside):
            start = arc(s*spread,r,h+.129)
            m.beam([start,arc(s*spread_at(r),r,h+.113)],.073,.057)
    m.beam([pos(i/16-1,mid)+UP*.044 for i in range(33)],.087,.078,RIDGE,7)
    m.section('扇面轩 · 弧枋与辐射梁架')
    for r in (inside,inside+.55,mid,outside-.548,outside):
        m.beam([arc((i/12-1)*spread_at(r),r,h+.161) for i in range(25)],.066,.054)
    for i in range(-6,7):
        t = spread*i/6
        m.beam([arc(t,r,h+.073) for r in (inside-.32,outside+.128)],.038,.047,WOOD)


def crabapple(m):
    """Large and small bay under a flush gable, not a symmetric hall.
    Suzhou Classical Garden Construction Record, p. 34, fig. 1-17."""
    a,b,h=3.01,2.26,3.15
    points=[(-a,b),(.938,b),(a,b),(a,.793),(a,-.793),(a,-b),
            (.938,-b),(-a,-b),(-a,-.793),(-a,.793)]
    bays=['front','screen','wall','open','wall','screen','open','wall','open','wall']
    m.grid(points,bays,0,h,.111)
    for x in (-2.302,.231):
        m.hook(x,b,h,0,.427,.713)
    m.section('海棠春坞 · 硬山与山墙')
    eave=b+.782
    half=a+.053
    rise=1.501
    def level(t):
        return h+.102+rise*t*(.558+.442*t)
    for s in SIDES:
        m.plane(lambda u,t:v(s*half*(u*2-1),level(t),s*eave*(1-t)),2*half,eave,8)
        for sign in SIDES:
            def wall(u,t):
                return v(sign*(a+.015),h-.096+t*(level(u)-h+.009),s*eave*(1-u))
            m.surface(wall,10,1,PLASTER,smooth=False)
            for shift,width,up,dh,tile in [(.094,.09,.036,.045,RIDGE),(.05,.086,.12,.052,RIDGE),
                                           (.06,.087,.083,.018,LIME)]:
                m.beam([v(sign*(a+shift),level(j/10)+up,s*eave*(1-j/10)) for j in range(11)],width,dh,tile)
            m.beam([v(sign*(a+.112),level(j/10)-.093,s*eave*(1-j/10)) for j in range(11)],
                   .046,.089,PLASTER)
        m.beam([v(a*s,h-.077,k*eave) for k in SIDES],.138,.076,TIMBER)
        m.beam([v(k*a,h+.069,s*b) for k in SIDES],.134,.089,TIMBER)
    m.beam([v(k*(a+.212),level(1)+.077,0) for k in SIDES],.121,.093,RIDGE)
    m.beam([v(k*(a+.186),level(1)+.176,0) for k in SIDES],.114,.016,LIME)
    m.beam([v(k*(a+.192),level(1)+.21,0) for k in SIDES],.089,.044,RIDGE,7)
    m.surface(lambda u,t:v(a*(2*u-1),h+.084,b*(1-2*t)),8,4,WOOD,3.98,underside=True)
    if not m.far:
        for x in (-2.13,-1.04,.043,.938,1.907):
            m.beam([v(x,h-.011,b*s) for s in SIDES],.062,.089)
        for i in range(-3,4):
            m.beam([v(a*s,h+.033,b*i/4) for s in SIDES],.043,.047)


FAMILIES = {
    'lanxue':lambda m:hall(m,12.18,7.31,3.726,3,'hall'),
    'shuxiang':lambda m:hall(m,13.04,8.04,3.56,5,'hall'),
    'linglong':lambda m:hall(m,11.04,7.04,3.368,5,'hall',True),
    'liuting':lambda m:hall(m,8.66,5.813,3.21,3,'hall'),
    'furong':lambda m:hall(m,6.40,5.35,3.30,3,'terrace',True),
    'tingyu':lambda m:hall(m,8.26,4.762,3.20,3,'terrace',True),
    'canglang':lambda m:hall(m,9.12,5.12,3.094,3,'terrace',True),
    'haitang':crabapple,
    'daoying':lambda m:hall(m,9.04,7.04,3.069,3,'loft'),
    'fucui':lambda m:pinnacle(m,8),
    'taying':lambda m:pinnacle(m,8),
    'yiliang':lambda m:pinnacle(m,6),
    'tianquan':lambda m:pinnacle(m,8,True),
    'fan':folded_fan,
}


def compact_vertices(file):
    """Keep true metre-space coordinates and byte-sized contact factors.

    Suppress sub-0.1 mm float noise that otherwise costs several megabytes
    when entropy coding these swept parts. The editable model stays exact.
    The next pass, pack_attributes, removes gaps between the buffer views.
    """
    raw = bytearray(file.read_bytes())
    old = struct.unpack_from('<I',raw,12)[0]
    doc = json.loads(raw[20:20+old])
    data = memoryview(raw)[28+old:]
    visited = set()
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            for key in ('COLOR_0','POSITION'):
                ref = prim['attributes'][key]
                if ref in visited:
                    continue
                visited.add(ref)
                attr = doc['accessors'][ref]
                view = doc['bufferViews'][attr['bufferView']]
                at = view.get('byteOffset',0)
                n = attr['count']
                if attr.get('byteOffset',0):
                    continue
                if key=='POSITION' and attr['componentType']==5126 and view['byteLength']==n*12:
                    xyz = np.frombuffer(data,dtype='<f4',offset=at,count=n*3).reshape(n,3)
                    xyz[:] = np.rint(xyz*8192)/8192
                    attr.update(min=xyz.min(axis=0).tolist(),max=xyz.max(axis=0).tolist())
                elif (key=='COLOR_0' and attr['componentType']==5123 and attr['type']=='VEC4'
                      and attr.get('normalized') and view['byteLength']==n*8):
                    colour = np.frombuffer(data,dtype='<u2',offset=at,count=n*4)
                    data[at:at+n*4] = ((colour.astype(np.uint32)+128)//257).astype('u1').tobytes()
                    attr['componentType'] = 5121
                    view.update(byteLength=n*4,byteStride=4)
    head = json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode('utf8')
    head += b' '*((-len(head))%4)
    file.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(head)+len(data),len(head),b'JSON')+
                     head+raw[20+old:])


def export():
    layout = {}
    for far in (False, True):
        for i,(key,build) in enumerate(FAMILIES.items()):
            model = Assembly(key,far)
            build(model)
            model.finish()
            layout[model.name] = ((i%4-1.5)*18,(i//4-1.5)*14+(62 if far else 0),0)
    atlas = g.contact_bake()
    for roof in g.ROOFS.values():
        roof.colour()
    for obj in scene.objects:
        obj.location = layout[obj.name]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_distance = 54
                space.region_3d.view_location = (0,6,2)
                space.shading.color_type = 'TEXTURE'
    bpy.context.view_layer.update()
    with tempfile.TemporaryDirectory(dir=BLEND.parent) as temp:
        source = Path(temp)/BLEND.name
        model = Path(temp)/GLB.name
        bpy.context.preferences.filepaths.file_preview_type = 'NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(source),copy=True,compress=True)
        for obj in scene.objects:
            obj.location = (0,0,0)
        bpy.context.view_layer.update()
        tree = g.MAT.node_tree
        tree.links.new(atlas.outputs[0],tree.nodes.get('Principled BSDF').inputs['Base Color'])
        bpy.ops.export_scene.gltf(filepath=str(model),export_format='GLB',export_yup=True,
                                   export_extras=True,export_animations=False,export_normals=True,
                                   export_texcoords=True,export_vertex_color='ACTIVE',
                                   export_image_format='JPEG',export_jpeg_quality=94,
                                   export_materials='EXPORT')
        compact_vertices(model)
        g.pack_attributes(model)
        g.compress_tiles(model)
        source.replace(BLEND)
        model.replace(GLB)
    print('Estate mesh library bytes',GLB.stat().st_size)


if __name__=='__main__':
    export()
