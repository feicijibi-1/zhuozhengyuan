"""荷风四面亭 · Blender 5 background build, in metres. Coordinates are
(east, height, south) before conversion. The column circle of the existing
garden fixes the scale. Elevations are visual estimates, not survey data.

Rebuild: blender -b --factory-startup --python tools/hefeng.py
For an isolated study append -- hf15modelA to write under screens/hf15modelA/.
Reference views (2018 / 2020) for the grey fascia, key-fret valance, cap,
stone table, railing and proportions of lettering within the central bay:
  https://k.sina.cn/article_2692101993_a076376900100cgoc.html
  https://cj.sina.com.cn/articles/view/7453483002/1bc431ffa001011op0
"""
from pathlib import Path
import sys
import re
from math import cos, sin, pi, sqrt
import numpy as np
import bpy

ROOT = next(p for p in Path(__file__).resolve().parents if (p/'tools/garden_roofs.py').is_file())


def output_paths():
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if args:
        if len(args)!=1 or not re.fullmatch('hf15[A-Za-z0-9_-]+',args[0]):
            raise ValueError("Expected one study name starting with hf15")
        stage=ROOT/'screens'/args[0]
        stage.mkdir(exist_ok=False,parents=True)
        return stage/'hefeng.blend',stage/'hefeng.glb'
    return ROOT/'models/hefeng.blend',ROOT/'public/models/hefeng.glb'


BLEND,GLB=output_paths()
sys.path.insert(0, str(ROOT / 'tools'))
sys.dont_write_bytecode = True
from garden_roofs import (Model, TILES, v, UP, TIMBER, RIDGE,
                          LIME, PLASTER, scene, uv, pack_attributes)

scene.name = '荷风四面亭 · 攒尖与吴王靠'
R = 2.37
A = R * cos(pi/6)
EDGE = 3.92
PANS = 22
SIDES = (-1,1)
origin = v(0,0,0)
wood = Model('LiangJia')
seats = Model('WuWangKao')
roof = Model('LiuJiao')
stone = Model('ShiZhuo')
lamp = Model('GongDeng')
sign = Model('BaoZhuLian')
# These strips of the plaster atlas are tinted after mesh assembly.
WOOD = (.417,.50)
POST = (.516,.548)
GREY = (.767,.810)
JADE = (.753,.808)
RED = (.761,.804)
BRASS = (.756,.806)
clay = {}


def sweep(model, path, side, profile, band=TIMBER, slope=False, smooth=True, closed=True):
    """Sweep a moulding with one fixed cross-axis. Path entries are positions
    or (position, width_scale, height_scale). The non-rotating section works
    for upturned tips as well as the nearly level ends of the eaves."""
    poses=[(r,1,1) if not isinstance(r,tuple) else r for r in path]
    high=(poses[-1][0]-poses[0][0]).cross(side).dot(UP)
    rate=.44
    if band==LIME:
        length=sum((b[0]-a[0]).length for a,b in zip(poses,poses[1:]))
        rate=min(.44,.96/length)
    reverse=high<0
    last=None
    distance=0.
    for k,(p,w,h) in enumerate(poses):
        a=poses[max(0,k-1)][0]
        b=poses[min(k+1,len(poses)-1)][0]
        plane=(b-a).cross(side).normalized() if slope else UP
        if slope and reverse:
            plane=-plane
        distance+=(p-a).length
        row=[model.vertex(p+side*(w*x)+plane*(h*y),uv(band,distance*rate,j/len(profile)))
             for j,(x,y) in enumerate(profile)]
        if reverse:
            row.reverse()
        if last is None:
            if closed:
                model.face(row[::-1])
        else:
            model.join(last+last[:1],row+row[:1],smooth)
        last=row
    if closed:
        model.face(last)


def eased(r,h,cut):
    """A planed arris, small enough to preserve the rectangular section."""
    return [(-r+cut,-h),(r-cut,-h),(r,-h+cut),(r,h-cut),
            (r-cut,h),(-r+cut,h),(-r,h-cut),(-r,-h+cut)]


def roof_cover(face,index):
    """Set the cover rolls and pans on a common cone. The first courses
    are individually lapped where the leading edge can be seen from below.
    Farther up, the same course spacing continues in the textured surface."""
    roof.section('小青瓦 · 筒瓦与仰瓦')
    run=24
    steps=[(0,0.)]
    for k in (1,2,3,4,6,8,10,13,16,19,22,24):
        if k<4:
            steps.extend([((k-.11)/run,0.),((k-.16)/run,.014)])
        steps.append((k/run,.011 if k<4 else 0.))
    last=None
    for r,lift in steps:
        row=[]
        for j in range(4*PANS+1):
            u=j/(4*PANS)
            roll=(.053,.012,-.004,.012)[j%4]
            uneven=sin((j//4+index*PANS)*1.72)
            h=(roll*(1+.036*uneven)+.003*uneven+lift)*(1-r)
            p=face(u,r)+UP*h
            row.append(roof.vertex(p,uv(TILES,j/48,r*run/32)))
        if last:
            roof.join(last,row,True)
        last=row
    # The sheltered soffit is continuous behind the rafter heels.
    roof.section('望板')
    roof.surface(lambda u,r:face(1-u,r)-UP*.095,18,12,WOOD,EDGE/1.84,.992)


def hip_frame(face,radial):
    """Both planes meet at the same hip. Carry the curved, tapered ridge
    almost vertically into its plain capped return, without a separate spire."""
    across=UP.cross(radial)
    run=[face(1,1-j/22) for j in range(23)]
    corner=run[-1]
    def fin(u):
        reach=.461*u-.091*u*u-.081*u*u*u
        height=.452*u+.226*u*u
        return corner+radial*reach+UP*height
    tip=[(fin(k/13),1-.652*(k/13)**1.4,1-.711*(k/13)**1.23) for k in range(1,14)]
    ridge=[(p,1,1) for p in run]+tip
    roof.section('垂脊 · 双道瓦线与嫩戗')
    sweep(roof,ridge,across,[(-.093,-.068),(.093,-.068),(.107,.022),(.091,.093),
                            (-.091,.093),(-.107,.022)],RIDGE,True)
    sweep(roof,ridge,across,[(-.102,.062),(.102,.062),(.112,.083),(.107,.101),
                            (-.107,.101),(-.112,.083)],LIME,True)
    sweep(roof,ridge,across,[(-.076,.093),(.076,.093),(.09,.138),(.073,.159),
                            (-.073,.159),(-.09,.138)],RIDGE,True)
    sweep(roof,ridge,across,[(-.054,.149),(.054,.149),(.066,.169),(.061,.195),
                            (.031,.213),(-.031,.213),(-.061,.195),(-.066,.169)],LIME,True,True)
    # Short, narrow cap at the end, following the tangent of the last bed.
    end=fin(1)
    tangent=(end-fin(.965)).normalized()
    cap=[(end+tangent*d,w,w) for d,w in [(-.061,.91),(-.012,.88),(-.006,1.05),(.009,1.01),(.023,.79)]]
    sweep(roof,cap,across,[(-.042,-.026),(.042,-.026),(.056,-.01),(.053,.053),
                          (.025,.077),(-.033,.077),(-.054,.055),(-.052,-.01)],RIDGE,True)
    wood.section('老戗 · 角梁与檐头')
    # A solid hip rafter and a deep supporting cantilever connect through
    # the stepped bearing block over each column. Nothing floats under the tip.
    run=[face(1,.48-.48*j/18) for j in range(19)]
    sweep(wood,run,across,[(-.095,-.286),(.095,-.286),(.101,-.267),(.047,-.078),
                          (-.047,-.078),(-.101,-.267)],TIMBER)
    upper=[(p-UP*.29,1,1) for p in run]
    sweep(wood,upper,across,eased(.082,.025,.008),WOOD)
    low=[radial*(R-.032)+UP*3.382]+[face(1,k/30)-UP*(.348+.102*k/9) for k in range(9,-1,-1)]
    sweep(wood,[(p,1-j*.052,1-j*.04) for j,p in enumerate(low)],across,
          eased(.113,.109,.011),TIMBER)
    # The grey tip sleeve overlaps both the fascia and the lower bed.
    roof.section('灰檐 · 戗头包口')
    end=corner-UP*.116
    cap=[(end+radial*d+UP*(.64*d),w,w) for d,w in [(-.108,.81),(.015,.95),(.049,1),(.074,.90)]]
    sweep(roof,cap,across,eased(.132,.142,.021),RIDGE)
    wood.section('戗头端木')
    inner=corner-UP*.269
    for left,right,w,h in [(-.076,.028,.116,.086),(.024,.047,.104,.078),(.043,.056,.093,.059)]:
        sweep(wood,[inner+radial*d for d in (left,right)],across,eased(w,h,.007),TIMBER)


def pressed(p,u,h,tint,drip=False):
    """Grey-fired clay at the eave, kept in the wet tile material range."""
    if drip:
        tc=(.347+.101*(u-.36)/.265,.912+.072*(h-.485)/.336)
    else:
        tc=(.117+.087*(u-.48)/.32,.912+.072*(h-.5)/.44)
    k=roof.vertex(p,tc)
    clay[k]=(.217*tint,.241*tint,.264*tint)
    return k


def rim(a,b):
    roof.join(a+a[:1], b+b[:1], True)


def roundel(p,n,t,seed):
    # Turned lip, recessed face and eight shallow petals. The small
    # differences in projection and rotation keep the line hand-set.
    scale = 1+.039*sin(seed*12.43)
    lift = .0043*cos(seed*4.28)
    p=p+UP*(.0021*sin(2.351*seed))
    tint = .62+.14*sin(seed*1.79)
    last = None
    for j,(radius,depth,shade) in enumerate([
            (.052,-.025,.42),(.053,.124,.76),(.046,.132,1.36),
            (.039,.123,.43),(.032,.132,1.32),(.012,.124,.51)]):
        ring = []
        for k in range(16):
            a = k*pi/8+.087*sin(seed)
            r = (.019 if j==4 and k%2 else radius)*scale
            d = depth-(.006 if j==4 and k%2 else 0)
            x,y = cos(a),sin(a)
            ring.append(pressed(p+n*(d+lift)+(t*x+UP*y)*r+UP*.012,
                                .48+5.7*x*r,.5+8*y*r,shade*tint))
        if last:
            rim(last,ring)
        last = ring
    center = pressed(p+n*(.136+lift)+UP*.012,.48,.5,1.62*tint)
    for j in range(16):
        roof.face((last[j],last[(j+1)%16],center),True)


def drip(face,u,n,seed):
    # A concave head spans two roll ends. Sampling the actual eave at
    # each point makes even the end pieces follow the rising wing.
    outline = [(-.087,.012),(-.078,-.05),(-.058,-.087),(-.023,-.111),
               (0,-.146),(.022,-.111),(.056,-.087),(.078,-.052),
               (.087,.012),(0,-.022)]
    tint = 1.12+.16*cos(seed*3.81)
    drift=.0057*sin(seed*2.12)
    last = None
    for s,d,shade in [(1,.006,.48),(1,.11,.91),(.81,.12,1.24),(.66,.112,.66)]:
        loop = []
        for x,y in outline:
            wing=(u<.04 and x<0) or (u>.96 and x>0)
            x_shoulder=x*s*(.43 if wing else 1)
            p=face(u+x_shoulder/EDGE,0)+n*(d-.129*y+drift)+UP*((y+.062)*s-.066+drift*.76)
            loop.append(pressed(p,.36+x*s*3,.76+((y+.062)*s-.062)*4.1,tint*shade,True))
        if last:
            rim(last,loop)
        last=loop
    tip=pressed(face(u,0)+n*(.129+drift)-UP*(.068-drift*.76),.36,.49,1.08*tint,True)
    for j in range(len(last)):
        roof.face((last[j],last[(j+1)%len(last)],tip),True)


def flying_rafter(face,u,n,t):
    """Follow the transverse pitch at both shoulders. Vertical cuts along
    a steep corner otherwise leave daylight between the wood and the boards."""
    last=None
    path=[(.468,.0,.11),(.363,.0,.112),(.273,.0,.118),(.175,.0,.127),
          (.085,.0,.141),(.039,.0,.145),
          (.0,-.064,.141),(.0,-.057,.135)]
    for j,(r,inset,h) in enumerate(path):
        half=.037*(1-.65*r)
        if j==len(path)-1:
            half-=.006
        ring=[]
        for k,(x,y) in enumerate(eased(half,h*.5,.006)):
            p=face(u+x/((1-.982*r)*EDGE),r)+n*inset+UP*(y-.078-h*.5)
            ring.append(wood.vertex(p,uv(WOOD,.09*j,k/8)))
        if last:
            wood.join(last+last[:1],ring+ring[:1],True)
        else:
            wood.face(ring[::-1])
        last=ring
    wood.face(last)


def eave(face,n,t,index):
    """Moulded drip heads stand proud of the continuous grey fascia."""
    count=PANS
    roof.section('灰檐 · 封檐板与线脚')
    line=[face(.5-.5*cos(j*pi/36),0) for j in range(37)]
    sweep(roof,line,n,[(-.081,-.206),(-.048,-.216),(-.004,-.212),(.017,-.19),
                      (.017,-.02),(-.032,.014),(-.081,.001)],RIDGE)
    sweep(roof,line,n,[(-.068,-.231),(-.027,-.231),(-.009,-.222),(-.009,-.207),
                      (-.019,-.199),(-.068,-.203)],LIME)
    sweep(roof,line,n,[(-.009,-.191),(.017,-.192),(.024,-.185),(.024,-.18),
                      (.017,-.175),(-.009,-.174)],LIME)
    roof.section('莲花纹瓦当')
    for j in range(1,count):
        roundel(face(j/count,0),n,t,j+count*index)
    roof.section('垂尖滴水')
    for j in range(count):
        drip(face,(j+.5)/count,n,j+count*index)
    wood.section('翼角椽与飞椽')
    for j in range(1,count):
        flying_rafter(face,j/count,n,t)
    wood.section('檐下枋与连檐')
    for r,y,w,h in [(.075,.227,.036,.031),(.279,.23,.066,.058),(.413,.22,.082,.074)]:
        count=24 if r<.1 else 16 if r<.35 else 12
        p=[face(.5-.5*cos(j*pi/count),r)-UP*y for j in range(count+1)]
        sweep(wood,p,n,eased(w,h,.006),TIMBER)
        if r>.1:
            sweep(wood,[q-UP*(h+.007) for q in p],n,eased(w*.67,.014,.005),WOOD)


def lathe(model, base, profile, band, sides=16, smooth=False, angle=0):
    last = None
    for j,(y,r) in enumerate(profile):
        row = []
        for k in range(sides):
            a=angle+k*2*pi/sides
            p=base+v(r*sin(a),y,r*cos(a))
            row.append(model.vertex(p,uv(band,k/sides,j/(len(profile)-1))))
        if last is None:
            model.face(row[::-1])
        else:
            model.join(last+[last[0]],row+[row[0]],smooth)
        last=row
    model.face(last)


def wall_plate(n,t,d,h,profile,band=TIMBER,segments=4):
    """A mitred hexagon. Every profile vertex is cut to its own radius,
    so the six runs meet without a squared-off beam sticking through a post."""
    last=None
    for k in range(segments+1):
        row=[]
        q=(.5-k/segments)/cos(pi/6)
        for j,(x,y) in enumerate(profile):
            p=(n+t*q)*(d+x)+UP*(h+y)
            row.append(wood.vertex(p,uv(band,k/segments*d*.43,j/len(profile))))
        if last:
            wood.join(last+last[:1],row+row[:1],True)
        last=row


def upright(p,i):
    stone.section('柱础 · 素鼓磉')
    # The largest radius remains the .19 m registered by the walker.
    lathe(stone,p,[(0,.178),(.008,.187),(.024,.19),(.045,.187),(.064,.184),
                   (.09,.172),(.12,.153),(.13,.139),(.139,.137),(.147,.143),
                   (.163,.145),(.171,.136),(.176,.119)],GREY,28,True)
    wood.section('圆柱 · 柱脚与卷杀')
    last=None
    for h,r in [(.175,.109),(.184,.116),(.196,.117),(.206,.113),(.266,.113),
                (.437,.112),(.594,.112),(1.03,.111),(1.46,.11),(2.174,.109),
                (2.592,.108),(2.818,.108),(3.034,.111),(3.23,.113),(3.517,.105)]:
        row=[]
        for k in range(29):
            a=k*pi/14
            # Keep U around the post. The weather shader also uses it to
            # unwrap the vertical grain on this part of the atlas.
            u=k/28+.127*i
            point=p+v(sin(a)*r,h,cos(a)*r)
            row.append(wood.vertex(point,uv(POST,u,(h-.16)/3.4)))
        if last:
            wood.join(last,row,True)
        else:
            wood.face(row[-2::-1])
        last=row
    wood.face(last[:-1])


def valance(at,n):
    """Rectangular open fretwork below the eave plate. Six broad repeats
    continue into stepped spandrels, leaving the central passage open."""
    wood.section('透雕挂落 · 回纹')
    width=R-.187
    pitch=width/6
    def member(x1,h1,x2,h2,w=.025,depth=.046,band=TIMBER):
        p,q=at(x1,h1),at(x2,h2)
        along=(q-p).normalized()
        route=[p-along*w*.5,q+along*w*.5]
        if (p-q).length>.45:
            route[1:1]=[p.lerp(q,k/4) for k in range(1,4)]
        sweep(wood,route,n,eased(depth*.5,w*.5,.0021),band,True)
    for y,d,b in [(2.939,.069,TIMBER),(2.70,.066,WOOD)]:
        member(-width*.5,y,width*.5,y,.035,d,b)
    for k in range(6):
        x=(k-3)*pitch
        # The crossing pieces are let into deeper horizontal rails.
        for a,b,c in [(0.,2.938,2.787),(.29,2.70,2.86),(.71,2.86,2.786),(.89,2.786,2.7)]:
            member(x+pitch*a,b,x+pitch*a,c,.026,.047)
        for a,b,y in [(0,.29,2.786),(.29,.71,2.861),(.71,1,2.786)]:
            member(x+pitch*a,y,x+pitch*b,y,.025,.052,TIMBER)
    for s in SIDES:
        def rail(a,b,y):
            member(s*(width*.5-a),y,s*(width*.5-b),y,.027,.053,TIMBER)
        def stile(a,hi,lo):
            member(s*(width*.5-a),hi,s*(width*.5-a),lo,.026,.048)
        for a,b,y in [(0,.597,2.568),(.233,.48,2.622),(0,.398,2.499),(0,.261,2.405)]:
            rail(a,b,y)
        for a,hi,lo in [(.593,2.7,2.568),(.48,2.622,2.568),(.233,2.7,2.622),
                        (.106,2.7,2.568),(.398,2.568,2.499),(.261,2.499,2.405),
                        (.112,2.499,2.405)]:
            stile(a,hi,lo)
        member(s*width*.5,2.938,s*width*.5,2.405,.04,.071)


def frame(n,t,at,box):
    wood.section('额枋与檐檩')
    for h,d,w,r,band in [(3.123,.0,.094,.155,TIMBER),(2.977,.0,.106,.023,WOOD),
                         (3.285,.0,.126,.028,WOOD),(3.348,.0,.104,.044,TIMBER),
                         (3.411,.0,.132,.032,WOOD),(3.701,.0,.126,.066,TIMBER)]:
        wall_plate(n,t,A+d,h,eased(w,r,.007),band)
    # Inset end panels between the column blocks terminate against a fillet.
    for s in SIDES:
        for y in (3.036,3.23):
            box(wood,0,y,s*.098,R-.32,.016,.015,WOOD)
        box(wood,0,3.246,s*.097,R-.32,.006,.011)
        for x in SIDES:
            box(wood,x*(R/2-.168),3.132,s*.097,.017,.192,.014,WOOD)
    # Recessed closure below the higher eave purlin. Its short blocks pick
    # up the diagonal rafters and carry them into the head of the column.
    wall_plate(n,t,A-.06,3.583,eased(.04,.158,.004),TIMBER)
    wood.section('柱头托木 · 出跳')
    corner=at(-R/2,0)
    radial=corner.normalized()
    across=UP.cross(radial)
    for y,d,w,r,l in [(3.256,.018,.132,.042,.178),(3.365,.045,.158,.081,.207),
                      (3.438,.065,.193,.021,.233),(3.502,.084,.21,.048,.264),
                      (3.557,.094,.235,.02,.286),(3.615,.096,.263,.047,.31)]:
        path=[corner+UP*y+radial*(d+j*l) for j in SIDES]
        sweep(wood,path,across,eased(w,r,.008),WOOD if r<.025 else TIMBER)
    valance(at,n)


def ceiling(n,t):
    """Shallow boarded underside. The six ribs rise from the column heads
    into a collar around the central pendant. No false view through the roof."""
    wood.section('井口天花 · 六道抹角梁')
    def point(a,r):
        return (n*cos(pi/6)+t*a)*r+UP*(3.476+.248*(R-r))
    # Boards close into all the rebated girts. Reverse the span so their
    # normal faces downwards at the person standing inside the pavilion.
    wood.surface(lambda u,f:point(.5-u,R-f*(R-.053)),10,8,WOOD,1.24,.953)
    radial=n*cos(pi/6)+t*.5
    across=UP.cross(radial)
    for offset,w,h,c,band in [(.078,.09,.092,.012,TIMBER),(.164,.061,.015,.006,WOOD),
                               (.189,.047,.012,.005,TIMBER)]:
        path=[(point(.5,r)-UP*offset,.61+.39*r/R,1) for r in (R,.94,.51,.228)]
        sweep(wood,path,across,eased(w,h,c),band,True)
    wood.section('井口天花 · 圈梁与托档')
    for r,h,w in [(2.09,.076,.073),(1.463,.058,.056),(.884,.051,.049),(.467,.046,.042)]:
        y=point(0,r).y-h*.83
        wall_plate(n,t,r*cos(pi/6),y,eased(w,h,.009))
        wall_plate(n,t,r*cos(pi/6),y-h-.005,eased(w*.62,.013,.005),WOOD)
    for q in [-.34,-.17,0,.17,.34]:
        path=[point(q,r)-UP*.021 for r in (2.322,1.46,.934,.466)]
        sweep(wood,path,UP.cross((n*.866+t*q).normalized()),eased(.02,.031,.005),WOOD,True)
    # Short stepped bearing blocks above the ribs on the outer two runs.
    for r,y,w in [(2.087,.147,.10),(1.465,.121,.081),(.887,.104,.057)]:
        p=point(.5,r)-UP*y
        sweep(wood,[p-radial*w,p+radial*w],across,eased(w+.021,.033,.007),TIMBER)


def boards(at,box,n):
    # On the two straight-through approaches the tablet occupies a little
    # over half a bay. The lower ends of the couplets clear the Wu-wang-kao.
    sign.section('横匾 · 荷风四面')
    box(wood,0,3.143,.151,1.272,.437,.089)
    box(sign,0,3.143,.20,1.23,.401,.036,JADE)
    for s in SIDES:
        box(wood,0,3.143+s*.21,.198,1.268,.018,.037)
        box(wood,s*.623,3.143,.198,.017,.408,.038)
    sign.section('弧面抱柱联')
    for s in SIDES:
        def pnt(u,r):
            return at(s*R/2+(u-.5)*.212,1.109+1.661*r,.146-.045*(2*u-1)**2)
        sign.surface(pnt,14,1,JADE,.23,1)
        sign.surface(lambda u,r:pnt(1-u,r)-n*.037,14,1,JADE,.23,1)
        for k in [0,1]:
            sign.surface(lambda u,r:pnt(k,r)-n*.037*u,1,1,JADE)
            sign.surface(lambda u,r:pnt(u,k)-n*.037*r,14,1,JADE)
            wood.beam([pnt(k,.0)-n*.007,pnt(k,1)-n*.007],.008,.007,TIMBER,6)
            wood.beam([pnt(j/14,k) for j in range(15)],.009,.009,TIMBER,6)
            box(wood,s*R/2,1.229+k*1.407,.103,.088,.039,.034)


def pendant():
    """Use the existing octagonal paper source in exactly the old position.
    Fine red stiles, small beads and cut-silk pendants cast real shadows."""
    lamp.section('天花收口与吊杆')
    lathe(lamp,origin,[(3.774,.157),(3.793,.16),(3.815,.185),(3.846,.191),
                      (3.866,.224),(3.907,.263),(3.932,.285),(3.955,.292),
                      (3.972,.31),(4.077,.312)],TIMBER,12)
    lathe(lamp,origin,[(3.764,.109),(3.772,.166),(3.788,.166)],WOOD,12)
    lathe(lamp,origin,[(2.935,.021),(3.266,.019)],TIMBER,10,True)
    lathe(lamp,origin,[(3.245,.025),(3.253,.03),(3.268,.027),(3.281,.018),
                      (3.732,.016),(3.756,.039),(3.777,.082)],TIMBER,10,True)
    lamp.section('宫灯 · 八棱朱漆攒框')
    lathe(lamp,origin,[(2.807,.227),(2.822,.252),(2.839,.25),(2.851,.235),
                      (2.872,.235),(2.887,.254),(2.902,.251),(2.919,.212),
                      (2.947,.161),(2.964,.102),(2.979,.071),(2.988,.045)],RED,8)
    lathe(lamp,origin,[(2.19,.09),(2.205,.137),(2.219,.219),(2.229,.249),
                      (2.246,.251),(2.26,.233),(2.276,.234),(2.284,.248),
                      (2.301,.252),(2.319,.227)],RED,8)
    for h in (2.254,2.861):
        lathe(lamp,origin,[(h-.005,.239),(h+.005,.239)],TIMBER,8)
    for k in range(8):
        p=v(sin(k*pi/4),0,cos(k*pi/4))
        tangent=UP.cross(p)
        lamp.beam([p*.222+UP*2.292,p*.222+UP*2.826],.013,.014,RED,orient=p)
        for side in SIDES:
            stile=tangent*(.015*side)+p*.219
            lamp.beam([stile+UP*2.307,stile+UP*2.814],.003,.005,TIMBER,orient=p)
        for h in (2.32,2.80):
            lathe(lamp,p*.222,[(h-.015,.021),(h-.009,.025),(h+.01,.024),(h+.016,.02)],RED,8)
    lamp.section('宫灯 · 红丝短穗')
    for k in range(8):
        p=v(sin(k*pi/4),0,cos(k*pi/4))*.22
        lathe(lamp,p,[(2.023,.008),(2.033,.011),(2.117,.009),(2.158,.006),
                      (2.17,.014),(2.181,.014),(2.193,.005),(2.245,.005)],RED,7,True)
    lathe(lamp,origin,[(2.132,.009),(2.147,.022),(2.164,.025),(2.177,.018),
                      (2.19,.038),(2.208,.039)],BRASS,12,True)
    for k in range(9):
        p=v(sin(k*pi/4.5),0,cos(k*pi/4.5))
        lamp.beam([p*.006+UP*2.138,p*.014+UP*2.102,p*.021+UP*(1.932+.013*sin(5*k))],
                  .007,.007,RED,5,orient=p)


def seating(i,n,t,at):
    """One real mitre at the back corner, one short stop against the entry
    post. The curved stiles emerge from a bottom rail and meet a broad armrest.
    All depths remain within the original 56 cm collision strip."""
    opening=-1 if i in (1,4) else 1

    def seat_run(model,h,d,profile,stop,band,steps=8):
        last=None
        for k in range(steps+1):
            row=[]
            for j,(dx,dy) in enumerate(profile):
                # Positive depths extend from the seat out towards the water.
                depth=d+dx
                # Tuck the far end inside the shared post's registered circle.
                at_mitre=(opening==-1 and k==0) or (opening==1 and k==steps)
                if at_mitre and depth>0:
                    depth*=.63
                limit=R*.5+depth/sqrt(3)
                first=R*.5-stop if opening==1 else limit
                end=-R*.5+stop if opening==-1 else -limit
                x=first+(end-first)*k/steps
                p=at(x,h+dy,depth)
                row.append(model.vertex(p,uv(band,.6*(x+1.45)+.089*i,j/len(profile))))
            if last is None:
                if opening==1:
                    model.face(row[::-1])
            else:
                model.join(last+last[:1],row+row[:1],True)
            last=row
        if opening==-1:
            model.face(last)

    seats.section('粉墙坐槛 · 坐板与压条')
    stone.section('槛墙下脚石')
    seat_run(stone,.027,-.006,eased(.184,.027,.005),.149,GREY)
    seat_run(seats,.216,-.008,eased(.169,.168,.005),.139,PLASTER)
    seat_run(seats,.401,-.054,eased(.222,.026,.005),.101,TIMBER)
    seat_run(seats,.415,-.055,eased(.239,.019,.006),.094,TIMBER)
    # Two longitudinal planks with eased front edges and a close central seam.
    for d,r in [(-.175,.118),(.057,.112)]:
        seat_run(seats,.449,d,eased(r,.021,.005),.088,WOOD)
    seat_run(seats,.487,.048,eased(.041,.024,.005),.085,TIMBER)
    seat_run(seats,.516,.048,eased(.035,.009,.004),.087,WOOD)
    seats.section('吴王靠 · 弧形背档')
    for j in range(11):
        x=(j-5)*.19
        path=[]
        for k in range(10):
            u=k/9
            depth=.051+.138*u-.024*sin(pi*u)+.012*sin(2*pi*u)
            p=at(x,.515+.377*u,depth)
            path.append((p,1-.17*sin(pi*u),1-.21*sin(pi*u)))
        sweep(seats,path,t,eased(.019,.027,.004),TIMBER,True)
    seats.section('吴王靠 · 扶手与端头收口')
    seat_run(seats,.894,.188,eased(.039,.023,.005),.085,TIMBER)
    seat_run(seats,.922,.193,eased(.046,.011,.004),.076,WOOD)
    seat_run(seats,.954,.194,[(-.052,-.026),(.051,-.026),(.062,-.016),
                             (.062,.011),(.054,.021),(.034,.025),(-.042,.025),
                             (-.057,.02),(-.064,.013),(-.064,-.016)],.067,TIMBER)
    # A returned end butts the outer post on each approach. A short cross
    # piece ties the paired handrails to their single shared post at the mitre.
    end=at(opening*(R*.5-.095),.944,.191)
    p=at(opening*R*.5,.944,.028)
    sweep(seats,[end-t*(.032*opening),p],UP.cross((p-end).normalized()),
          eased(.043,.034,.008),TIMBER)
    if opening==-1:
        post=at(R*.5,0)
        radial=post.normalized()
        sweep(seats,[post+radial*d+UP*.944 for d in (.08,.156)],UP.cross(radial),
              eased(.057,.033,.006),TIMBER)


def square_stone(p,levels):
    """A dressed square section with a small radius on all four arrises."""
    last=None
    for j,(height,half,fillet) in enumerate(levels):
        row=[]
        for corner in range(4):
            a=(corner+.5)*pi/2
            center=v(sin(a),0,cos(a))*((half-fillet)*sqrt(2))
            for k in range(4):
                phi=(corner+k/3)*pi*.5
                q=p+center+v(sin(phi)*fillet,height,cos(phi)*fillet)
                row.append(stone.vertex(q,uv(GREY,.68+.6*q.x+.65*q.z,.08+.83*j/(len(levels)-1))))
        if last is None:
            stone.face(row[::-1])
        else:
            stone.join(last+last[:1],row+row[:1],True)
        last=row
    stone.face(last)


def stone_table():
    # A restrained square granite slab with straight legs and fine chisel
    # bevels. Keep the original .86 m footprint, avoiding oversized mouldings.
    stone.section('石几 · 平面与磨边')
    square_stone(origin,[(.666,.408,.012),(.67,.419,.015),(.681,.427,.016),
                         (.69,.43,.018),(.754,.43,.018),(.769,.426,.019),
                         (.777,.418,.017),(.78,.402,.014)])
    square_stone(origin,[(.623,.379,.008),(.628,.394,.012),(.646,.397,.012),
                         (.659,.392,.013),(.67,.402,.011)])
    stone.section('石几 · 四足')
    for sx in SIDES:
        for sz in SIDES:
            square_stone(v(.313*sx,0,.313*sz),[(0,.072,.008),(.009,.076,.007),
                         (.071,.076,.007),(.164,.074,.007),(.581,.075,.008),
                         (.617,.077,.008),(.643,.079,.009)])


def facet(i):
    theta = i*pi/3+pi/2
    n = v(sin(theta),0,cos(theta))
    t = v(cos(theta),0,-sin(theta))
    def at(x,y,d=0):
        return n*(A+d)+UP*y+t*x
    def box(m,x,y,d,w,h,depth,mat=TIMBER):
        m.beam([at(x-w*.5,y,d),at(x+w*.5,y,d)],depth*.5,h*.5,mat)
    # True conical tile fans are stopped under the collar of the stone finial.
    def face(u,r):
        s = 2*u-1
        q=1-r*.982
        p=(n*cos(pi/6)+t*s*.5)*EDGE*q
        p.y=3.542+2.36*(.176*r+.824*r*r)+.985*abs(s)**3.48*q**4.34
        return p
    roof_cover(face,i)
    eave(face,n,t,i)
    hip_frame(face,n*cos(pi/6)+t*.5)
    upright(at(-R*.5,0),i)
    frame(n,t,at,box)
    ceiling(n,t)
    if i in [0,3]:
        boards(at,box,n)
        return
    seating(i,n,t,at)


for i in range(6):
    facet(i)
roof.section('宝顶')
lathe(roof,UP*.14,[(5.646,.205),(5.74,.226),(5.814,.248),(5.841,.249),(5.868,.209),
                   (5.887,.176),(5.942,.129),(6.051,.13),(6.082,.157),(6.103,.153)],RIDGE,6)
lathe(roof,UP*.209,[(5.982,.141),(6.045,.217),(6.065,.243),(6.088,.247),
                   (6.106,.22),(6.13,.216),(6.201,.177),(6.253,.102),
                   (6.261,.085),(6.266,.053)],LIME,6)
stone_table()
pendant()


def grain_image(material):
    """Replace only the wood strips of the shared roof convention. Timber
    grain runs along the cut, with a quiet, slightly warped grain rather
    than tiled bands across a single board. Ageing remains scene-driven."""
    tex=next(node for node in material.node_tree.nodes if node.type=='TEX_IMAGE')
    image=tex.image
    n=image.size[0]
    pixels=np.empty(n*n*4,np.float32)
    image.pixels.foreach_get(pixels)
    rgba=pixels.reshape((n,n,4))
    rng=np.random.default_rng(1975)
    for lo,hi,base in [(.407,.507,(119,79,59)),(.507,.555,(95,53,39)),(.555,.647,(96,57,44))]:
        start=int(np.ceil(lo*n))
        rows=rgba[start:int(np.ceil(hi*n)),:,:3]
        lines=len(rows)
        y,x=np.mgrid[:lines,:n].astype(float)
        x/=n
        y/=lines

        def noise(nx,ny,v):
            col,row=x*nx,(v+1)*ny
            i=col.astype(np.int32)
            j=row.astype(np.int32)
            u,w=col-i,row-j
            samples=rng.normal(0.,1.,(ny,nx))
            r=samples[j%ny,i]*(1-u)+samples[j%ny,(i+1)%nx]*u
            s=samples[(j+1)%ny,i]*(1-u)+samples[(j+1)%ny,(i+1)%nx]*u
            return (1-w)*r+w*s
        fine=y+.012*np.sin(4*pi*x+y*17)+.007*noise(4,7,y)
        fibre=noise(6,lines*2,fine)+.4*noise(31,lines,fine)
        tone=2.64*fibre+3.1*noise(3,19,fine)+1.72*noise(8,39,fine)
        tone+=2.3*noise(31,23,y)+1.23*rng.normal(size=x.shape)
        tone+=2.4*np.sin(2*pi*(fine*28+.64*noise(2,4,y)))
        tone-=8*np.maximum(0.,-1.37-fibre)
        if lo==.507:
            tone=4.1*noise(96,4,y)+2.7*noise(231,6,y)+1.6*noise(35,2,y)
            tone+=1.3*rng.normal(size=x.shape)
        for j,c in enumerate(base):
            rows[:,:,j]=np.clip((c+tone)/255,0,1)
    # Retain the original pan and roll geometry in the map. Accentuate only
    # a narrow band at the lip of each course and the streaks below its joint.
    tile=rgba[:int(np.ceil(.407*n)),:,:3]
    y,x=np.mgrid[:len(tile),:n].astype(float)
    x/=n
    y/=len(tile)
    pan=(x*12+.5)%1-.5
    wear=noise(54,11,y)
    course=(y*len(tile)/n-TILES[0])/(TILES[1]-TILES[0])*32
    lap=(course+.27*(abs(pan)<.23)+.13*pan*pan+.024*wear)%1
    salt=np.maximum(0.,noise(27,23,y)+.32*wear-.985)
    shade=3.6*wear+13*np.exp(-((lap-.904)/.073)**2)-15*np.exp(-((lap-.052)/.066)**2)
    shade+=5*np.cos((pan+.085)*2*pi)-8*np.exp(-((abs(pan)-.274)/.074)**2)
    for j,c in enumerate((12,13,5)):
        tile[:,:,j]=np.clip(tile[:,:,j]+(shade+c*salt)/255,0,1)

    # Slightly irregular joints in the individual runs of the grey ridge.
    for lo,hi,frequency,base in [(.647,.743,11,(78,81,80)),(.826,1.,18,(90,92,90))]:
        field=rgba[int(np.ceil(lo*n)):int(np.ceil(hi*n)),:,:3]
        y,x=np.mgrid[:len(field),:n].astype(float)
        y/=len(field)
        x/=n
        age=noise(17,6,y)+.47*noise(43,17,y)
        joint=(x*frequency+.026*age+.06*np.cos(y*5)+.21)%1
        glaze=4.7*age+2.85*noise(102,64,y)+2.45*rng.normal(size=x.shape)
        glaze+=12*np.exp(-((joint-.111)/.037)**2)-27*np.exp(-((joint-.065)/.028)**2)
        rain=noise(42,28,y)
        moss=np.maximum(0.,.86*age+.64*rain-1.02)
        for j,c in enumerate(base):
            field[:,:,j]=np.clip((c+glaze+moss*(2,5,-6)[j])/255,0,1)

    # Two dedicated stamps sit to the left of the ridge pixels. Modelled
    # petals carry their own relief. The map contributes pitting, highlights
    # around the recessed edge and faint mineral deposits at the lower lip.
    for cx,round_tile in [(.117,True),(.347,False)]:
        dx=(x-cx)/(.087 if round_tile else .101)
        dy=(y*len(field)/n+.826-.912)/.072
        patch=(abs(dx)<1.08)&(abs(dy)<1.1)
        if round_tile:
            edge=np.hypot(dx,dy)
            lip=np.exp(-((edge-.817)/.043)**2)
            pit=np.exp(-((edge-.735)/.042)**2)
        else:
            edge=np.abs(dx)*(.81+.32*dx*dx)-.58*dy
            lip=np.exp(-((edge-.485)/.033)**2)
            pit=np.exp(-((edge-.412)/.038)**2)
        relief=19*lip-24*pit+7*rain+5.5*age+4.5*rng.normal(size=x.shape)
        for j,c in enumerate((216,212,198)):
            field[:,:,j][patch]=np.clip((c+relief[patch]+moss[patch]*(2,7,-13)[j])/255,0,1)
    replacement=bpy.data.images.new('六角亭 · 素木与小青瓦',width=n,height=n,alpha=False)
    replacement.colorspace_settings.name='sRGB'
    replacement.pixels.foreach_set(rgba.reshape(-1))
    replacement.file_format='PNG'
    replacement.pack()
    tex.image=replacement
    if image.users==0:
        bpy.data.images.remove(image)


def map_cuts(model,mesh):
    """Sweep caps and lathe end faces have a degenerate projection along the
    member. Project those loops in the local face plane to avoid stretching
    a single texel across the cut. Keep the same atlas band and draw call."""
    layer=mesh.uv_layers.active.data
    for i,indices in enumerate(model.faces):
        if len(indices)<4:
            continue
        u0=model.uv[indices[0]*2]
        v0=model.uv[indices[0]*2+1]
        if v0<.407:
            continue
        if (not all(abs(model.uv[j*2]-u0)<1.e-5 for j in indices) and
            not all(abs(model.uv[j*2+1]-v0)<1.e-5 for j in indices)):
            continue
        band=next((b for b in (WOOD,POST,TIMBER,RIDGE,PLASTER,LIME)
                   if b[0]-.0001<=v0<=b[1]+.0001),None)
        if not band:
            continue
        poly=mesh.polygons[i]
        normal=poly.normal
        start=mesh.vertices[indices[0]].co
        horizontal=v(0,0,1).cross(normal) if abs(normal.z)<.98 else v(1,0,0)
        horizontal.normalize()
        vertical=normal.cross(horizontal).normalized()
        points=[mesh.vertices[j].co-start for j in indices]
        yy=[p.dot(vertical) for p in points]
        base=(min(yy)+max(yy))/2
        scale=.84/max(.162,max(yy)-min(yy))
        for j,p,y in zip(poly.loop_indices,points,yy):
            layer[j].uv=uv(band,.44+p.dot(horizontal)*.46,.5+(y-base)*scale)


def finish(model):
    model.finish()
    mesh = bpy.data.objects[model.name].data
    map_cuts(model,mesh)
    layer=mesh.color_attributes.new(name='颜料',type='FLOAT_COLOR',domain='POINT')
    # Roof and beams already have their own photographic-scale tile / wood UVs.
    palette={GREY:(.36,.405,.438),JADE:(.38,.664,.501),
             RED:(.308,.029,.018),BRASS:(.901,.54,.21)}
    ends=set(model.sections.get('戗头端木',()))
    colors=[]
    for i in range(len(model.points)):
        u = model.uv[2*i+1]
        col=(1.,1.,1.)
        if model is roof and i in clay:
            col=clay[i]
        elif model is stone:
            col=(.49,.485,.537) if abs(model.points[i][0])<.6 else palette[GREY]
        elif model is sign:
            col=palette[JADE]
        elif model is lamp and u>.75:
            col=palette[BRASS] if 2.13<model.points[i][2]<2.209 and sum(x*x for x in model.points[i][:2])<.002 else palette[RED]
        elif i in ends:
            col=(.48,.61,.65)
        elif u<.65:
            col=(.839,.892,.905)
        colors.extend((*col,1.))
    layer.data.foreach_set('color',colors)
    mesh.color_attributes.active_color=layer


def timber_contact(models):
    """Bake just the short-range occlusion between attached parts. Use the
    actual assembled geometry and a cosine-weighted hemisphere of 24 rays.
    The global sky, shadows and time of day remain independent in Three."""
    from mathutils.bvhtree import BVHTree
    points=[]
    faces=[]
    for model in models:
        base=len(points)
        points.extend(model.points)
        faces.extend(tuple(j+base for j in f) for f in model.faces)
    bvh=BVHTree.FromPolygons(points,faces)
    count=24
    rays=[]
    for i in range(count):
        h=(i+.5)/count
        a=2.399963229728653*i
        rays.append((sqrt(1-h)*cos(a),sqrt(1-h)*sin(a),sqrt(h)))
    for model in (wood,seats,lamp,stone,roof):
        mesh=bpy.data.objects[model.name].data
        scale=np.ones(len(mesh.vertices),np.float32)
        reach=.123 if model in (lamp,roof) else .185
        strength=.48 if model in (lamp,roof) else .584
        for i,vertex in enumerate(mesh.vertices):
            # The unbroken tile field is driven by its own overlapping UVs.
            if model is roof and model.uv[i*2+1]<.407:
                continue
            normal=vertex.normal
            tangent=normal.orthogonal().normalized()
            perpendicular=normal.cross(tangent)
            here=vertex.co+normal*.002
            obscured=0.
            for x,y,z in rays:
                direction=tangent*x+perpendicular*y+normal*z
                hit=bvh.ray_cast(here,direction,reach)[3]
                if hit is not None:
                    obscured+=(1-hit/reach)**2
            scale[i]=min(1.035,1.036-strength*obscured/count)
        attr=mesh.color_attributes['颜料'].data
        colors=np.empty(4*len(attr),np.float32)
        attr.foreach_get('color',colors)
        values=colors.reshape((-1,4))
        values[:,:3]=np.minimum(1.,values[:,:3]*scale[:,None])
        attr.foreach_set('color',colors)
        print(model.name,'local visibility:',np.round(np.percentile(scale,[1,25,50,90]),3))


models=[wood,seats,stone,sign,roof,lamp]
for model in models:
    finish(model)
timber_contact(models)
# Blender material preview uses the same per-vertex tints as the WebGL scene.
mat=bpy.data.objects[wood.name].data.materials[0]
grain_image(mat)
nodes=mat.node_tree.nodes
mix=nodes.new('ShaderNodeMixRGB')
mix.blend_type='MULTIPLY'
mix.inputs[0].default_value=1
mix.location=(-50,200)
color=nodes.new('ShaderNodeVertexColor')
color.layer_name='颜料'
color.location=(-380,-25)
tex=next(k for k in nodes if k.type=='TEX_IMAGE')
links=mat.node_tree.links
links.new(tex.outputs[0],mix.inputs[1])
links.new(color.outputs[0],mix.inputs[2])
links.new(mix.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=1,depth=2,location=(0,0,2.56))
paper=bpy.context.object
paper.name='PaperShell'
paper.scale=(.219,.219,.28)
shade=bpy.data.materials.new('宫灯纱罩')
shade.diffuse_color=(.91,.64,.25,1)
paper.data.materials.append(shade)
bpy.ops.object.select_all(action='DESELECT')


def pack_colors(file):
    """The shared packer handles normals and UVs. Encode the remaining
    normalized RGBA tints in one byte per channel, without a decoder."""
    import json
    import struct
    source=file.read_bytes()
    size=struct.unpack_from('<I',source,12)[0]
    doc=json.loads(source[20:20+size])
    data=memoryview(source)[28+size:]
    views=doc['bufferViews']
    colors={}
    total=0
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            total+=doc['accessors'][prim['indices']]['count']//3
            index=prim['attributes'].get('COLOR_0')
            if index is None:
                continue
            entry=doc['accessors'][index]
            vi=entry['bufferView']
            view=views[vi]
            count=entry['count']
            if (entry['componentType']!=5123 or not entry.get('normalized') or
                    entry['type']!='VEC4' or entry.get('byteOffset') or
                    view.get('byteStride',8)!=8 or view['byteLength']!=count*8):
                # Future exporters may already use bytes or interleave channels.
                continue
            rgba=np.frombuffer(data,dtype='<u2',count=count*4,offset=view.get('byteOffset',0))
            colors[vi]=((rgba.astype(np.uint32)+128)//257).astype(np.uint8).tobytes()
            entry['componentType']=5121
            view.pop('byteStride',None)
    assert len(doc['meshes'])==7 and total<170000
    assert 'KHR_texture_transform' in doc.get('extensionsUsed',())
    if not colors:
        return
    body=bytearray()
    for i,view in enumerate(views):
        start=view.get('byteOffset',0)
        block=colors.get(i,data[start:start+view['byteLength']])
        view.update(byteOffset=len(body),byteLength=len(block))
        body.extend(block)
        body.extend(bytes((-len(block))%4))
    doc['buffers'][0]['byteLength']=len(body)
    head=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode('utf8')
    head+=b' '*((-len(head))%4)
    frame=struct.pack('<4sIII4s',b'glTF',2,28+len(head)+len(body),len(head),b'JSON')
    file.write_bytes(frame+head+struct.pack('<I4s',len(body),b'BIN\x00')+body)
    print('Six-sided pavilion:',total,'triangles,',file.stat().st_size,'bytes')


def export_asset():
    """Pack both files before replacing the model used by the live preview."""
    from tempfile import TemporaryDirectory
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    GLB.parent.mkdir(exist_ok=True,parents=True)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.region_3d.view_location=(0,0,3.13)
                space.region_3d.view_rotation=v(11,4.3,-1.46).to_track_quat('-Z','Y')
                space.region_3d.view_distance=12.2
                space.clip_start=.016
                space.shading.color_type='TEXTURE'
    bpy.context.view_layer.update()
    with TemporaryDirectory(dir=BLEND.parent) as tmp:
        editable=Path(tmp)/BLEND.name
        runtime=Path(tmp)/GLB.name
        files=bpy.context.preferences.filepaths
        preview=files.file_preview_type
        try:
            files.file_preview_type='NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(editable),compress=True,copy=True)
        finally:
            files.file_preview_type=preview
        # Store the same albedo and tint as independent glTF inputs.
        links.new(tex.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
        bpy.ops.export_scene.gltf(filepath=str(runtime),export_format='GLB',
                                  export_yup=True,export_animations=False,
                                  export_vertex_color='ACTIVE',export_image_format='JPEG',
                                  export_jpeg_quality=94,export_materials='EXPORT',
                                  export_texcoords=True,export_normals=True)
        pack_attributes(runtime)
        pack_colors(runtime)
        editable.replace(BLEND)
        runtime.replace(GLB)


export_asset()
