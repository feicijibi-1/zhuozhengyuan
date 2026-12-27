"""Local joinery for tools/estate.py. Decorative edges are real sections.

The outgoing X axis of a bay follows its lintel. Z leaves the house. Each
turning, sash, sheet and contact rectangle uses that same coordinate frame.
The aperture measurements are for this walkable reconstruction only.
"""
from math import atan2, acos, pi, sin, cos, sqrt, hypot
from random import Random
from garden_roofs import v, UP, SIDES, TIMBER, PLASTER, RIDGE, WOOD

OXIDE = (.38,.47,.51)
INK = (.46,.54,.57)
PALE = (.204,.19,.154)
CINNABAR = (.286,.063,.046)
GOLD = (.535,.319,.105)
TEAK = (.221,.097,.045)
BRASS = (.32,.192,.073)
RED = (.181,.047,.031)


def neat(p):
    return [round(f,5) for f in p]


class Frame:
    def __init__(self,m,mid,right,span):
        self.m=m
        self.far=m.far
        self.mid=mid
        self.right=right.normalized()
        self.normal=self.right.cross(UP)
        self.angle=atan2(-self.right.z,self.right.x)
        self.w=span

    def point(self,x,y,z=0):
        return self.mid+self.right*x+UP*y+self.normal*z

    def sub(self,x,y,z,w,turn=0):
        return Frame(self.m,self.point(x,y,z),
                     self.right*cos(turn)-self.normal*sin(turn),w)

    def path(self,xy,width,depth,band=TIMBER,z=0,shade=None,rounded=0):
        start=len(self.m.points)
        path=[self.point(x,y,z) for x,y in xy]
        self.m.beam(path,width*.5,depth*.5,band,rounded,orient=self.normal)
        self.m.pigment(start,shade)

    def slab(self,x,lo,hi,width,depth,band=TIMBER,z=0,shade=None):
        self.path([(x-width/2,(lo+hi)/2),(x+width/2,(lo+hi)/2)],
                  hi-lo,depth,band,z,shade)

    def post(self,x,lo,hi,width,depth,band=TIMBER,z=0,shade=None):
        self.path([(x,lo),(x,hi)],width,depth,band,z,shade)

    def bounds(self,x,width,dz=0,depth=.173):
        if self.mid.y>.27 or self.far:
            return
        p=self.point(x,0,dz)
        self.m.stops.append(neat((p.x,p.z,width,depth,self.angle)))

    def field(self,x,lo,hi,w,dz=0,glass='clear',art=None,back=False):
        if self.far:
            return
        across=-self.right if back else self.right
        pos=self.point(x,lo,dz)-across*(.5*w)
        patch=[*neat(pos),*neat(across*w),round(hi-lo,5)]
        if art:
            self.m.reliefs.append([*patch,*art])
        else:
            self.m.panes.append([*patch,glass])

    def rim(self,x,lo,hi,width,r,d,z=0,band=TIMBER,shade=INK):
        for sign in SIDES:
            self.post(x+sign*(width-r)*.5,lo,hi,r,d,band,z,shade)
        self.slab(x,lo,lo+r,width-2*r,d,band,z,shade)
        self.slab(x,hi-r,hi,width-2*r,d,band,z,shade)

    def raised(self,x,lo,hi,width):
        """One plain, fielded piece of timber below the carved screen.
        The inner field and its four bevels meet along real mitre lines."""
        if self.far:
            return
        cut=.027
        for sign in SIDES:
            def panel(u,t,r):
                return self.point(x+(u-.5)*(width-2*r*cut),
                                  lo+t*(hi-lo)+r*cut*(1-2*t),sign*(.032+.014*r))
            start=len(self.m.points)
            self.m.surface(lambda u,t:panel(u,t,1),1,1,TIMBER,width*.55,.81,
                           smooth=False,underside=sign<0)
            edges=[(0,0),(1,0),(1,1),(0,1),(0,0)]
            for (a,b),(c,d) in zip(edges,edges[1:]):
                self.m.surface(lambda u,t:panel(a+(c-a)*u,b+(d-b)*u,t),
                               1,1,TIMBER,width*.5,.115,smooth=False,underside=sign<0)
            self.m.pigment(start,(.79,.81,.85))


def bay(m,pts,i,y=0):
    x,z=pts[i]
    a,b=pts[(i+1)%len(pts)]
    return Frame(m,v((x+a)/2,y,(z+b)/2),v(a-x,0,b-z),hypot(a-x,b-z))


def rose(f,x,h,r,z,n=5,band=WOOD,shade=None,pinned=False):
    if f.far:
        return
    points=[]
    for i in range(n*5+1):
        a=2*pi*i/(n*5)
        scale=r*(.81+.19*cos(n*a))
        points.append((x+scale*sin(a),h+scale*cos(a)))
    f.path(points,r*.175,.018,band,z,shade)
    f.path([(x+.21*r*sin(k*pi/4),h+.21*r*cos(k*pi/4)) for k in range(9)],
           r*.226,.019,band,z,shade)
    if not pinned:
        # Stem through the central ring, mortised into the top and bottom
        # lobes. The larger blossoms already have a through-bar of their own.
        f.path([(x,h-r*(.65 if n%2 else 1)),(x,h+r)],r*.126,.015,band,z,shade)


def ice(f,x,low,high,w,seed):
    """Clipped Voronoi cells form a junction network of broken-ice tracery.
    Reject a second copy of each common edge. The stems terminate in timber."""
    rng=Random(seed)
    left,right=x-.5*w,x+.5*w
    rows=max(2,round((high-low)/.337))
    cols=max(2,round(w/.347))
    seeds=[(left+(i+.18+.64*rng.random())*w/cols,
            low+(j+.18+.64*rng.random())*(high-low)/rows)
           for i in range(cols) for j in range(rows)]
    edges=set()
    for i,(ax,ay) in enumerate(seeds):
        polygon=[(left,low),(right,low),(right,high),(left,high)]
        for j,(bx,by) in enumerate(seeds):
            if i==j:
                continue
            def distance(p):
                return (2*p[0]-ax-bx)*(bx-ax)+(2*p[1]-ay-by)*(by-ay)
            output=[]
            for k,q in enumerate(polygon):
                p=polygon[k-1]
                s,t=distance(p),distance(q)
                if (s<0)!=(t<0):
                    u=s/(s-t)
                    output.append((p[0]+(q[0]-p[0])*u,p[1]+(q[1]-p[1])*u))
                if t<=0:
                    output.append(q)
            polygon=output
        for k,q in enumerate(polygon):
            p=polygon[k-1]
            signature=tuple(sorted(tuple(round(t,5) for t in item) for item in (p,q)))
            if signature in edges or hypot(q[0]-p[0],q[1]-p[1])<.013:
                continue
            if (any(abs(q[0]-u)+abs(p[0]-u)<1e-5 for u in (left,right)) or
                any(abs(q[1]-t)+abs(p[1]-t)<1e-5 for t in (low,high))):
                continue
            edges.add(signature)
            f.path([p,q],.022,.044,TIMBER,0,INK)


def lattice(f,x,lo,hi,w,mode,seed):
    hue={'emerald':'jade','cloud':'shell'}.get(mode,'clear')
    f.field(x,lo,hi,w,glass=hue)
    mid=(lo+hi)*.5
    if mode=='ice':
        if not f.far:
            ice(f,x,lo,hi,w,seed)
        else:
            f.path([(x-w*.5,lo),(x+w*.25,mid),(x-w*.5,hi)],.024,.04)
        return
    if mode in ('emerald','cloud'):
        for side in SIDES:
            f.post(x+side*w*.274,lo,hi,.019,.041)
        if f.far:
            return
        n=max(2,round((hi-lo)/.42))
        for i in range(n):
            o=lo+(hi-lo)*(i+.5)/n
            for sign in SIDES:
                f.path([(x+sign*w*u,o+t*w) for u,t in [
                    (.5,0),(.205,0),(.165,.093),(.076,.142),(0,.061)]],.018,.036,WOOD)
                f.path([(x+sign*w*u,o+t*w) for u,t in [
                    (.276,-.162),(.161,-.162),(.112,-.095),(.051,-.089),(0,-.128)]],.018,.032)
            f.post(x,o-.128*w,o+.061*w,.019,.045)
        return
    if mode=='grid':
        for j in range(1,3):
            f.post(x+w*(j/3-.5),lo,hi,.021,.045)
        for j in range(1,6):
            y=lo+(hi-lo)*j/6
            f.slab(x,y-.011,y+.011,w,.04)
        return
    for s in SIDES:
        pts=x+s*w*.261
        f.post(pts,lo,hi,.021,.041,TIMBER)
        for y,d in [(lo,1),(hi,-1)]:
            a=y+d*.196
            f.path([(x+s*w*.50,a),(pts,a)],.019,.041)
            if not f.far:
                f.path([(pts,a-d*.074),(x+s*w*.109,a-d*.074),
                        (x+s*w*.109,y)],.018,.036,WOOD)
    if mode=='ting':
        f.path([(x-.26*w,mid),(x,mid+w*.28),(x+.26*w,mid),
                (x,mid-w*.28),(x-.26*w,mid)],.018,.045)


def bracket(f,top,w,pattern):
    """Spandrel below the lintel. Width refers to the actual clear opening."""
    count=max(2,round(w/.354))
    a=top-.196
    f.slab(0,top-.034,top,w,.092,TIMBER,0,INK)
    f.slab(0,a-.039,a,w,.085,TIMBER)
    if not f.far:
        f.slab(0,a-.035,a-.025,w-.016,.091,WOOD)
    b=w/count
    for j in range(count):
        x=(j+.5-count*.5)*b
        f.post(x-b/2,a,top-.031,.021,.041)
        if f.far:
            continue
        if pattern=='lotus':
            rose(f,x,a+.081,.082,0,5)
            for s in SIDES:
                f.path([(x+s*.062,a+.06),(x+s*b*.5,a+.158)],.018,.03)
        elif pattern=='oct':
            octagon(f,x,a+.081,.082,.021,.032)
            f.slab(x,a+.07,a+.092,b,.031)
        else:
            for s in SIDES:
                f.path([(x+s*b*.51,a+.058),(x+s*b*.167,a+.058),
                        (x+s*b*.167,a+.123),(x+s*b*.327,a+.123),(x+s*b*.327,a+.164)],
                       .018,.039,WOOD)
            f.post(x,a,a+.159,.019,.044)
    # These braces have open grounds. The narrow inside vein follows the
    # actual changing tangent of the carved member, including its return.
    for s in SIDES:
        def curve(samples,width,d,band,z=0,tone=None):
            pts=[(s*(w/2-u),a-t) for u,t in samples]
            f.path(pts,width,d,band,z,tone)
        curve([(0,.405),(.079,.281),(.189,.166),(.356,.082),(.53,.021)],
              .083,.098,TIMBER)
        if not f.far:
            curve([(.012,.231),(.059,.159),(.14,.169),(.165,.106),(.202,.035)],
                  .035,.073,WOOD)
            curve([(.183,.179),(.267,.168),(.322,.205),(.365,.157),
                   (.34,.119),(.293,.137)],.036,.077,TIMBER)
            for front in SIDES:
                curve([(.022,.378),(.096,.267),(.2,.16),(.353,.082),(.498,.039)],
                      .014,.011,PLASTER,.049*front,TEAK)


def octagon(f,x,y,r,w,d,z=0,shade=None):
    f.path([(x+r*sin((i+.5)*pi/4),y+r*cos((i+.5)*pi/4))
            for i in range(9)],w,d,TIMBER,z,shade)


def handle(f,x,y):
    if f.far:
        return
    for side in SIDES:
        f.slab(x,y-.021,y+.021,.038,.023,PLASTER,side*.067,BRASS)
        f.path([(x+.032*sin(i*pi/6),y-.031+.032*cos(i*pi/6)) for i in range(13)],
               .008,.009,PLASTER,side*.081,GOLD,4)


def shutter(f,h,n,mode,apron=None,low=0):
    """A contrasting square-edged lower panel and a clear or coloured light.
    No painted bars are used on the glass. The frame carries a separate stop."""
    pitch=f.w/n
    top=h-.041
    for i in range(n):
        x=(i+.5-n*.5)*pitch
        width=pitch-.004
        f.rim(x,low,top,width,.043,.106)
        edge=width-.083
        if not f.far:
            f.rim(x,low+.039,top-.039,width-.076,.013,.112,band=WOOD,shade=None)
        if low<.38:
            bottom=low+.052
            foot=.736
            f.slab(x,bottom,foot,edge,.066,TIMBER,0,INK)
            if not f.far:
                f.rim(x,bottom,foot,edge,.032,.094,band=WOOD,shade=None)
                f.rim(x,bottom+.032,foot-.032,edge-.064,.011,.086)
            if apron:
                # Relief fields sit within the rebate on each side of the leaf.
                j=(i+round(f.mid.x*7+f.mid.z*3))%6
                count=6
                width=edge-.09
                a,b=bottom+.048,foot-.048
                if apron=='theatre':
                    count=48
                    j=f.m.theatre_leaf
                    f.m.theatre_leaf+=1
                    # On a six-leaf bay, fitting the miniature to the entire
                    # skirt would more than double the height of each figure.
                    centre=(a+b)/2
                    a,b=centre-width*.582,centre+width*.582
                    if not f.far:
                        f.rim(x,a-.013,b+.013,width+.023,.013,.087,band=WOOD,shade=None)
                for s in SIDES:
                    f.field(x,a,b,width,s*.0344,
                            art=(apron,j/count,(j+1)/count),back=s<0)
            f.slab(x,foot,foot+.128,edge,.108)
            f.slab(x,foot+.018,foot+.11,edge-.037,.12,WOOD,0,INK)
            if not f.far:
                f.slab(x,foot+.086,foot+.095,edge-.047,.122,PLASTER,0,TEAK)
            if i%2==0:
                handle(f,x+edge*.365,foot+.059)
            lo=foot+.128
        else:
            lo=low+.051
        hi=top-.046
        if mode not in ('ice','upper'):
            y=hi-.334
            f.slab(x,y-.023,y+.023,edge,.081)
            f.field(x,y+.023,hi,edge,glass='jade' if mode=='emerald' else 'clear')
            if mode=='ting':
                octagon(f,x,y+.178,.153,.023,.048)
                f.slab(x,y+.17,y+.19,edge,.046)
            else:
                f.path([(x-edge*.5,y+.176),(x,y+.318),(x+edge*.5,y+.176),
                        (x,y+.027),(x-edge*.5,y+.176)],.022,.048)
                if not f.far:
                    f.post(x,y+.026,y+.321,.018,.041)
            hi=y-.019
        lattice(f,x,lo,hi,edge,mode if mode!='upper' else 'grid',
                i+round(181*f.mid.z+23*f.mid.x))


def window(f,h,n,mode,apron=None):
    f.m.section('长窗 · 槅扇与绦环板')
    opening=f.w-.21
    inside=f.sub(0,0,0,opening)
    f.bounds(0,f.w,0,.193)
    f.slab(0,0,.061,opening+.041,.142,TIMBER,0,INK)
    f.slab(0,h-.059,h,opening+.085,.14)
    for s in SIDES:
        f.post(s*(opening/2+.018),.045,h,.044,.14)
    shutter(inside,h,n,mode,apron,.059)


def folded(f,h,mode,art,pitch=.538,turn=.88):
    """A single open leaf at each side of the entrance, hinged inward."""
    f.m.section('门扇 · 内折长窗')
    for s in SIDES:
        pivot=s*(f.w*.5-.129)
        leaf=f.sub(pivot-s*pitch*.5*cos(turn),0,-pitch*.5*sin(turn),
                   pitch,-s*turn)
        leaf.bounds(0,pitch+.002,0,.183)
        shutter(leaf,h-.241,1,mode,art,.047)
        f.post(pivot,.047,h-.212,.051,.072)
        for y in (.381,h-.506):
            f.slab(pivot,y-.031,y+.031,.058,.081,PLASTER,0,BRASS)
    bracket(f,h,f.w-.14,'key')


def pair_of_screens(m,z,inside,outside,height,scene,back):
    """Six leaves in two banks, adapted so the walking axis stays open."""
    m.section('厅堂 · 六扇屏门与抱鼓墩')
    pitch=(outside-inside)/3
    y=height-.323
    for sign in SIDES:
        center=sign*(inside+outside)*.5
        f=Frame(m,v(center,0,z),v(1,0,0),3*pitch)
        f.bounds(0,f.w+.116,0,.211)
        for i in range(3):
            u=pitch*(i-1)
            col=i+(3 if sign>0 else 0)
            a,b=col/6,(col+1)/6
            f.slab(u,.162,y,pitch-.006,.07,TIMBER,0,OXIDE)
            f.rim(u,.143,y,pitch-.005,.048,.119,band=WOOD,shade=INK)
            f.slab(u,.51,.617,pitch-.079,.102,TIMBER)
            f.rim(u,.619,y-.048,pitch-.098,.026,.093,band=WOOD,shade=None)
            if not f.far:
                f.rim(u,.64,y-.072,pitch-.142,.011,.092,band=PLASTER,shade=TEAK)
                f.rim(u,.207,.493,pitch-.112,.034,.101,band=WOOD,shade=None)
                f.slab(u,.542,.562,pitch-.121,.112,PLASTER,0,TEAK)
            f.field(u,.649,y-.081,pitch-.155,.0368,art=(scene,a,b))
            f.field(u,.649,y-.081,pitch-.155,-.0368,art=(back,1-b,1-a),back=True)
            f.raised(u,.24,.46,pitch-.178)
        for s in SIDES:
            p=s*(f.w/2+.021)
            f.post(p,.148,height,.071,.142)
            f.slab(p,0,.121,.184,.367,PLASTER,0,PALE)
            f.slab(p,.108,.161,.142,.278,RIDGE)
            f.slab(p,.153,.214,.119,.179,TIMBER,0,INK)
            f.bounds(p,.189,0,.37)
        f.slab(0,.104,.175,f.w,.162,TIMBER,0,INK)
        f.slab(0,y,y+.113,f.w+.092,.139,TIMBER,0,INK)
        f.slab(0,y+.107,y+.136,f.w+.088,.152,WOOD)
        for j in range(13):
            u=f.w*(j/12-.5)
            f.post(u,y+.13,height,.023,.054)
    middle=Frame(m,v(0,0,z),v(1,0,0),inside*2)
    middle.slab(0,height-.028,height+.09,outside*2+.223,.173)
    bracket(middle,height-.033,inside*2-.083,'key')


def moon(f,h):
    """Freestanding carved round light with a real open centre and returns."""
    f.m.section('芙蓉榭 · 圆光罩')
    y=1.166
    radius=1.481
    top=h-.072
    steps=24 if f.far else 56
    outer=radius+.113
    clear=sqrt(radius*radius-y*y)

    def arc(r):
        lim=acos(-y/r)
        return [(sin(i/steps*2*lim-lim)*r,y+cos(i/steps*2*lim-lim)*r) for i in range(steps+1)]

    for s in SIDES:
        f.bounds(s*(f.w*.5+clear+.021)/2,f.w*.5-clear+.021,0,.225)
        x=s*(f.w/2-.059)
        f.post(x,.116,h,.114,.166)
        f.slab(x,0,.134,.157,.208,PLASTER,0,PALE)
    f.slab(0,top-.082,top+.073,f.w,.161,TIMBER,0,INK)
    f.path(arc(radius+.061),.123,.107)
    for offset,thick,width,band in [
            (.011,.036,.167,WOOD),(.032,.014,.133,TIMBER),(.111,.027,.149,WOOD)]:
        f.path(arc(radius+offset),thick,width,band)
    for side in SIDES:
        # Four openwork quadrants terminate at the curved cut. Both low
        # spandrels have a solid sill at floor height, outside the passage.
        rim=f.w*.5-.083
        f.slab(side*(rim+clear)/2,0,.104,rim-clear,.129)
        for q in range(4 if f.far else 7):
            h0=.159+q*(.94/(4 if f.far else 7))
            x=sqrt(outer**2-(y-h0)**2)
            f.path([(side*x,h0),(side*rim,h0)],.024,.048,WOOD)
        f.post(side*(rim-.064),.08,top,.023,.057,TIMBER,0,INK)
        for i in range(1,8 if f.far else 12):
            u=(i-.5)*(rim-.037)/(7 if f.far else 11)
            low=y+sqrt(max(0,outer*outer-u*u))
            if u>outer:
                low=y
            f.post(side*u,low-.013,top-.056,.022,.046)
        if f.far:
            continue
        for t in (.274,.532,.806,1.056):
            a=sin(t)*outer
            b=y+cos(t)*outer
            f.path([(side*a,b),(side*(a+.088),b+.066),(side*(a+.188),b+.066)],
                   .031,.064,TIMBER)
        for x0,h0,r in [(1.431,2.416,.227),(1.152,2.682,.15),(.73,2.85,.104)]:
            rose(f,side*x0,h0,r,0,6,pinned=True)
            f.path([(side*(x0-r),h0),(side*(x0+r),h0)],.014,.023)
            for s in SIDES:
                f.path([(side*(x0+r*.33),h0+r*.33),(side*(x0+r*.629),h0+r*.716),
                        (side*(x0+r*.789),h0+r*.49)],.018,.031,WOOD,s*.014)


def door_screen(f,h):
    """The landward counterpart to the round waterward frame."""
    f.m.section('芙蓉榭 · 落地罩')
    span=2.289
    high=h-.286
    for s in SIDES:
        x=(span+f.w)*.25*s
        w=(f.w-span)*.5
        f.bounds(x,w+.124,0,.219)
        f.rim(x,.062,high,w,.057,.118)
        f.slab(x,.082,.515,w-.084,.097)
        f.slab(x,.491,.547,w,.14,WOOD)
        f.slab(x,0,.115,w+.038,.164,TIMBER,0,INK)
        f.post(s*span/2,.064,high,.082,.155)
        f.slab(s*span/2,0,.126,.116,.211,PLASTER,0,PALE)
        for j in range(5):
            t=.554+(high-.611)*(j+.5)/5
            h0=(high-.61)/5
            if not f.far:
                octagon(f,x,t,min(.191,w*.4),.024,.061)
                rose(f,x,t,.105,0,pinned=True)
            f.slab(x,t+h0*.5-.013,t+h0*.5+.013,w-.09,.058)
            f.post(x,t-h0*.5,t+h0*.5,.019,.038)
    f.slab(0,high-.033,high+.053,f.w,.148)
    f.slab(0,high+.246,h,f.w,.115)
    bracket(f,high,span-.12,'lotus')
    for j in range(17):
        f.post((j/16-.5)*f.w,high+.052,high+.25,.027,.062)


def clay_lattice(f,h):
    f.m.section('芙蓉榭 · 砖细漏明')
    w=f.w
    f.bounds(0,w,0,.223)
    f.slab(0,.0,.27,w,.17,RIDGE)
    f.slab(0,.27,.85,w,.143,PLASTER)
    f.slab(0,2.477,h,w,.143,PLASTER)
    for s in SIDES:
        f.post(s*(w*.5-.054),.85,2.477,.108,.143,PLASTER)
    f.rim(0,.79,2.533,w-.109,.064,.193,band=RIDGE,shade=None)
    f.slab(0,.76,.826,w+.016,.217,RIDGE)
    w0=w-.239
    n=max(2,round(w0/.241))
    for j in range(6):
        b=.855+j*.268
        for i in range(n):
            a=w0*((i+.5)/n-.5)
            u=w0/(2*n)
            f.path([(a-u,b+.134),(a,b+.268),(a+u,b+.134),
                    (a,b),(a-u,b+.134)],.039,.057,RIDGE)
            if not f.far:
                f.path([(a-u,b+.134),(a+u,b+.134)],.019,.042,PLASTER,0,PALE)


def furong(m,height):
    # Suzhou Classical Garden Construction Record p. 68. A square room
    # bounded by columns in the outer walkway, a round waterside view,
    # the opposite opening reaching the floor and two inset brick screens.
    h=height-.087
    dx,dz=1.971,1.865
    src=[(-dx,dz),(dx,dz),(dx,-dz),(-dx,-dz)]
    for i in range(4):
        f=bay(m,src,i)
        f.slab(0,h-.048,h+.176,f.w+.105,.148)
        if i==1:
            moon(f,h)
        elif i==3:
            door_screen(f,h)
        else:
            width=(f.w-1.741)*.5
            for s in SIDES:
                clay_lattice(f.sub(s*(f.w-width)/2,0,0,width),h)
            bracket(f,h-.043,1.738,'lotus')


def inside_rail(f):
    f.m.section('倒影楼 · 窗内低栏')
    f.bounds(0,f.w,-.212,.151)
    span=f.w-.119
    for y,r,d in [(.149,.066,.074),(.4,.044,.072),(.618,.071,.098)]:
        f.slab(0,y-r/2,y+r/2,span,d,TIMBER,-.212)
    f.slab(0,.63,.662,span,.113,WOOD,-.212)
    for s in SIDES:
        f.post(s*(span/2-.05),.029,.687,.095,.094,TIMBER,-.212)
        f.slab(s*(span/2-.05),0,.083,.137,.125,RIDGE,-.212)
    for j in range(12):
        x=(j/11-.5)*(span-.18)
        f.post(x,.156,.615,.029,.047,WOOD,-.212)
        if j<11 and not f.far:
            w=(span-.18)/11
            f.path([(x,.33),(x+w*.5,.197),(x+w,.33)],.024,.043,TIMBER,-.212)


def fan_return(f,h):
    """Battered aperture below a low curved lintel. Leave the whole chord
    at the feet clear, including the crossing from the opposite door."""
    f.m.section('扇面轩 · 斜收门洞')
    a=f.w/2
    foot,head=.792,1.041
    depth=.091
    def rise(q):
        return h-.154-.237*q*q
    def edge(q,t,z):
        return f.point(q*(foot*(1-t)+head*t),rise(q)*t,z)
    m=f.m
    for s in SIDES:
        f.bounds(s*(a+foot-.038)/2,a-foot+.051,0,.291)
        # The masonry follows the recess to its inner reveal. The upper
        # band is a separate curved strip reaching across both jambs.
        for side in SIDES:
            def jamb(u,t):
                return edge(s,t,side*depth).lerp(f.point(s*a,rise(s)*t,side*depth),u)
            m.surface(jamb,1,1,PLASTER,smooth=False)
            m.surface(lambda u,t:f.point(s*(head+(a-head)*u),rise(1)+t*(h-rise(1)),side*depth),
                      1,1,PLASTER,smooth=False)
            f.path([(s*foot,.01),(s*head,rise(1))],.069,.059,RIDGE,side*depth)
            if not f.far:
                f.path([(s*(foot+.051),.015),(s*(head+.051),rise(1)+.024)],
                       .018,.037,TIMBER,side*(depth+.017))
        m.surface(lambda u,t:edge(s,t,depth*(2*u-1)),1,1,RIDGE)
        f.slab(s*(a+foot+.031)/2,0,.157,a-foot-.031,.221,RIDGE)
    steps=16 if not f.far else 8
    for side in SIDES:
        m.surface(lambda u,t:f.point(head*(2*u-1),rise(2*u-1)*(1-t)+t*h,depth*side),
                  steps,1,PLASTER,smooth=False)
        arch=[(head*j/8,rise(j/8)) for j in range(-8,9)]
        f.path(arch,.072,.055,RIDGE,side*.094)
        if not f.far:
            f.path([(x,y+.051) for x,y in arch],.018,.04,TIMBER,side*.112)
    m.surface(lambda u,t:edge(2*u-1,1,depth*(2*t-1)),steps,1,RIDGE)


def fan_table(m):
    """Splayed stone trestles, a fan leaf tabletop and two matching stools."""
    m.section('扇面轩 · 石几石凳')
    stone=(.305,.306,.288)
    edge=(.19,.193,.182)
    def piece(x,z,spread,front,back,h,stool):
        n=10 if m.far else 18
        def pos(t,r,y):
            a=spread*t
            return v(x+sin(a)*r,y,z+cos(a)*r)
        def sweep(lo,hi,r0,r1,facet,colour):
            begin=len(m.points)
            for side in SIDES:
                y=lo if side<0 else hi
                m.surface(lambda u,t:pos(2*u-1,r0+(r1-r0)*t,y),n,1,PLASTER,
                          underside=side>0)
                r=r0 if side<0 else r1
                m.surface(lambda u,t:pos(2*u-1,r,lo+t*(hi-lo)),n,1,PLASTER)
                m.surface(lambda u,t:pos(side,r0+(r1-r0)*u,lo+t*(hi-lo)),1,1,PLASTER)
            m.pigment(begin,colour)
            if facet and not m.far:
                for r in (r0,r1):
                    begin=len(m.points)
                    m.beam([pos(2*i/n-1,r,hi-.012) for i in range(n+1)],
                           .007,.007,PLASTER,6)
                    m.pigment(begin,edge)
        sweep(h-.078,h,front,back,True,stone)
        sweep(h-.116,h-.073,front+.025,back-.025,False,edge)
        for u in ([0] if stool else [-.551,.551]):
            begin=len(m.points)
            r=.079 if stool else .067
            mid=(front+back)/2
            for bottom,top,d in [(0,.06,r+.028),(.053,.091,r+.013),
                                 (.084,h-.141,r),(h-.153,h-.11,r+.027)]:
                m.beam([pos(u,mid,y) for y in (bottom,top)],d,d,PLASTER,8)
            m.pigment(begin,stone)
        first,last=pos(-1,front,0),pos(1,back,0)
        zmin,zmax=first.z-.016,z+back+.016
        m.stops.append(neat((x,(zmin+zmax)/2,2*(last.x-x+.016),zmax-zmin,0)))
    piece(0,-2.203,.431,1.128,1.524,.778,False)
    for side in SIDES:
        piece(side*.963,-1.057,.43,.282,.579,.421,True)


def marble_screen(f,index):
    """A Dali stone slab held by a pair of crossed feet and a timber frame."""
    f.m.section('兰雪堂 · 大理石插屏')
    f.bounds(0,.856,0,.434)
    f.slab(0,.192,.301,.729,.101,TIMBER,0,INK)
    f.slab(0,.297,.459,.65,.069)
    f.slab(0,.438,.503,.74,.095,WOOD)
    f.slab(0,.504,1.571,.547,.07,PLASTER,0,(.735,.723,.668))
    f.rim(0,.451,1.647,.69,.073,.105)
    f.rim(0,.517,1.572,.554,.023,.088,band=WOOD,shade=None)
    f.slab(0,1.632,1.662,.759,.132,TIMBER,0,INK)
    for side in SIDES:
        p=side*.367
        f.post(p,.057,1.068,.079,.134)
        f.slab(p,0,.062,.118,.407,TIMBER,0,INK)
        f.slab(p,.052,.093,.095,.386,WOOD,0,OXIDE)
        f.slab(p,.991,1.033,.093,.143,TIMBER,0,INK)
        f.field(0,.54,1.549,.507,side*.0368,art=('marble',index/4,(index+1)/4),
                back=side<0)
        if not f.far:
            # Short sloping braces join the transverse shoes to the post.
            cheek=f.sub(p,0,0,.4,pi/2)
            for u in SIDES:
                cheek.path([(u*.159,.076),(u*.117,.122),(u*.073,.243),
                            (u*.041,.39)],.054,.059)
            f.path([(p,.144),(p-side*.074,.145),(p-side*.132,.213)],.038,.072)
    if not f.far:
        f.raised(0,.312,.425,.58)
        f.slab(0,1.659,1.679,.718,.12,WOOD)


def flower_vase(f,y):
    """A hollow, turned porcelain vase resting in a rosewood saucer."""
    m=f.m
    n=8 if f.far else 18
    green=(.33,.513,.421)
    def ring(r0,h0,r1,h1,tone):
        begin=len(m.points)
        def point(u,t):
            a=2*pi*u
            r=r0+(r1-r0)*t
            return f.point(r*sin(a),y+h0+(h1-h0)*t,r*cos(a))
        m.surface(point,n,1,PLASTER,.34,.41)
        m.pigment(begin,tone)
    shape=[(.042,0),(.048,.016),(.045,.023),(.064,.055),(.082,.118),
           (.078,.166),(.068,.18),(.034,.211),(.027,.248),(.03,.295),
           (.043,.319),(.043,.328),(.034,.328),(.024,.294),(.018,.248)]
    if f.far:
        shape=shape[::2]
    for i,((r0,h0),(r1,h1)) in enumerate(zip(shape,shape[1:])):
        ring(r0,h0,r1,h1,green if r1>=.026 else (.074,.123,.128))
    f.slab(0,y+.235,y+.247,.035,.035,PLASTER,0,(.029,.043,.044))


def occasional_table(f,flower):
    """One narrow stand or a long qin desk. The crosswalk remains clear."""
    f.m.section('兰雪堂 · 花几' if flower else '兰雪堂 · 琴桌')
    w,h,d=(.479,.93,.449) if flower else (1.492,.791,.485)
    f.bounds(0,w+.024,0,d+.018)
    f.slab(0,h-.057,h,w,d,TIMBER,0,INK)
    f.slab(0,h-.075,h-.045,w-.026,d-.021,WOOD)
    f.slab(0,h-.106,h-.068,w-.086,d-.081,TIMBER,0,OXIDE)
    half=w/2-(.063 if flower else .143)
    depth=d/2-.073
    for s in SIDES:
        x=s*half
        f.slab(x,h-.145,h-.095,.069,d-.048)
        f.slab(x,.294,.331,.038,depth*2)
        if not f.far:
            f.slab(x,.254,.277,.026,depth*2)
        for u in SIDES:
            z=u*depth
            f.post(x,.021,h-.098,.047,.053,TIMBER,z)
            f.slab(x,0,.035,.052,.058,PLASTER,z,BRASS)
            if not f.far:
                f.path([(x,h-.231),(x-s*.027,h-.169),(x-s*.066,h-.143),
                        (x-s*.11,h-.14)],.031,.037,TIMBER,z)
                f.post(x-s*.018,.043,h-.145,.013,.057,WOOD,z)
        f.slab(0,h-.143,h-.093,2*half+.019,.047,TIMBER,s*depth)
        if not f.far:
            f.slab(0,h-.126,h-.116,2*half,.053,WOOD,s*depth)
    if flower:
        f.slab(0,.284,.318,w-.122,d-.117,WOOD)
        f.slab(0,.274,.301,w-.144,d-.139,TIMBER,0,INK)
        f.slab(0,h,h+.017,.162,.162,WOOD,0,OXIDE)
        f.slab(0,h+.014,h+.023,.144,.144,TIMBER,0,INK)
        flower_vase(f,h+.023)


def lanxue_furniture(m):
    # The documented counts and furniture types inform this arrangement.
    # Keep the central screen, both door axes and all hinged leaves clear.
    for side in SIDES:
        for end in SIDES:
            f=Frame(m,v(side*5.678,0,end*2.267),v(0,0,side),.856)
            marble_screen(f,(2 if side>0 else 0)+(1 if end>0 else 0))
            occasional_table(f.sub(0,0,.566,1.496),end<0)


def liuting_hood(f,h):
    """The south flying hood is a cutout in pale timber. This original
    arrangement of the documented pine, bamboo, plum and magpie motifs
    replaces the regular band of geometric tracery on this one bay."""
    f.m.section('留听阁 · 银杏木松竹梅雀飞罩')
    width=f.w-.154
    half=width*.5
    top=h-.043
    f.slab(0,top,h,width,.109,TIMBER,0,INK)
    f.slab(0,top-.021,top+.004,width,.129,WOOD)
    amber=(.279,.128,.049)
    shade=(.181,.077,.027)
    ivory=(.362,.196,.086)
    for side in SIDES:
        root=f.sub(-side*half,top,0,half)
        def point(x,y):
            return (x*side,-y)
        def limb(path,width,d,tone=amber,z=0):
            root.path([point(a,b) for a,b in path],width,d,PLASTER,z,tone,6)
        f.post(-side*(half-.017),top-.718,top,.077,.114,TIMBER)
        curve=[(0,.719),(.105,.654),(.185,.533),(.34,.448),(.487,.391),
               (.572,.331),(.779,.267),(.928,.254),(1.118,.197),(half+.01,.184)]
        limb(curve,.073,.083,shade)
        limb([(0,.503),(.123,.429),(.17,.313),(.336,.206),(.47,.153),(.54,.011)],
             .059,.064)
        if f.far:
            continue
        # Undercut lower edge seen from either side of the aperture.
        for front in SIDES:
            limb([(a,b+.004) for a,b in curve],.014,.014,amber,front*.036)
        def blade(x,y,a,l,w=.022):
            # Pairs of curved fillets meet in a pointed carved leaf.
            for face in SIDES:
                path=[]
                for u,b in [(0,0),(.27,.41),(.6,.38),(1,0)]:
                    t=(b*face+.19*sin(pi*u))*w
                    path.append((x+l*u*cos(a)-t*sin(a),y+l*u*sin(a)+t*cos(a)))
                limb(path,w*.49,.031,amber)
        # Bamboo culms, knuckles and blades extending from the crown.
        limb([(.583,.336),(.684,.199),(.855,.135),(1.08,.107),(1.204,.004)],.023,.037)
        for i,(x,y) in enumerate([(.688,.2),(.855,.135),(1.08,.107)]):
            limb([(x-.009,y-.016),(x+.013,y+.019)],.019,.044,ivory)
            for k in range(3):
                blade(x,y,(-1 if i%2==0 else 1)*(.21+.44*k),.139-.014*k)
        if side<0:
            # Pine boughs, with scalloped clusters supported by each twig.
            limb([(.101,.654),(.097,.461),(.224,.32),(.247,.146),(.19,.012)],.031,.041)
            for x,y in [(.133,.422),(.27,.316),(.494,.277),(.16,.155),(.408,.115)]:
                limb([(x-.066,y+.052),(x,y),(x+.064,y+.035)],.027,.037,shade)
                for k in range(9):
                    a=(k-4)*.297
                    r=.072+.011*sin(k*8.1+x*43)
                    limb([(x,y),(x+r*sin(a),y-r*cos(a))],.017,.034,
                         ivory if k%3==0 else amber)
        else:
            # The branch bends up to the lintel to receive the bird.
            limb([(.038,.512),(.113,.384),(.165,.233),(.23,.139),(.245,.016)],.028,.046)
            limb([(.173,.32),(.29,.32),(.424,.341),(.508,.321),(.682,.186)],.029,.041)
            for x,y,r in [(.111,.39,.055),(.236,.129,.069),(.332,.217,.042),
                          (.184,.276,.048),(.551,.281,.057),(.478,.15,.049)]:
                u,v=point(x,y)
                rose(root,u,v,r,0,5,PLASTER,ivory)
                limb([(x-r*.81,y),(x+r*.81,y)],.013,.022)
            # Curved breast, wing, two tail feathers, head and beak.
            limb([(.367,.322),(.36,.276),(.309,.196)],.015,.032,shade)
            limb([(.44,.335),(.42,.266),(.479,.216)],.015,.032,shade)
            limb([(.31,.174),(.351,.217),(.409,.219),(.479,.202),(.535,.172)],
                 .097,.059,shade)
            limb([(.318,.185),(.396,.177),(.491,.191)],.059,.068,amber)
            limb([(.502,.194),(.533,.148),(.549,.128)],.071,.059)
            limb([(.542,.122),(.623,.115)],.019,.027,shade)
            for z in SIDES:
                limb([(.311,.173),(.231,.169),(.134,.114),(.071,.061+z*.026)],
                     .024,.026,amber,z*.012)
                limb([(.54,.12),(.554,.12)],.012,.012,shade,z*.03)


def facades(m,level):
    """Replace only named local bays. All other bays use the shared kit."""
    site=m.site
    points,bays=level['points'],level['bays']
    height=level['height']
    y=level['base']
    h=height-.206
    for i,style in enumerate(bays):
        f=bay(m,points,i,y)
        side=abs(f.normal.x)>.8
        if site=='lanxue' and style=='screen':
            window(f,h,6,'long','landscape')
        elif site=='lanxue' and not side and style in ('front','open'):
            folded(f,h,'long','landscape',.642,.773)
        elif site=='shuxiang' and style=='screen':
            window(f,h,6,'grid','theatre')
        elif site=='linglong' and style in ('wall','screen'):
            window(f,h,4,'ice','garden')
        elif site=='tingyu' and style=='bench':
            window(f,h,4,'ting','flower')
        elif site=='tingyu' and not side and style in ('front','open'):
            folded(f,h,'ting','flower',.488,1.033)
        elif site=='daoying' and style=='bench':
            window(f,h,4,'long','bamboo')
            inside_rail(f)
        elif site=='daoying' and style=='screen':
            window(f,h,4,'grid','bamboo')
        elif site=='haitang' and style=='screen':
            window(f,h,4,'ting','flower')
        elif site=='liuting' and style=='screen':
            window(f,h,4,'emerald')
        elif site=='liuting' and style=='front':
            liuting_hood(f,h)
        elif site=='canglang' and f.normal.z<-.9 and style=='bench':
            window(f,h,4,'cloud','garden')
        elif site=='furong':
            if side:
                f.slab(0,h-.112,h+.026,f.w-.12,.181,TIMBER,0,INK)
                f.slab(0,h-.116,h-.089,f.w-.16,.193,WOOD)
            bracket(f,h-(.114 if side else 0),f.w-.178,'lotus')
        elif site=='taying':
            bracket(f,h,f.w-.143,'oct')
        elif site=='yiliang' and style=='short':
            bracket(f,h,f.w-.143,'lotus')
        elif site=='fan' and style=='open':
            fan_return(f,h)
        elif site=='fan' and style in ('front','bench'):
            bracket(f,h,f.w-.168,'lotus')
        else:
            continue
        bays[i]='made:'+style
    if y:
        return
    if site=='lanxue':
        pair_of_screens(m,-1.586,1.061,3.936,height,'panorama','bamboo')
        lanxue_furniture(m)
    if site=='daoying':
        pair_of_screens(m,-2.31,1.044,3.556,height,'ginkgo','bamboo')
    if site=='furong':
        furong(m,height)
