"""Draw the estate's original shallow-relief panels, entirely offline.

Blender 5 --background --factory-startup -t 1 --python tools/estate_reliefs.py
Optional suffix: -- --study B. The file is then written under screens.

These are drawings for the walk, not copies of historic carvings, signatures
or paintings. The landscape, individual leaves and figures have local seeds.
"""
from pathlib import Path
from math import cos, sin, pi, sqrt, floor, ceil
from random import Random
import sys
import numpy as np
import bpy

root=Path(__file__).resolve().parents[1]
out=root/'public/models'
if '--' in sys.argv:
    args=sys.argv[sys.argv.index('--')+1:]
    if len(args)!=2 or args[0]!='--study' or not args[1].isalnum():
        raise ValueError('Expected --study and an alphanumeric study name')
    out=root/'screens'/('estateCraft'+args[1])
    out.mkdir(parents=True,exist_ok=True)


class Inlay:
    """A two-times supersampled height field. The sides of a cut pick up
    the same light as the top instead of being outlined with black ink."""
    def __init__(self,w,h,seed,fill):
        self.w,self.h=w,h
        self.random=Random(seed)
        self.z=np.full((h*2,w*2),fill,np.float32)
        self.baseline=fill
        self.seed=seed

    def polygon(self,xy,tone):
        # Scan conversion with a half-open convention at a shared corner.
        edges={}
        for i,(x,y) in enumerate(xy):
            a,b=xy[i-1]
            x,y,a,b=x*2,y*2,a*2,b*2
            if b==y:
                continue
            if b>y:
                x,y,a,b=a,b,x,y
            for j in range(max(0,ceil(b)),min(self.h*2,ceil(y))):
                edges.setdefault(j,[]).append(a+(x-a)*(j-b)/(y-b))
        for j,xs in edges.items():
            xs.sort()
            for i in range(1,len(xs),2):
                lo,hi=max(0,ceil(xs[i-1])),min(self.w*2,ceil(xs[i]))
                if lo<hi:
                    self.z[j,lo:hi]=tone

    def line(self,xy,width,tone,fade=1):
        for j,(x,y) in enumerate(xy[1:]):
            a,b=xy[j]
            length=max(.002,2*sqrt((a-x)**2+(b-y)**2))
            p,q=(b-y)/length,(x-a)/length
            u=width*(1+(fade-1)*j/(len(xy)-1))
            v=width*(1+(fade-1)*(j+1)/(len(xy)-1))
            self.polygon([(a+p*u,b+q*u),(x+p*v,y+q*v),
                          (x-p*v,y-q*v),(a-p*u,b-q*u)],tone)

    def oval(self,x,y,rx,ry,tone,rotation=0):
        a,b=cos(rotation),sin(rotation)
        steps=12 if rx<7 else 20
        points=[]
        for j in range(steps):
            t=j*2*pi/steps
            u,v=rx*cos(t),ry*sin(t)
            points.append((x+a*u-b*v,y+b*u+a*v))
        self.polygon(points,tone)

    def leaf(self,x,y,angle,length,width,tone):
        c,s=cos(angle),sin(angle)
        bend=width*(self.random.random()-.5)*1.5
        points=[]
        params=[(0,0),(.17,.33),(.39,.53),(.62,.414),(.93,.119),
                (1,0),(.747,-.161),(.52,-.39),(.28,-.464)]
        for t,q in params:
            cross=q*width+bend*sin(t*pi)
            points.append((x+length*t*c-cross*s,y+length*t*s+cross*c))
        self.polygon(points,tone)
        if width>8:
            self.line([(x,y),(x+length*.413*c-bend*s,y+length*.413*s+bend*c),
                       (x+length*.93*c,y+length*.93*s)],1.14,tone-.119,.19)

    def print(self,palette,grain_scale=1.):
        img=self.z.reshape(self.h,2,self.w,2).mean(axis=(1,3))
        y,x=np.mgrid[0:self.h,0:self.w].astype(np.float32)
        rng=np.random.default_rng(self.seed)
        grain=(.35*np.sin(.033*y+.029*x)+.18*np.sin(.19*y+.09*x)+
               .059*np.sin(.87*y+.37*x)+.031*rng.normal(size=x.shape))
        knots=np.cos((x*.087+grain)*3.1)+.46*np.sin(x*2.847+grain*5.46)
        age=1.72*knots+1.63*grain+1.94*rng.normal(size=x.shape)
        raw=(img*4+np.roll(img,1,0)+np.roll(img,-1,0)+np.roll(img,1,1)+np.roll(img,-1,1))/8
        dx=np.roll(raw,1,1)-np.roll(raw,-1,1)
        dy=np.roll(raw,1,0)-np.roll(raw,-1,0)
        highlight=-(dx*.34+dy*.657)*161
        edge=np.maximum(0,np.roll(raw,2,1)+np.roll(raw,2,0)-2*raw)
        light=highlight+grain_scale*age-17*edge
        rgb=np.empty((self.h,self.w,3),np.uint8)
        for k in range(3):
            result=np.interp(raw,[0,.285,.63,1],[p[k] for p in palette])
            rgb[:,:,k]=np.clip(result+light*(1-k*.135),1,255)
        return rgb


lacquer=((31,17,14),(68,35,23),(143,80,40),(218,164,96))
brass=((28,18,14),(71,41,25),(146,99,49),(213,179,117))
gingko=((43,26,17),(87,53,28),(145,98,59),(194,149,96))
boxwood=((50,27,16),(94,51,29),(157,93,44),(209,154,85))


def cliff(p,x,y,w,h,tone):
    rnd=p.random.random
    arc=[(x-w*.52,y),(x-w*.411,y-h*.377),(x-w*.336,y-h*.433),
         (x-w*.32,y-h*.6),(x-w*.154,y-h*.67),(x-w*.122,y-h*.931),
         (x-w*.047,y-h),(x+w*.24,y-h*.764),(x+w*.259,y-h*.579),
         (x+w*.43,y-h*.381),(x+w*.39,y-h*.16),(x+w*.5,y)]
    p.polygon(arc,tone)
    p.line(arc,1.53,tone+.164)
    for i in range(1,len(arc)-1):
        a,b=arc[i]
        line=[(a,b)]
        for j in range(4):
            a+=(rnd()-.67)*w*.11
            b+=h*(.052+.146*rnd())
            if b>=y:
                break
            line.append((a,b))
        p.line(line,2.13,.175+tone*.23,.14)
        p.line([(u+1.6,v) for u,v in line],.99,tone+.19,.2)


def tree(p,x,y,h,pine=False):
    rr=p.random.random
    stem=[(x,y)]
    swing=.189*(rr()-.5)
    for k in range(1,7):
        stem.append((x+h*(swing*k/6+.104*sin(k*.967+x)),y-h*k/7))
    p.line(stem,max(2,h*.049),.731,.268)
    p.line([(a-.817,b) for a,b in stem],1.15,.939,.43)
    for i in range(2,7):
        a,b=stem[i]
        for q in [-1,1]:
            length=h*(.147+.281*rr())*(.649 if i>5 else 1)
            u,v=a+q*length,b-(rr()*.134+.033)*h
            path=[(a,b),(a+q*.241*length,b-h*.054),(u-q*length*.27,v-h*.013),(u,v)]
            p.line(path,1.91+.01*h,.637,.47)
            for j in range(3 if pine else 7):
                cx=u+q*h*.151*(rr()-.6)
                cy=v-h*.15*rr()
                if pine:
                    p.oval(cx,cy,h*(.061+.082*rr()),h*.039,.43)
                    for k in range(12):
                        angle=-pi*k/11
                        p.line([(cx,cy),(cx+h*.102*cos(angle),cy+h*.058*sin(angle))],
                               1.12,.56+.301*rr(),.411)
                else:
                    p.oval(cx,cy,h*.082,h*.088,.32+rr()*.156)
                    for k in range(4):
                        p.oval(cx+h*.186*(rr()-.5),cy+h*.141*(rr()-.62),
                               h*.023,h*.014,.52+.257*rr(),-q*.918)


def house(p,x,y,w,h,tower=False):
    def fac(u,v):
        return x+w*u,y-h*v
    def polygon(points,t):
        p.polygon([fac(*a) for a in points],t)
    def stroke(points,width,t):
        p.line([fac(*a) for a in points],width,t)
    def roof(base):
        polygon([(-.598,base+.11),(-.418,base+.13),(-.289,base+.328),
                 (.237,base+.402),(.448,base+.243),(.602,base+.228),
                 (.506,base+.157),(-.296,base-.044)],.339)
        for k in range(15):
            u=k/14
            stroke([(-.276+.544*u,base+.329+.076*u),
                    (-.397+.812*u,base+.031+.18*u)],1.16,.568)
        stroke([(-.598,base+.11),(-.505,base+.021),(-.33,base-.04),
                (.381,base+.112),(.516,base+.169),(.602,base+.228)],2.34,.946)
        stroke([(-.333,base+.39),(-.271,base+.332),(.238,base+.414),(.293,base+.494)],
               1.832,.888)
    def storey(base):
        polygon([(-.395,base+.012),(.411,base+.165),(.411,base+.568),
                 (-.395,base+.438)],.186)
        for t in range(6):
            u=t/5-.5
            y0=base+.09+u*.156
            stroke([(u*.825,y0),(u*.825,y0+.401)],2.23,.8)
            for i in range(1,4):
                if t<5:
                    stroke([(u*.825+i*.041,y0+.071),(u*.825+i*.041,y0+.354)],
                           .813,.521)
        for dy in (0,.094,.379):
            stroke([(-.457,base+dy),(.459,base+.168+dy)],1.516,.759)
        roof(base+.414)
    if tower:
        storey(.516)
    storey(0)
    stroke([(-.502,-.022),(.481,.146)],3.893,.867)


def lake_scene(seed):
    p=Inlay(1536,456,seed,.117)
    rnd=p.random.random
    for row in range(4):
        arc=[]
        for i in range(200):
            t=i/199
            u=t*1536
            d=29*sin(t*16+row*.725)+8*sin(t*81+row)+6*sin(t*38+row*.488)
            arc.append((u,52+row*19+d+6*rnd()))
        p.polygon(arc+[(1536,174),(0,174)],.178+row*.025)
        p.line(arc,1.48,.417+row*.054)
    for i in range(53):
        x=rnd()*1536
        tree(p,x,123+45*rnd(),28+41*rnd(),i%4==2)
    for i in range(360):
        x,y=1+1533*rnd(),174+271*rnd()
        w=(.096+rnd())*49
        p.line([(x-w*.521,y),(x+w*.55,y-.526)],.69+.913*rnd(),.245+.171*rnd(),.19)
    def island(x,y,rx,ry):
        c=[(x+rx*cos(j*pi/50),y+ry*sin(j*pi/50)+2.547*rnd()) for j in range(101)]
        p.polygon(c,.209)
        p.line(c,1.902,.744)
        for i in range(26):
            a=i*pi/25
            cliff(p,x+rx*cos(a),y+ry*sin(a)-.8,rx*(.075+.127*rnd()),4+ry*rnd()*.598,.379+.111*rnd())
    island(778,159,825,42)
    for i,(x,w,h) in enumerate([(90,103,48),(196,126,72),(299,92,45),(505,131,61),
                                (690,116,67),(799,77,49),(971,152,79),(1145,109,79),
                                (1312,142,58),(1467,127,63)]):
        house(p,x,177+12*rnd(),w,h,i in (1,6,9))
    for x,y,w,h in [(121,279,144,45),(534,244,146,37),(777,245,114,31),
                    (1262,279,162,47),(1468,329,111,52)]:
        island(x,y,w,h)
        for k in range(7):
            tree(p,x+w*(1.64*rnd()-.821),y+h*.52*rnd(),48+71*rnd(),k%2==1)
        house(p,x,y+11,w*.713,h*1.459)
    for x,y,w in [(275,277,130),(654,248,39),(892,250,212),(1036,255,96),(1403,311,118)]:
        line=[(x+w*i/25,y-.17*w*sin(i*pi/25)) for i in range(26)]
        p.line(line,max(4,w*.052),.719)
        p.line([(a,b-8.18) for a,b in line],1.792,.798)
        for a,b in line[::3]:
            p.line([(a,b),(a,b-11)],2.153,.879)
    for start in (0,797,1486):
        island(start,430,311,62)
        for i in range(14):
            tree(p,start+403*rnd()-192,414+49*rnd(),61+93*rnd(),i%5<2)
        house(p,start,431,211,107)
    for i in range(7):
        x,y=306+147*i,322+35*rnd()
        for j in range(7):
            u=x+78*rnd()-39
            p.oval(u,y+18*rnd(),6+8*rnd(),2+3*rnd(),.383+rnd()*.45)
            if j%3==1:
                p.line([(u,y+5),(u+4,y-14)],1.06,.678)
                for k in range(-2,3):
                    p.leaf(u+4,y-14,-pi/2+k*.37,9,4,.84)
    return p.print(lacquer)


def bamboos(seed,incised=False):
    p=Inlay(1536,456,seed,.624 if incised else .081)
    rand=p.random.random
    for i in range(18):
        foot=(i+.3+rand()*.542)*1536/18
        side=1 if rand()>.47 else -1
        lean=side*(.191+rand()*.738)
        y,h=497,288+291*rand()
        shade=.298+rand()*.17 if incised else .32+rand()*.308
        radius=3.35+rand()*4.18
        for node in range(7):
            rise=(.123+rand()*.079)*h
            bend=lean*(.817+rand()*.303)
            a,b=foot+bend*rise,y-rise
            p.line([(foot,y),(a,b)],radius,shade,.842)
            p.line([(foot+1,y),(a+1,b)],radius*.268,shade+.166,.84)
            p.line([(a-radius*.749,b-bend*radius*.749),(a+radius*.749,b+bend*radius*.749)],
                   2.921,shade-.111)
            if node and rand()>.196:
                sign=1 if rand()>.5 else -1
                angle=sign*(.438+.738*rand())-pi/2
                length=44+119*rand()
                path=[]
                for j in range(5):
                    t=j/4
                    path.append((a+cos(angle)*length*t,b+sin(angle)*length*t+31*t*t))
                p.line(path,2.46,shade,.19)
                for j,(x,v) in enumerate(path[1:]):
                    u=angle+.73*j*sign/4
                    for k in range(4):
                        direction=u+sign*((k/3-.5)*1.537+.512*rand())
                        tone=.129+.193*rand() if incised else .42+.425*rand()
                        p.leaf(x,v,direction,25+49*rand(),5+7*rand(),tone)
            foot,y=a,b
            radius*=.924
            if y<0:
                break
    return p.print(gingko if incised else brass)


def individual(i,kind):
    p=Inlay(170,170,12577+173*i+len(kind),.135)
    rnd=p.random.random
    # An inner rounded bead and a shallower filed edge keep the field distinct
    # from its timber surround even on a very oblique approach.
    for at,width,tone in [(7,4,.438),(11,1.7,.291)]:
        a,b=at,170-at
        p.line([(a,a),(a,b),(b,b),(b,a),(a,a-1)],width,tone)
    if kind in ('garden','landscape'):
        for j in range(3):
            x=31+108*rnd()
            cliff(p,x,104+j*8,96,43+38*rnd(),.324+j*.032)
        house(p,61+58*rnd(),127,79+23*rnd(),51,i%2==1)
        tree(p,30+109*(i%2),139,87+rnd()*14,i%3!=1)
        for j in range(9):
            x=31+91*rnd()
            y=137+12*rnd()
            p.line([(x,y),(x+18*(rnd()+.52),y-1)],1.43,.563)
    else:
        for j in range(7):
            x=83+(rnd()-.5)*28
            y=118
            a=-pi/2+1.991*(rnd()-.5)
            size=54+36*rnd()
            stem=[]
            for t in [0,.2,.4,.6,.8,1]:
                u=x+cos(a)*size*t+8*sin(t*6+j)
                b=y+sin(a)*size*t
                stem.append((u,b))
            p.line(stem,1.667,.695,.28)
            for u,v in stem[1:4]:
                p.leaf(u,v,a+1.548*(rnd()-.5),12+28*rnd(),5+4*rnd(),.408+.32*rnd())
            if j%2==0 or kind!='orchid':
                x,y=stem[-1]
                petals=5+i%4
                for k in range(petals):
                    angle=k*2*pi/petals
                    p.oval(x+8*cos(angle),y+8*sin(angle),6,4.67,.71+.12*rnd(),angle)
                p.oval(x,y,4.85,4.85,.44)
                p.oval(x,y,2.461,2.461,.88)
        p.polygon([(38,111),(132,111),(111,143),(59,143)],.467)
        p.line([(38,111),(132,111)],7,.697)
        p.line([(58,140),(112,140)],6,.596)
        p.line([(55,146),(115,146)],3.929,.352)
        p.line([(49,117),(121,117)],2,.208)
        for k in range(7):
            x=62+k*8
            p.line([(x,125),(x+4,131),(x+8,125)],1.72,.659)
    return p.print(lacquer)


def miniature(i):
    """An original album of garden conversations, with no copied plates."""
    p=Inlay(170,170,7248+i*931,.25)
    rnd=p.random.random
    y=107+14*rnd()
    x=48+66*rnd()
    # One distant gate, a low court wall, weathered timbers, and a pair of
    # small robed figures with different gestures in each of the 48 leaves.
    if i%4 in (0,1):
        house(p,x,y,108+36*rnd(),69+13*rnd(),False)
    elif i%4==2:
        path=[(x+46*cos(pi*j/18),y-58*sin(pi*j/18)) for j in range(19)]
        p.line(path,14,.61)
        p.line(path,8,.362)
        p.line(path,3,.677)
    else:
        for a in [21,125]:
            cliff(p,a,y,72,57+30*rnd(),.478)
        house(p,74,y-9,56,29,True)
    p.line([(11,y),(159,y-15)],6,.454)
    p.line([(11,y-3),(159,y-18)],2,.734)
    tree(p,21+115*(i%2),y+16,87+34*rnd(),i%3==0)
    for k in range(3):
        cliff(p,23+137*rnd(),141+9*rnd(),26+11*rnd(),27*rnd()+11,.49)
    for side in [-1,1]:
        size=.93+.225*rnd()
        center=(47 if side==-1 else 107)+18*rnd()
        fx=center
        fy=141+7*rnd()
        def pt(a,b):
            return (fx-side*size*a,fy-size*b)
        robe=[pt(*a) for a in [(-18,0),(-14,22),(-19,33),(-10,46),
                               (0,52),(10,42),(16,16),(14,3),(2,-1)]]
        p.polygon(robe,.726 if side==-1 else .606)
        p.line(robe+[robe[0]],2,.279)
        for k in range(3):
            p.line([pt(k*6-7,3),pt(k*5-6,19),pt(k*4-8,32)],1.421,.334)
        offer=29+18*rnd()
        sleeve=[pt(0,44),pt(11,35),pt(22,offer),pt(18,20),pt(0,27)]
        p.polygon(sleeve,.792)
        p.line(sleeve,1.812,.406)
        p.oval(*pt(1,54),7.986*size,9.637*size,.842)
        p.oval(*pt(-3,59),8.716*size,6.182*size,.251)
        p.oval(*pt(-7,65),5.813*size,4.639*size,.198)
        p.line([pt(-6,61),pt(-1,58),pt(7,59)],1.537,.538)
        p.line([pt(3,56),pt(7,56)],1.428,.184)
        p.oval(*pt(21,offer+1),3.509*size,2.41*size,.754)
    for inset,tone in [(3,.503),(6,.146),(9,.588)]:
        a,b=inset,170-inset
        p.line([(a,a),(b,a),(b,b),(a,b),(a,a)],3,tone)
    return p.print(boxwood)


def cloud_stone(seed):
    """Veins and pale inclusions in four individual slabs of Dali stone.
    Distort different beds by the same fault, with finer noise at the cut."""
    rng=np.random.default_rng(seed)
    y,x=np.mgrid[0:340,0:127].astype(np.float32)
    x=x/126
    y=y/339
    def band(u,v,frequency):
        r=rng.uniform(-1,1,(256,256))
        a,b=u*frequency,2*v*frequency
        i=np.floor(a).astype(int)
        j=np.floor(b).astype(int)
        p,q=a-i,b-j
        p=p*p*(3-2*p)
        q=q*q*(3-2*q)
        lo=r[j%256,i%256]*(1-p)+r[j%256,(i+1)%256]*p
        hi=r[(j+1)%256,i%256]*(1-p)+r[(j+1)%256,(i+1)%256]*p
        return lo*(1-q)+hi*q
    fault=.15*band(x,y,1.43)+.064*band(x,y,3.12)+.031*band(x,y,5.1)
    beds=.139*x+y+fault+.046*np.sin(11*y+.57*x+fault*7.12)
    u=x+fault*.61+.153*band(x,y,2.14)
    grain=band(u,beds,29)+.512*band(x,y,59)
    beds+=.019*band(u,beds,8.64)+.0079*band(x,y,17.32)+.00413*grain
    stone=.753+.119*band(u,y,3.14)+.08*band(x,beds,9.22)
    for level,size,amount in [(.237,.063,.2),(.411,.113,.39),(.518,.067,.213),
                              (.668,.081,.5),(.916,.163,.403)]:
        diff=(beds-level+.189*band(u,y,1.43))/size
        stone-=amount*np.exp(-diff*diff)*(1+.472*band(x,y,4.56))
        stone+=.127*np.exp(-((diff-.541)*6.63)**2)
        stone-=.166*np.exp(-((diff+.713)*8.72)**2)
    grain=6.91*grain+4.271*rng.normal(size=x.shape)
    a=np.clip(stone,.041,.968)
    veins=band(u,beds,4.99)
    rgb=np.stack([54+180*a+veins*12,58+169*a+veins*5,53+151*a-veins*4],axis=2)
    return np.clip(rgb+grain[:,:,None],0,255).astype(np.uint8)


def main():
    sheet=np.zeros((2048,2048,3),np.uint8)
    sheet[:456,:1536]=lake_scene(1945)
    sheet[456:912,:1536]=bamboos(4853)
    sheet[912:1368,:1536]=bamboos(7879,True)
    for j,name in enumerate(['garden','landscape','flower']):
        for i in range(6):
            y=170*(j*2+i//3)
            x=1536+170*(i%3)
            sheet[y:y+170,x:x+170]=individual(i,name)
    for i in range(4):
        x=1536+127*i
        sheet[1020:1360,x:x+127]=cloud_stone(5873+785*i)
    for i in range(48):
        x,y=170*(i%12),1368+170*(i//12)
        sheet[y:y+170,x:x+170]=miniature(i)
    scene=bpy.context.scene
    scene.view_settings.view_transform='Standard'
    scene.render.image_settings.file_format='WEBP'
    scene.render.image_settings.quality=96
    scene.render.image_settings.color_mode='RGB'
    image=bpy.data.images.new('厅堂漆雕 · 山水竹石与戏文',width=2048,height=2048,alpha=False)
    image.colorspace_settings.name='sRGB'
    rgba=np.ones((2048,2048,4),np.float32)
    rgba[:,:,:3]=sheet[::-1]/255
    image.pixels.foreach_set(rgba.ravel())
    file=out/'estate-reliefs.webp'
    image.save_render(str(file),scene=scene)
    print(file,file.stat().st_size)


if __name__=='__main__':
    main()
