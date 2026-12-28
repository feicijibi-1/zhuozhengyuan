"""Build five local-space roof assemblies in a clean Blender background session.

With Blender 5 run: blender -b --factory-startup --python tools/garden_roofs.py
Use -- eaves17name to stage an optional local A/B export under screens.
Coordinates in the builders are (east, height, south), in metres, measured
from column feet. Each named mesh retains local origin (0, 0, 0) in glTF.
On Blender 5.3 the final file uses EXT_meshopt_compression. For Blender
installations without the encoder the equivalent plain glTF is retained.
"""
from pathlib import Path
import json
import struct
import re
import sys
import tempfile
from math import pi, sin, cos, sqrt
from mathutils import Vector

import bpy
import numpy as np


ROOT = next(p for p in Path(__file__).resolve().parents if (p/'tools/garden_roofs.py').is_file())
BLEND = ROOT / 'models/garden_roofs.blend'
GLB = ROOT / 'public/models/garden_roofs.glb'
if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--')+1:]
    if len(args)!=1 or not re.fullmatch('eaves17[A-Za-z0-9_-]+',args[0]):
        raise ValueError('Expected a study name beginning with eaves17')
    folder=ROOT/'screens'/args[0]
    folder.mkdir(exist_ok=False,parents=True)
    BLEND,GLB=folder/BLEND.name,folder/GLB.name

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = '苏式小青瓦 · 五景屋顶'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.
scene.view_settings.view_transform = 'AgX'

TILES=(.018,.398)
WOOD=(.418,.548)
TIMBER=(.565,.639)
RIDGE=(.654,.734)
PLASTER=(.752,.814)
LIME=(.835,.946)
CARVING=(.835,.946)
SIDES=(-1,1)
UP=Vector((0.,1.,0.))
def v(x,y,z):
    return Vector((x,y,z))


def atlas(detailed=False):
    """One packed atlas: pan and roll tile overlaps, soffit boards, chestnut
    grain, ridge courses, whitewash and the two moulded eave tile faces.
    Texture rows run bottom up, matching Blender's UV convention.
    """
    n=1024
    rng=np.random.default_rng(1509)
    y,x=np.mgrid[0:n,0:n].astype(np.float32)/n
    def noise(nx,ny):
        a=rng.uniform(-1,1,(ny,nx))
        u,v=x*nx,y*ny
        i,j=u.astype(int),v.astype(int)
        u,v=u-i,v-j
        def row(k):
            return a[k,i]*(1-u)+a[k,(i+1)%nx]*u
        return row(j)*(1-v)+row((j+1)%ny)*v
    grit=rng.normal(0,1,x.shape)
    age=noise(7,9)+.57*noise(17,43)+.46*noise(64,96)
    pits=noise(129,107)+grit*.37
    rgb=np.zeros((n,n,4),np.float32)
    rgb[:,:,3]=1
    def paint(mask,base,tone):
        for k,c in enumerate(base):
            rgb[:,:,k][mask]=(c+tone)[mask]
    # Overlapping tile courses with a little kiln-to-kiln variation, mineral
    # bloom at the tail and darker streaks following the drainage channels.
    u=x*12
    w=(y-TILES[0])/(TILES[1]-TILES[0])*32
    profile=(u+.5)%1-.5
    v=(w+.27*(abs(profile)<.23)+.13*profile*profile+.035*age)
    a=rng.uniform(-1,1,(34,24))
    firing=a[(np.floor(v).astype(int)%34),np.floor(2*u+.5).astype(int)%24]
    q=v%1
    shade=6*firing+6*age+3*pits+4*grit
    shade+=14*np.exp(-((q-.91)/.07)**2)-20*np.exp(-((q-.035)/.064)**2)
    shade-=12*np.exp(-((abs(profile)-.25)/.048)**2)
    shade+=7*np.cos(2*pi*profile)+np.maximum(0.,age-1.1)*9
    paint(y<.407,(65,71,73),shade)
    if detailed:
        runoff=noise(71,6)
        bloom=np.clip(noise(25,18)+age*.37-.71,0,1)
        overlap=12*np.exp(-((q-.903)/.085)**2)-13*np.exp(-((q-.032)/.065)**2)
        glint=11*np.exp(-((profile+.089)/.12)**2)
        tone=shade+6*firing+10*runoff+overlap+glint+12*bloom
        paint(y<.407,(66,71,74),tone*.88)
        rgb[:,:,1]+=bloom*(y<.407)*4
        rgb[:,:,2]-=bloom*(y<.407)*8
    # Cypress boarding under the eaves, darkened joints and a rubbed edge.
    grain=4*noise(127,9)+7*noise(57,4)+2*grit+2.6*age
    plank=(x*8)%1
    gap=-28*np.exp(-((plank-.014)/.022)**2)+7*np.exp(-((plank-.061)/.029)**2)
    paint((y>=.407)&(y<.555),(106,62,42),grain+gap)
    paint((y>=.555)&(y<.647),(83,44,32),grain+4*np.sin(278*x+age))
    brick=(x*17+.5)%1
    roll=6*np.sin((y-.654)*pi*49)+4*age+3*pits+3*grit
    paint((y>=.647)&(y<.743),(71,77,77),roll-17*np.exp(-((brick-.02)/.022)**2))
    paint((y>=.743)&(y<.826),(223,217,199),5*age+4*pits+4*grit)
    paint(y>=.826,(82,88,86),8*age+4*pits+4*grit)
    for index in range(0 if detailed else 2):
        dx=(x-.173-index*.19)/.063
        dy=(y-.908)/.063
        r=np.sqrt(dx*dx+dy*dy)
        t=np.arctan2(dy,dx)
        # A shallow eight-petal rosette and the lotus-tipped drip moulding.
        if index==0:
            relief=.75*np.exp(-((r-.85)/.042)**2)+np.exp(-((r-.18)/.06)**2)
            relief+=np.exp(-((r-.48-.17*np.cos(8*t))/.065)**2)
        else:
            relief=np.exp(-((r-.44-.18*np.cos(5*t+1.55))/.077)**2)
            relief+=.8*np.exp(-((np.abs(dx)-.84*(dy* .51+.62))/.052)**2)
        paint((abs(dx)<1.2)&(abs(dy)<1.2),(74,78,75),
              10*relief+51*(relief-np.roll(relief,2,axis=0))+grit*4)
    if detailed:
        # All members carry their U direction along the timber. Preserve the
        # metre direction for the in-game wood scan as well as the Blender atlas.
        drift=noise(5,13)*.29+noise(17,27)*.12+noise(61,53)*.035
        summer=np.sin((y*212+drift)*pi)
        grain=noise(7,103)*7+noise(12,237)*5+noise(33,458)*5+2*grit+3.7*age
        grain+=4*summer-4.6*np.maximum(0.,summer)**6
        grain-=np.minimum(1.,np.maximum(0.,noise(53,346)-.42)*2)*12
        paint((y>=.407)&(y<.490),(98,59,42),grain)
        paint((y>=.555)&(y<.647),(79,44,31),grain+3*age)
        # Quarter-sawn rafters expose the ends of the growth rings. Each
        # end has its own piece of this long strip, not a square global stamp.
        dx=(x*13)%1-.5
        dy=(y-.522)*13
        core=np.sqrt((dx+.24+.19*np.sin(25*x))**2+(dy*.87+.39)**2)
        rings=22*core+drift*1.75+grit*.024
        endgrain=4*age+grit*4+8*np.sin(rings*pi)-13*np.maximum(0.,np.cos(rings*pi))**8
        endgrain-=11*np.maximum(0.,noise(47,92))
        paint((y>=.490)&(y<.555),(97,59,40),endgrain)

        # The narrow bedding strips follow the ridge rather than cutting
        # through the plaster or the rosette swatches below. Uneven white
        # deposits are stronger on the plain lime fillets.
        remnant=np.maximum(0.,noise(43,11)+.52*age-.46)
        seam=((x*13+.03*pits+.5)%1)
        roll=4*np.sin((y-.654)*pi*37)+6*age+4*pits+4*grit
        shade=roll-28*np.exp(-((seam-.052)/.043)**2)+13*np.exp(-((seam-.11)/.036)**2)
        paint((y>=.647)&(y<.743),(65,71,73),shade+7*remnant)
        paint(y>=.826,(94,96,96),8*age+4*pits+4*grit+15*remnant)
        # Four impressions of the same mould. Recesses stay charcoal and
        # only the rubbed edges catch the light. The first channel of each
        # pair is the cover tile; the second is its pendant pan.
        for index in range(8):
            dx=(x-(index+.5)/8)/.050
            dy=(y-.934)/.050
            r=np.sqrt(dx*dx+dy*dy)
            t=np.arctan2(dy,dx)
            clay=noise(47,59)
            if index<4:
                # Eight petals, low seed boss and a narrow double bead.
                petal=np.cos(8*t+.13*pits+.12*index)
                relief=.89*np.exp(-((r-.849)/.047)**2)
                relief+=.44*np.exp(-((r-.716)/.022)**2)
                relief+=.77*np.exp(-((r-.188)/.042)**2)
                relief+=.54*np.exp(-((r-.414-.179*petal)/.073)**2)
                relief+=.59*np.exp(-((r-.423)/.206)**2)*(.5+.5*petal)
                shade=-22*np.exp(-((r-.641)/.076)**2)-16*np.exp(-((r-.972)/.060)**2)
                shade-=23*np.maximum(0.,np.minimum(1.,(r-.984)*9))
            else:
                rose=np.cos(5*t+1.571)
                relief=.87*np.exp(-((r-.266-.092*rose)/.069)**2)
                relief+=np.exp(-((np.abs(dx)-.84*(.52*dy+.56))/.05)**2)
                relief+=.78*np.exp(-((dy-.17-abs(dx)**2*.18)/.046)**2)
                relief+=.66*np.exp(-((r-.105)/.038)**2)
                shade=-16*abs(dx)-18*np.maximum(0.,dy)
            wear=np.clip(.87+.41*clay+.12*age-.052*(index%4),.23,1)
            light=(31*relief+47*(relief-np.roll(relief,2,axis=0)))*wear
            colour=5.8*grit+5*pits+9*age+3.6*remnant+6*clay+shade
            mask=(abs(dx)<1.245)&(abs(dy)<1.209)
            paint(mask,(79,84,85),light+colour)
    rgba=np.clip(rgb/255.,0,1)
    rgba[:,:,3]=1.
    image=bpy.data.images.new('小青瓦与栗色椽望',width=n,height=n,alpha=False)
    image.colorspace_settings.name='sRGB'
    image.pixels.foreach_set(rgba.reshape(-1))
    image.file_format='PNG'
    image.pack()
    mat=bpy.data.materials.new('江南小青瓦 · 灰泥 · 栗木')
    if not mat.node_tree:
        mat.use_nodes=True
    tree=mat.node_tree
    shade=tree.nodes.get('Principled BSDF')
    shade.inputs['Roughness'].default_value=.81
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image
    tex.location=(-390,300)
    tree.links.new(tex.outputs['Color'],shade.inputs['Base Color'])
    return mat


MAT=atlas(detailed=__name__=='__main__')
ROOFS={}
def uv(band,u,t):
    if __name__=='__main__':
        if band==WOOD:
            return (u,.417+t*.065)
        if band==LIME:
            return (u,.832+t*.032)
    if band==LIME:
        u=.52+.43*u
    return (u,band[0]+t*(band[1]-band[0]))


class Model:
    def __init__(self,name,detailed=False):
        self.name=name
        self.detailed=detailed
        self.points=[]
        self.faces=[]
        self.uv=[]
        self.cap_uv={}
        self.weld={}
        self.smooth=[]
        self.sections={}
        self.section('瓦面')

    def section(self,name):
        self.active=self.sections.setdefault(name,[])

    def vertex(self,p,tc):
        i=len(self.points)
        self.active.append(i)
        self.points.append((p.x,-p.z,p.y))
        self.uv.extend(tc)
        return i

    def face(self,face,smooth=False):
        self.faces.append(face)
        self.smooth.append(smooth)

    def join(self,a,b,smooth=False):
        for j in range(1,len(a)):
            self.face((a[j-1],a[j],b[j],b[j-1]),smooth)

    def surface(self,fn,nx,ny,band,s=1,t=1,smooth=True,underside=False):
        last=None
        for j in range(ny+1):
            row=[self.vertex(fn(i/nx,j/ny),uv(band,s*i/nx,t*j/ny)) for i in range(nx+1)]
            if last is not None:
                if underside:
                    self.join(row,last,smooth)
                else:
                    self.join(last,row,smooth)
            last=row

    def beam(self,path,r,h,band=TIMBER,rounded=0,close=True,orient=None):
        """Sweep an oval roll or a rectangular beam along an arbitrary curve."""
        up=orient if orient is not None else UP
        if rounded:
            coords=[(cos(i*2*pi/rounded)*r,sin(i*2*pi/rounded)*h) for i in range(rounded)]
        else:
            coords=[(-r,-h),(r,-h),(r,h),(-r,h)]
        last=None
        d=0.
        start=path[0]
        shift=(sin(start.x*17.21+start.z*13.968+start.y*7.27)*17.094)%1 if self.detailed else 0.
        for i,p in enumerate(path):
            a=path[max(i-1,0)]
            along=(path[min(i+1,len(path)-1)]-a).normalized()
            if abs(up.dot(along))>.98:
                up=along.orthogonal().normalized()
            side=up.cross(along).normalized()
            normal=along.cross(side)
            d+=(p-a).length
            row=[]
            for k,(u,w) in enumerate(coords):
                row.append(self.vertex(p+side*u+normal*w,uv(band,d*.38+shift,k/len(coords))))
            if last is None:
                if close:
                    self.face(row[::-1])
            else:
                self.join(last+[last[0]],row+[row[0]],rounded>0)
            last=row
        if close:
            self.face(last)

    def finish(self):
        mesh=bpy.data.meshes.new(self.name+' · 屋面与檐口')
        mesh.from_pydata(self.points,[],self.faces)
        mesh.update()
        mesh.polygons.foreach_set('use_smooth',self.smooth)
        indices=np.empty(len(mesh.loops),np.int32)
        mesh.loops.foreach_get('vertex_index',indices)
        uvmap=mesh.uv_layers.new(name='屋瓦展平')
        expanded=np.array(self.uv,dtype=np.float32).reshape((-1,2))[indices].reshape(-1)
        for face,coords in self.cap_uv.items():
            at=mesh.polygons[face].loop_start*2
            expanded[at:at+len(coords)*2]=np.reshape(coords,-1)
        uvmap.data.foreach_set('uv',expanded)
        mesh.materials.append(MAT)
        obj=bpy.data.objects.new(self.name,mesh)
        scene.collection.objects.link(obj)
        for group,ids in self.sections.items():
            if ids:
                obj.vertex_groups.new(name=group).add(ids,1.,'REPLACE')
        count=sum(len(f)-2 for f in self.faces)
        if self.detailed:
            ROOFS[self.name]=self
        print(self.name,'triangles:',count)
        return count


def clay_end(model,center,tangent,outward,scale,drip):
    """Roll face and pendant. Keep the return of the spent clay shell inside
    the same stamp as the face. Interpolating into the ridge strip would
    cross the white plaster atlas between the two strips."""
    seed=center.x*19.61+center.y*7.76+center.z*41.12
    swatch=int(4*((sin(seed)*8.13)%1))+int(drip)*4
    phase=.152*sin(seed*4.17)
    # The lip leans out just enough to throw water clear of the timber.
    radial=UP+outward*(.099+.047*sin(seed))
    def vertex(x,y,d,uv_scale=1.):
        return model.vertex(center+tangent*(x*scale)+radial*(y*scale)+outward*d,
                            ((swatch+.5)/8+.05*x*uv_scale,.934+.05*y*uv_scale))

    if drip:
        # The rolled sides die into the channel above the smaller pendant.
        outline=[(-1,.47),(-.885,-.021),(-.51,-.255),(-.228,-.533),(0,-.93),
                 (.228,-.533),(.51,-.255),(.885,-.021),(1,.47),(.48,.247),(0,.213),(-.48,.247)]
        edge=[vertex(x,y,.004-.081*max(0.,y)) for x,y in outline]
        middle=vertex(0,-.084,.013)
        for i in range(len(edge)):
            model.face((edge[i-1],edge[i],middle),True)
        # The back follows the same batten line as the fanned tiles above.
        back=[vertex(x,y,-.061+.014*abs(y),1.09) for x,y in outline[:9]]
        model.join(back,edge[:9],True)
        for row in [back,edge]:
            model.weld[row[3]]=row[2]
            model.weld[row[5]]=row[6]
        for i in [9,11]:
            model.weld[edge[i]]=edge[10]
    else:
        segments=8 if center.y>5.28 else 12
        outline=[]
        for i in range(segments):
            angle=2*pi*i/segments+phase
            r=1+.021*sin(i*6.98+seed)
            outline.append((cos(angle)*r,sin(angle)*r))
        back=[vertex(x,y,-.068,1.115) for x,y in outline]
        edge=[vertex(x,y,-.002) for x,y in outline]
        inner=[vertex(x*.85,y*.85,.0068) for x,y in outline]
        model.join(back+back[:1],edge+edge[:1],True)
        model.join(edge+edge[:1],inner+inner[:1],True)
        model.face(inner)
        for row in [back,edge,inner]:
            for i in range(1,segments,2):
                model.weld[row[i]]=row[i-1]


def eave_rafter(model,path,outward,seed):
    """Follow the pitch back to the purlin. On the exposed lower courses,
    bevel the tip and let the small end-grain facet fall in its own UV strip.
    """
    center=path[0]+outward*(.013+.0025*sin(seed))
    width=.0357+.0014*sin(31*seed)
    depth=.0398+.0012*cos(17*seed)
    if center.y>6.56:
        model.beam([center]+path[1:],width,depth,TIMBER)
        return
    across=UP.cross(outward)
    square=[(-1,-1),(1,-1),(1,1),(-1,1)]
    cut=.21
    profile=[(-1,-1+cut),(-1+cut,-1),(1-cut,-1),(1,-1+cut),
             (1,1-cut),(1-cut,1),(-1+cut,1),(-1,1-cut)]
    # Put the end-grain plane square to the plumb line, not to the slope.
    offset=(.50+int(13*((sin(seed)*17.34)%1)))/13
    def row(p,shape,d):
        return [model.vertex(p+across*(a*width)+UP*(b*depth),
                             uv(TIMBER,d,k/len(shape))) for k,(a,b) in enumerate(shape)]
    at=seed%1
    ring=row(center-outward*.0052,profile,at)
    # Keep end wood and long wood in their own bands at the arris.
    edge=row(center,[(a*.898,b*.898) for a,b in profile],at+.013)
    model.cap_uv[len(model.faces)]=[(offset+.0261*a,.522+.023*b) for a,b in profile]
    model.face(edge)
    for sample in [ring,edge]:
        for i in range(1,8,2):
            model.weld[sample[i]]=sample[i-1]
    model.join(ring+ring[:1],edge+edge[:1],True)
    shoulder=row(path[0]-outward*.086,square,at+.038)
    for k in range(4):
        a=2*k
        model.face((shoulder[k],ring[a+1],ring[a]))
        model.face((shoulder[k],shoulder[(k+1)%4],ring[(a+2)%8],ring[a+1]))
    last=shoulder
    for p in path[1:]:
        nxt=row(p,square,at+(p-center).length*.38)
        model.join(nxt+nxt[:1],last+last[:1])
        last=nxt
    model.face(last[::-1])


def tip(model,center,tangent,outward,scale,drip):
    """Embossed roll termination, or a hanging pointed tile below the pan."""
    if model.detailed:
        clay_end(model,center,tangent,outward,scale,drip)
        return
    # The hill pavilions use the older, two-impression atlas. Keep the
    # clay return on the same impression as the face. A side interpolated
    # to the ridge swatch would pass through a band of white plaster.
    seed=center.x*12.41+center.z*47.3+center.y*31.19
    slope=.073+.022*cos(seed*2.4)
    def struck(x,y,d,spread=1.):
        p=center+scale*(x*tangent+y*UP)+outward*(d+y*scale*slope)
        return model.vertex(p,(.173+int(drip)*.19+.063*x*spread,.908+.063*y*spread))
    if drip:
        outline=[(-1,.47),(-.87,.055),(-.621,-.256),(-.324,-.479),
                 (0,-.958+.032*cos(seed)),(.324,-.479),(.621,-.256),
                 (.87,.055),(1,.47),(.51,.285),(0,.252),(-.51,.285)]
        edge=[struck(x,y,.0032-.048*max(y,.0)) for x,y in outline]
        crest=struck(0,-.119,.010)
        for i in range(len(edge)):
            model.face((edge[i-1],edge[i],crest),True)
        heel=[struck(x,y,-.045+.014*abs(y),1.084) for x,y in outline[:9]]
        model.join(heel,edge[:9],True)
        return
    # Rounded arris, raised bead and an inset eight-petal face. A small
    # firing variation is confined to the clay, never to the eave line.
    n=16
    def ring(r,d,s):
        row=[]
        for i in range(n):
            t=2*pi*i/n+.052*cos(seed)
            k=r*(1.+.016*sin(seed+3*t)+.007*cos(6*t+seed*3.))
            row.append(struck(k*cos(t),k*sin(t),d,s/r))
        return row+[row[0]]
    back=ring(.964,-.052,1.122)
    lip=ring(1.,-.0015,.991)
    bead=ring(.865,.0047+.00084*sin(seed),.854)
    inner=ring(.748,.0014,.731)
    for a,b in ((back,lip),(lip,bead),(bead,inner)):
        model.join(a,b,True)
    model.face(inner[:-1])


def roof_face(model,fn,width,run,steps=9,trim=True,rafters=1.3,crown=False,curved=False):
    """The roof is a continuous corrugated sheet. Each exposed tile roll
    has a convex crest, sloping shoulders and a lower drainage channel."""
    count=max(8,round(width/.178))
    if model.detailed:
        count=max(8,round(width/.171))
    last=None
    for j in range(steps+1):
        t=j/steps
        if curved and t>.4:
            t=1-.6*((1-t)/.6)**1.47
        row=[]
        for i in range(count*4+1):
            u=i/(4*count)
            h=[.043,.012,0,.012][i%4]
            if model.detailed:
                pattern=min(i,4*count-i) if curved else i
                h=[.049,.015,0,.015][i%4]*(1+.06*sin(8.763*pattern))
            p=fn(u,t)+UP*(h*(1-t if crown else 1))
            row.append(model.vertex(p,uv(TILES,(i/4)/12,t*min(.984,run/5.92))))
        if model.detailed:
            for i in range(0,count*4,4):
                model.weld[row[i+1]]=row[i]
                model.weld[row[i+3]]=row[i+4]
        if last is not None:
            model.join(last,row,True)
        last=row
    # Boarding below the tiles. Eave side is deliberately deeper than the
    # roll thickness so its lower edge remains readable against the sky.
    model.surface(lambda u,t:fn(u,t)-UP*.093,16,steps,WOOD,width/1.58,.98,underside=model.detailed)
    if not trim:
        return
    def border(u):
        return fn(u,0)
    model.surface(lambda u,t:border(u)+UP*(.015-.116*t),count,1,RIDGE,width*.54,.83)
    sections=24
    if model.detailed and (model.name=='rainbow' or crown):
        sections=8 if model.name=='rainbow' else 16
    sofit=[border(i/sections)-UP*.108 for i in range(sections+1)]
    model.beam(sofit,.039,.024,TIMBER)
    model.beam([p-UP*.026 for p in sofit],.038,.013,WOOD)
    if model.detailed:
        model.beam([p-UP*.047 for p in sofit],.034,.011,TIMBER)
        model.beam([fn(i/sections,min(.87,.285/run))-UP*.159 for i in range(sections+1)],
                   .037,.032,TIMBER)
    fraction=min(.925,rafters/run)
    for i in range(1,count):
        u=i/count
        a=border(u)
        tangent=(border(u+.001)-border(u-.001)).normalized()
        tangent.y=0
        tangent.normalize()
        out=tangent.cross(UP)
        center=a+out*.044
        radius=.055
        if model.detailed:
            center+=UP*(.002+.0027*sin(i*17.3))+out*(.005+.004*cos(i*8.14))
            radius=.0543+.0028*sin(i*37.18)
        tip(model,center,tangent,out,radius,False)
        if i%2==1:
            samples=2 if model.detailed and abs(u-.5)<.35 else 3
            path=[fn(u,fraction*t/samples)-UP*.122 for t in range(samples+1)]
            path[0]+=.018*out
            if model.detailed:
                path[0]+=out*.025-UP*.052
                path[1]-=UP*.013
                eave_rafter(model,path,out,i*3.178+u*.87+a.x*8.7+a.z*14.71)
            else:
                model.beam(path,.036,.04,WOOD)
    for i in range(count):
        u=(i+.5)/count
        tangent=border(u+.001)-border(u-.001)
        tangent.y=0
        tangent.normalize()
        out=tangent.cross(UP)
        if model.detailed:
            crossfall=border(u+.5/count)-border(u-.5/count)
            tangent.y=crossfall.y*count/width
            c=border(u)+out*(.051+.0043*sin(i*17.4))-UP*(.043+.004*sin(i*9.7))
            tip(model,c,tangent,out,width/count*(.49+.009*sin(i*3.747)),True)
        else:
            tip(model,border(u)+out*.027-UP*.034,tangent,out,width/count*.494,True)


def knee_brace(model,seat,path):
    """Tie the lifting corner to the real column grid. The lower member
    leaves the top of the lintel and meets a second, rising timber just
    inside the mitre of the two verge beams."""
    toe=path[0]
    horizontal=toe-seat
    horizontal.y=0
    direction=horizontal.normalized()
    side=UP.cross(direction)
    end=toe-UP*.193-direction*.032
    # A short block sits on the actual intersection of the two plate beams.
    start=seat-direction*.074
    model.beam([start-direction*.094,start+direction*.268],.138,.080,TIMBER)
    model.beam([start-direction*.063+UP*.074,start+direction*.378+UP*.074],
               .113,.037,WOOD)
    # Do not draw a chord across the upturn. Its inner member sits lower,
    # then a second piece of timber curves up under the existing rafter.
    arm=[start.lerp(end,t)-UP*(.31*t*(1-t)) for t in (0,.28,.53,.71,.88,1)]
    model.beam(arm,.075,.065,TIMBER)
    model.beam([p-UP*.064 for p in arm[1:]],.053,.012,WOOD)
    for s in SIDES:
        model.beam([p+side*(s*.074)-UP*.018 for p in arm[1:]],.009,.012,WOOD)
    q=arm[2]
    model.beam([q+side*(s*.084) for s in SIDES],.021,.021,WOOD,8)
    # Cut end of the projecting corner arm. The thin underside reveal is
    # deliberately darker than the weathered side beads.
    # The actual mitre need not be at 45 degrees to the bearing line.
    # Square the lower reveal to the outer verge so its face cannot cut
    # diagonally across the grain of the cap above it.
    mitre=toe-path[1]
    mitre.y=0.
    mitre.normalize()
    model.beam([toe+mitre*k-UP*.207 for k in [-.146,.028]],.076,.017,TIMBER)


def turned_corner(model,path,extent=.265,climb_scale=1.0):
    # A mortar fillet, an exposed line of tiles and the projecting timber
    # arm share the same rise so the corner sits on its rafters.
    model.beam([p+UP*.058 for p in path],.101,.062,RIDGE)
    model.beam([p+UP*.136 for p in path],.067,.046,LIME,7)

    p=path[0]
    direction=(p-path[1])
    direction.y=0.
    direction.normalize()
    underside=path
    if model.detailed:
        # Trim the inclined arm behind the vertical face of its mitre.
        underside=[p-direction*.055]+path[1:]
        model.beam([p+direction*t-UP*.042 for t in (-.074,.036)],.088,.049,TIMBER)
    model.beam([q-UP*.137 for q in underside],.092,.077,TIMBER)
    model.beam([q-UP*.205 for q in underside],.055,.018,WOOD)
    reach=extent*1.19+.025 if model.detailed else extent
    climb=(.50+extent*1.99)*climb_scale if model.detailed else climb_scale
    def end(t):
        return p+direction*(reach*t)+UP*(.092+climb*(.14*t+.216*t*t))
    points=[end(i/8) for i in range(9)]
    if model.detailed:
        # The outer sweep ends in a much narrower dark clay crest. A small
        # stepped timber joint below it closes the gap between the fascias.
        cross=UP.cross(direction)
        last=None
        for j,(u,width,rise) in enumerate([(0,.091,.084),(.22,.084,.08),
                (.48,.078,.075),(.71,.066,.066),(.92,.053,.055),
                (1.03,.058,.049),(1.13,.037,.038),(1.21,.017,.017)]):
            along=(end(u+.001)-end(u-.001)).normalized()
            normal=along.cross(cross)
            corners=[(-1,-.86),(1,-.86),(1,.29),(.68,.73),(.34,1),
                     (-.34,1),(-.68,.73),(-1,.29)]
            ring=[model.vertex(end(u)+cross*(a*width)+normal*(b*rise),uv(RIDGE,u*.23,k/8))
                  for k,(a,b) in enumerate(corners)]
            if last is not None:
                model.join(last+last[:1],ring+ring[:1],True)
            else:
                model.face(ring[::-1])
            last=ring
        model.face(last)
        crown=[]
        for j,q in enumerate(points):
            t=j/8
            slope=(end(t+.001)-end(t-.001)).normalized()
            crown.append(q+slope.cross(cross)*(.078-.031*t))
        model.beam(crown,.026,.018,LIME,6)
        if model.name!='ducks':
            # Short exposed bedding seam between cheek and lifted crest.
            for s in SIDES:
                fillet=[end(t)+cross*(s*(.087-.031*t))-UP*(.031-.018*t)
                        for t in (-.037,.19,.41,.58,.74,.87)]
                model.beam(fillet,.012,.014,LIME,5)
        q=p-UP*.137
        for first,last,w,h,band in [(-.063,.032,.096,.076,TIMBER),
                                   (.028,.046,.083,.065,WOOD),
                                   (.043,.055,.061,.045,TIMBER)]:
            model.beam([q+direction*k for k in (first,last)],w,h,band)
        offset=(.5+int((q.x*2.61+q.z*3.18)%13))/13
        model.cap_uv[len(model.faces)-1]=[(offset+.029*a,.522+.022*b)
                                         for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        return
    model.beam(points,.069,.073,RIDGE,7)
    model.beam([q+UP*.061 for q in points],.04,.029,LIME,6)
    model.beam([points[-1]-UP*.045,points[-1]+UP*.076],.057,.038,RIDGE,6)


def roll_course(model,path,radius,height,band=RIDGE,pitch=.253,steps=7):
    """A hollow bedding course. Follow the true clay line and interrupt the
    highlight with a shallow transverse step where successive tiles overlap."""
    length=(path[-1]-path[0]).length
    count=max(3,round(length/pitch))
    last=None
    index=0
    distance=[0.]
    for a,b in zip(path,path[1:]):
        distance.append(distance[-1]+(b-a).length)
    for i in range(count):
        for k in [0,1]:
            d=distance[-1]*(i+(.996 if k else 0.))/count
            while d>distance[index+1]:
                index+=1
            a,b=path[index:index+2]
            u=(d-distance[index])/(distance[index+1]-distance[index])
            along=(b-a).normalized()
            side=UP.cross(along).normalized()
            normal=along.cross(side)
            p=a.lerp(b,u)
            lip=.003*sin(i*5.27)+(.0048 if k else -.0043)
            row=[]
            for j in range(steps+1):
                theta=j*pi/steps
                q=p+side*((radius+lip)*cos(theta))+normal*((height+lip)*sin(theta))
                row.append(model.vertex(q,uv(band,d*.315,j/steps)))
            if last is not None:
                model.join(last,row,True)
            else:
                model.face(row[::-1])
            last=row
    model.face(last)


def softened(path):
    """Plane the edges of the raised clay profile without changing its ends."""
    result=[path[0]]
    for i in range(1,len(path)-1):
        p=path[i]
        for q in [path[i-1],path[i+1]]:
            result.append(tuple(.76*a+.24*b for a,b in zip(p,q)))
    result.append(path[-1])
    return result


def sculpted_ridge(model,start,end):
    """The ridge is seated in mortar. Slightly different rise and section
    distinguish the large hall, small boat cabins and full gable of the west
    hall. The end of each ridge scroll turns back into its vertical support."""
    axis=(end-start).normalized()
    side=UP.cross(axis)
    main=model.name=='yuanxiang'
    paired=model.name=='ducks'
    size=1.12 if main else 1.04 if paired else (.86 if start.y>6 else .77)
    length=(end-start).length
    segments=max(14,round(length/.44))
    def at(t):
        q=t*2-1
        return start.lerp(end,t)+UP*(size*(.029*q**2+.059*q**8+.0031*sin(t*16)))
    def profile(h):
        return [at(j/segments)+UP*(h*size) for j in range(segments+1)]
    model.beam([p+UP*.053 for p in (start,end)],.161*size,.081,RIDGE)
    model.beam(profile(.099),.147*size,.071*size,RIDGE)
    model.beam(profile(.165),.158*size,.017*size,LIME)
    model.beam(profile(.215),.108*size,.052*size,RIDGE)
    model.beam(profile(.261),.123*size,.013*size,LIME)
    roll_course(model,profile(.263),.095*size,.081*size,RIDGE,.273*size,6)
    for sign,p in [(-1,start),(1,end)]:
        def on(x,h,z=0.):
            return p+size*(axis*(sign*x)+UP*h+side*z)
        # A bonded stop, narrower above, holds the bent top tile in place.
        for a,b,h,w,r,band in [
                (-.196,.018,.189,.167,.104,RIDGE),(-.222,.044,.289,.171,.019,LIME),
                (-.204,.038,.326,.139,.034,RIDGE),(-.155,.046,.365,.107,.02,LIME)]:
            model.beam([on(a,h),on(b,h)],w*size,r*size,band)
        curl=[(-.095,.306),(.018,.331),(.115,.376),(.178,.437),(.208,.495),
              (.204,.545),(.174,.586),(.136,.605)]
        lower=[(.016,.174),(.096,.16),(.167,.197),(.191,.253),
               (.169,.295),(.126,.294),(.099,.263)]
        model.beam([on(x,h) for x,h in softened(lower)],.044*size,.074*size,RIDGE,7,orient=side)
        if not main:
            # Lighter, more open crests on the boat and the paired hall.
            curl=[(-.095,.308),(.018,.34),(.124,.372),(.207,.422),(.279,.487),
                  (.322,.54),(.345,.59)]
        else:
            curl=[(-.121,.306),(.006,.332),(.143,.398),(.217,.471),(.235,.545),
                  (.212,.599),(.173,.611),(.144,.598)]
        curve=softened(curl)
        line=[on(x,h) for x,h in curve]
        model.beam(line,.059*size,.083*size,RIDGE,9,orient=side)
        # The rim follows the true normal into the bend of the scroll.
        outside=[]
        for j,q in enumerate(line[:-2]):
            direction=(line[j+1]-line[max(0,j-1)]).normalized()
            offset=direction.cross(side)*sign
            outside.append(q+offset*(.053*size))
        model.beam(outside,.018*size,.033*size,LIME,6,orient=side)
        for s in SIDES:
            inset=[on(x,h,s*.081) for x,h in curve[1:]]
            model.beam(inset,.014*size,.012*size,LIME,5,orient=side)
        model.beam([on(-.051,.073),on(.029,.307)],.089*size,.065*size,RIDGE)


def rolled_ridge(model,cx,cz,half,level,depth,width):
    """Jianshan's curved cap continues the slope without the high ridge
    wall and scrolls used at Yuanxiang."""
    courses=round(width/.171)
    for i in range(1,courses):
        x=cx+(2*i/courses-1)*half
        points=[]
        for j in range(-2,3):
            z=.113*j
            points.append(v(x,level(1-abs(z)/depth)+.026,cz+z))
        model.beam(points,.042,.030,RIDGE,6)
    for s in SIDES:
        x=cx+s*half
        path=[v(x,level(1-abs(j*.069)/depth)+.135,cz+j*.069) for j in range(-6,7)]
        model.beam(path,.077,.065,RIDGE,8)


def ridge(model,start,end):
    if model.detailed:
        sculpted_ridge(model,start,end)
        return
    base=[start,end]
    model.beam([p+UP*.093 for p in base],.123,.084,RIDGE)
    model.beam([p+UP*.174 for p in base],.129,.029,LIME)
    model.beam([p+UP*.244 for p in base],.089,.055,RIDGE,8)
    axis=(end-start).normalized()
    for s,p in [(-1,start),(1,end)]:
        line=[p+axis*s*(i*.049-.072)+UP*(.192+.318*(i/9)**2) for i in range(10)]
        model.beam(line,.079,.087,RIDGE,7)
        model.beam([q+UP*.087 for q in line],.043,.031,LIME,6)
        # A compact scroll tucked below the uplifted end of the ridge.
        curl=[(.03,.099),(.105,.065),(.175,.075),(.233,.112),(.202,.181),(.153,.168)]
        model.beam([p+axis*s*x+UP*y for x,y in curl],.063,.04,RIDGE,6)


def ridge_beast(model,root,sign,fall,lion=False):
    """Yuanxiang's grey lime-and-clay figures. The 1963 restoration accounts
    describe a pair of standing qilin on the sloping ridges. The distribution
    between slopes and dimensions here are a visual reconstruction."""
    model.section('远香堂 · '+('狮子泥塑' if lion else '立麒麟泥塑'))
    axis=v(0,0,sign)
    across=v(1,0,0)
    scale=.94 if lion else 1.
    def p(x,y,z=0):
        return root+scale*(axis*x+UP*y+across*z)
    def form(profile,band=RIDGE,n=7):
        if len(profile)>=4:
            profile=softened(profile)
        last=None
        path=[p(*sample[:3]) for sample in profile]
        for i,(point,sample) in enumerate(zip(path,profile)):
            w,h=sample[3:]
            along=(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized()
            side=(across-along*along.dot(across)).normalized()
            normal=along.cross(side)
            row=[]
            for j in range(n):
                a=j*2*pi/n
                q=point+side*(w*cos(a))+normal*(h*sin(a))
                row.append(model.vertex(q,uv(band,i*.042,j/n)))
            if last is None:
                model.face(row[::-1])
            else:
                model.join(last+last[:1],row+row[:1],True)
            last=row
        model.face(last)

    # A low sloped saddle supports the four feet, even on the downhill side.
    for dy,w,h,band in [(.0,.109,.042,RIDGE),(.036,.116,.015,LIME)]:
        model.beam([p(x,-fall*x+dy) for x in (-.252,.239)],w,h,band)
    form([(-.219,.309,0,.045,.054),(-.161,.296,0,.092,.096),
          (-.055,.272,0,.083,.077),(.044,.246,0,.094,.094),
          (.133,.245,0,.095,.095),(.178,.28,0,.07,.055)],RIDGE,10)
    # The front legs are longer to keep the head and chest upright.
    for s in SIDES:
        z=.055*s
        for front in [False,True]:
            x=(.154 if front else -.161)+s*.022
            y=-fall*x+.046
            path=[(x+.009,y,z,.037,.041),(x+.01,y+.036,z,.032,.033),
                  (x-.013,y+.053,z,.023,.022),(x+(-.036 if not front else .011),y+.097,z,.028,.026),
                  (x+(-.004 if front else .044),.225 if front else .267,z,.049,.053),
                  (x,.251 if front else .309,z*.77,.044,.045)]
            form(path,RIDGE,6)
    # Throat, upright neck, brow, muzzle and projecting lower jaw.
    form([(.119,.208,0,.062,.068),(.113,.283,0,.095,.093),
          (.15,.373,0,.074,.071),(.185,.415,0,.059,.064)],RIDGE,9)
    form([(.127,.411,0,.049,.053),(.163,.44,0,.087,.087),
          (.218,.449,0,.094,.092),(.251,.437,0,.084,.076),
          (.283,.419,0,.061,.044),(.332,.414,0,.053,.032),
          (.348,.413,0,.036,.028)],LIME,9)
    form([(.206,.374,0,.058,.029),(.274,.363,0,.052,.018),
          (.312,.369,0,.041,.015)],RIDGE,6)
    for s in SIDES:
        form([(.196,.484,s*.046,.018,.017),(.155,.525,s*.075,.021,.029),
              (.125,.539,s*.098,.005,.004)],LIME,6)
        form([(.231,.47,s*.077,.013,.019),(.247,.459,s*.083,.018,.018),
              (.267,.447,s*.062,.012,.009)],RIDGE,6)
        form([(.267,.408,s*.052,.013,.014),(.231,.384,s*.074,.017,.016),
              (.169,.384,s*.096,.01,.009),(.14,.391,s*.112,.004,.004)],LIME,5)
    if lion:
        for i in range(12):
            a=2*pi*i/12
            y,z=.406+.095*sin(a),.096*cos(a)
            form([(.085,y,z*.87,.014,.018),(.116,y,z,.042,.042),
                  (.151,y,z,.044,.045),(.186,y,z,.017,.026)],LIME,6)
    else:
        # A narrow back-swept horn and three rising tufts separate its
        # silhouette from the shorter, round-maned lion.
        form([(.201,.501,0,.039,.033),(.171,.552,0,.024,.025),
              (.116,.585,0,.016,.016),(.068,.627,0,.006,.005)],RIDGE)
        for j in range(3):
            y=.325+.044*j
            form([(.12,y,0,.049,.048),(.058,y+.016,0,.032,.034),
                  (-.004,y+.048,0,.017,.021),(-.018,y+.072,0,.006,.006)],LIME,6)
        form([(.268,.369,0,.025,.018),(.261,.315,0,.021,.015),
              (.21,.295,0,.007,.006)],LIME,6)
    for s in SIDES:
        # A clay cord under the throat and a narrow border to the folded hip.
        form([(.106,.299,s*.069,.012,.012),(.142,.285,s*.094,.014,.015),
              (.192,.269,s*.055,.013,.012),(.213,.266,s*.011,.012,.01)],LIME,5)
        form([(-.193,.297,s*.068,.011,.009),(-.155,.333,s*.084,.011,.012),
              (-.121,.316,s*.086,.012,.011),(-.111,.277,s*.087,.008,.008)],LIME,5)
    form([(-.154,.308,0,.027,.027),(-.246,.33,0,.021,.022),
          (-.296,.384,0,.017,.019),(-.286,.442,0,.024,.022),
          (-.255,.478,0,.032,.046),(-.194,.479,0,.029,.037),
          (-.159,.503,0,.009,.008)],RIDGE)
    model.section('远香堂 · 山花')


def hip(model,cx,cz,y,w,d,height,kick,name,skirt=None):
    """Nine-ridge hip-and-gable roof. The four diagonal hips meet precisely
    at the spring line of each gable. A skirt has no gable or central ridge.
    """
    a,b=w/2,d/2
    if skirt:
        run,half=1-skirt[1]/d,skirt[0]/2
    else:
        run,half=.40,a-min(d*.25,w*.215)
    rolled=model.detailed and model.name=='jianshan' and not skirt
    steps=10
    if skirt:
        height=height/(.46*run+.54*run*run)
    def level(t):
        if rolled:
            return y+height*(.46*t+.54*t*t-.11*t**14)*1.085
        return y+height*(.46*t+.54*t*t)
    def crown(q,t):
        if model.detailed:
            return kick*(.19*q**4+.47*q**8+.34*q**16)*max(0,1-t/run)**1.82
        return kick*(.22*q**4+.78*q**10)*max(0,1-t/run)**1.8
    def width(t):
        return a-(a-half)*min(1,t/run)
    for s in SIDES:
        def front(u,t):
            t=t*run if skirt else t
            q=2*u-1
            # The central courses fall nearly straight. Their neighbours fan
            # out toward each diagonal hip without kinking at the spring line.
            taper=max(0,1-t/run)
            span=half+(a-half)*taper*(taper+(1-taper)*q**4)
            return v(cx+s*q*span,level(t)+crown(q,t),cz+s*b*(1-t))
        def side(u,t):
            q=2*u-1
            return v(cx+s*width(t*run),level(t*run)+crown(q,t*run),cz-s*q*b*(1-t*run))
        model.section(name+' · 瓦垄椽望')
        roof_face(model,front,w,b*run if skirt else b,5 if skirt else steps,curved=rolled)
        roof_face(model,side,d,a-half,6 if model.detailed else 4)
        model.section(name+' · 戗角与垂脊')
        for n in [0,1]:
            diagonal=[side(n,i/8) for i in range(9)]
            turned_corner(model,diagonal,min(.24,d*.036))
            if model.detailed:
                # These are the bearing lines of the imported column heads.
                hw,hd={'远香堂':(6.99,4.25),'藕香榭':(5.86,3.885),
                       '见山楼':(5.305,3.33),'香洲前舱':(2.12,1.175),
                       '香洲后舱':(2.12,1.36)}[name]
                seat=v(cx+s*hw,y+.082,cz+s*(1-2*n)*hd)
                knee_brace(model,seat,diagonal)
        if skirt:
            continue
        # White infill, recessed under the overhanging bargeboards.
        model.section(name+' · 山花')
        x0=cx+s*half
        for k in SIDES:
            def levelpoint(p):
                t=run+(1-run)*p
                return v(x0,level(t),cz+k*b*(1-t))
            model.surface(lambda u,t:v(x0-s*.12,level(run)-.128+t*(levelpoint(u).y-level(run)+.064),
                                      levelpoint(u).z),8,1,PLASTER)
            line=[levelpoint(i/9) for i in range(10)]
            if model.detailed and model.name=='yuanxiang':
                at=.222
                fall=(levelpoint(at+.01).y-levelpoint(at-.01).y)/(.02*b*(1-run))
                ridge_beast(model,levelpoint(at)+UP*.177,k,fall,k<0)
            model.beam([p+UP*.043 for p in line],.095,.079,RIDGE)
            model.beam([p+UP*.134 for p in line],.062,.028,LIME,7)
            if model.detailed:
                roll_course(model,[p+UP*.129 for p in line],.069,.054,RIDGE,.241,5)
            model.beam([p-UP*.075 for p in line],.083,.064,TIMBER)
            model.beam([p-UP*.148 for p in line],.077,.024,WOOD)
        ex=b*(1-run)
        model.beam([v(x0-.095*s,level(run)-.065,cz+q*ex) for q in SIDES],.087,.073,TIMBER)
        if model.detailed:
            model.beam([v(x0-.071*s,level(run)-.119,cz+q*ex) for q in SIDES],.09,.017,WOOD)
            for k in SIDES:
                end=v(x0,level(run),cz+k*ex)
                gable_cap(model,end)
        for f in [-.54,0,.54]:
            h1=level(1-(1-run)*abs(f))
            model.beam([v(x0-.087*s,h,cz+ex*f) for h in (level(run)-.035,h1-.092)],.036,.044,TIMBER)
        for q in SIDES:
            model.beam([v(x0-.083*s,level(run)-.01,cz+q*ex*.425),
                        v(x0-.083*s,level(run)+height*.195,cz)],.028,.028,TIMBER)
    if not skirt:
        if rolled:
            model.section(name+' · 黄瓜环脊')
            rolled_ridge(model,cx,cz,half,level,b,w)
        else:
            model.section(name+' · 正脊')
            ridge(model,v(cx-half,level(1),cz),v(cx+half,level(1),cz))


def column_bracket(model,coord,p):
    """A low yidou-sansheng assembly. The south and north eaves of the
    paired hall carry the same column-head block with three smaller seats."""
    def block(at,high,width,depth,span):
        last=None
        for h,k in [(0,.64),(.5,1),(1,1)]:
            corners=[(-1,-1),(1,-1),(1,1),(-1,1)]
            row=[model.vertex(coord(at+x*width*k,high+h*span,.214+t*depth*k),
                              uv(TIMBER,x*.041+.56,t*.17+.5)) for x,t in corners]
            if last is not None:
                model.join(last+last[:1],row+row[:1])
            else:
                model.face(row[::-1])
            last=row
        model.face(last)
    block(p,-.059,.122,.114,.091)
    arm=[coord(p+x,.051+h,.217) for x,h in [
        (-.371,.045),(-.314,.04),(-.244,.018),(-.155,0),(.155,0),
        (.244,.018),(.314,.04),(.371,.045)]]
    model.beam(arm,.061,.037,TIMBER)
    model.beam([q-UP*.034 for q in arm],.049,.012,WOOD)
    for dx in [-.292,0,.292]:
        block(p+dx,.111 if dx else .081,.068,.077,.065 if dx else .095)
    model.beam([coord(p+q*.37,.181,.212) for q in SIDES],.091,.021,TIMBER)


def gable_cap(model,point):
    """Cap both ends of the hip joint over the inclined tile bed."""
    model.beam([point-UP*.04,point+UP*.124],.124,.106,RIDGE,9)
    model.beam([point+UP*.107,point+UP*.143],.138,.115,LIME,9)
    model.beam([point+UP*.139,point+UP*.18],.102,.089,RIDGE,9)
    model.beam([point+UP*.178,point+UP*.206],.071,.061,RIDGE,9)


def roof_beams(model,x,z,w,d,h,upper,name):
    """Close the joint between the perimeter girders and tiled planes."""
    model.section(name+' · 檐枋与灯担')
    for s in SIDES:
        for transverse in [False,True]:
            l0,l1=(w,d) if not transverse else (d,w)
            def coord(u,dy,offset=0):
                return v(x+s*(l1*.5+offset),h+dy,z+u) if transverse else v(x+u,h+dy,z+s*(l1*.5+offset))
            model.beam([coord(q*l0*.5,.072) for q in SIDES],.093,.092,TIMBER)
            model.beam([coord(q*l0*.5,.179) for q in SIDES],.124,.041,WOOD)
            if model.detailed:
                model.beam([coord(q*l0*.5,.219) for q in SIDES],.136,.021,TIMBER)
                model.beam([coord(q*l0*.5,.022,.09) for q in SIDES],.017,.013,WOOD)
            segments=3 if transverse else 5
            for i in range(segments+1):
                p=l0*(i/segments-.5)
                if model.detailed and model.name=='ducks':
                    # The outer arms sit in one of two perpendicular planes.
                    column_bracket(model,coord,p)
                # Stepped woodwork underneath the hips and the rafter feet.
                model.beam([coord(p,.014,-.16),coord(p,.035,.28)],.075,.045,TIMBER)
                model.beam([coord(p,.097,-.12),coord(p,.081,.39)],.089,.046,WOOD)
                model.beam([coord(p,.175,-.165),coord(p,.122,.441)],.065,.03,TIMBER)
            if not transverse:
                for side in SIDES:
                    t=side*l0*.255
                    model.beam([coord(t,.144,.02),coord(t,.111,.595)],.046,.06,TIMBER)
                    model.beam([coord(t,.095,.44),coord(t,.215,.44)],.037,.035,WOOD)


def barrel(model,cx,cz,y,w,d,h,name,cross=False,bridge=False):
    """Roll-top roof with a softened crest and continuous red exposed trusses."""
    a,b=w/2,d/2
    def pos(x,y,z):
        return v(cx+z,y,cz-x) if cross else v(cx+x,y,cz+z)
    def crown(x):
        return .134*(1-(x/a)**2) if bridge else 0
    def rise(t):
        return h*(.60*t+.56*t*t-.16*t**10.75)
    def surf(x,z):
        return pos(x,y+crown(x)+rise(1-abs(z/b)),z)
    model.section(name+' · 卷棚')
    for sign in SIDES:
        roof_face(model,lambda u,t:surf(sign*a*(2*u-1),sign*b*(1-t)),w,b,11 if bridge else 9,curved=True)
        x=a*sign
        p=[surf(x,z*b/12*abs(z/12)**.34) for z in range(-12,13)]
        model.beam([q+UP*.026 for q in p],.075,.063,RIDGE)
        model.beam([q+UP*.092 for q in p],.043,.022,LIME,6)
        model.beam([q-UP*.072 for q in p],.062,.054,TIMBER)
        if model.detailed:
            # Exposed verge tile laps and the narrow cut edge of the
            # bargeboard are visible when approaching the covered bridge.
            out=pos(sign,0,0)-pos(0,0,0)
            model.beam([q+out*.049-UP*.12 for q in p],.022,.019,WOOD)
            model.beam([q+out*.062+UP*.034 for q in p],.023,.015,LIME)
            model.beam([q+out*.044-UP*.139 for q in p],.019,.009,TIMBER)
            for j in range(-11,12):
                z=j*b/12*abs(j/12)**.34
                model.beam([surf(x,z+k*.009)+UP*.061 for k in SIDES],.081,.062,RIDGE,8)
            if bridge or sign<0:
                for q in [p[0],p[-1]]:
                    tip(model,q+out*.094+UP*.013,UP.cross(out),out,.067,False)
        inset=sign*(a-.245)
        model.surface(lambda u,t:pos(inset,y+crown(inset)-.075+t*(rise(1-abs(2*u-1))-.008),
                                     b*(2*u-1)),20,1,PLASTER)
        model.beam([pos(inset,y-.076,k*b) for k in SIDES],.077,.065,TIMBER)
        if bridge:
            # The narrow pale gable returns under the outer verge.
            model.beam([pos(inset,y-.015,k*b) for k in SIDES],.084,.014,WOOD)
            model.beam([pos(inset,y-.135,k*b) for k in SIDES],.083,.015,TIMBER)
            for k in SIDES:
                model.beam([pos(inset,y-.003,b*k*.246),pos(inset,y+.287,0)],.044,.041,TIMBER)
        model.beam([pos(inset,f,0) for f in [y-.07,y+h-.081]],.051,.04,TIMBER)
        for offset in [-.59,-.345,.345,.59]:
            model.beam([pos(inset,f,b*offset) for f in [y-.07,y+rise(1-abs(offset))-.076]],.034,.031,TIMBER)
    if not bridge:
        return
    model.section('廊桥 · 穿枋与檩条')
    for x in [-6,-2,2,6]:
        model.beam([pos(x,2.839,t*1.64) for t in SIDES],.091,.089,TIMBER)
        model.beam([surf(x,j*b/10)-UP*.17 for j in range(-10,11)],.089,.064,WOOD)
        for z in [-1.13,0,1.13]:
            model.beam([pos(x,2.845,z),surf(x,z)-UP*.155],.058,.059,TIMBER)
        if abs(x)==6:
            for z in [-1.08,1.08]:
                model.beam([pos(x,2.87,z),pos(x*1.054,2.87,z)],.051,.059,TIMBER)
    for z in [-1.35,-.69,0,.69,1.35]:
        model.beam([surf(a*j/12,z)-UP*.191 for j in range(-12,13)],.064,.069,TIMBER,11)
        for sign in SIDES:
            p=surf(sign*a,z)-UP*.191
            out=v(sign,0,0)
            model.beam([p-out*.041,p+out*.005],.069,.073,WOOD,11)
            model.beam([p+out*.001,p+out*.014],.058,.062,TIMBER,11)
            model.cap_uv[len(model.faces)-1]=[(.269+.025*cos(k*2*pi/11),.522+.024*sin(k*2*pi/11))
                                                for k in range(11)]


def ceramic_finial(model,foot):
    """Small turned grey clay finial over the four mitered rolls."""
    shape=[(-.076,.174),(-.003,.184),(.016,.197),(.052,.193),
           (.067,.144),(.096,.133),(.111,.161),(.132,.16),
           (.153,.117),(.179,.099),(.197,.073),(.218,.09),
           (.229,.088),(.245,.059),(.25,.061),(.267,.071),
           (.295,.076),(.328,.069),(.351,.051),(.369,.024),(.385,.009)]
    n=11
    last=None
    for i,(y,r) in enumerate(shape):
        row=[]
        for k in range(n):
            a=k*2*pi/n
            row.append(model.vertex(foot+v(r*cos(a),y,-r*sin(a)),
                                    uv(RIDGE,k/n,(y+.076)/.467)))
        if last is not None:
            model.join(last+last[:1],row+row[:1],i not in {3,4,7,8,13})
        else:
            model.face(row[::-1])
        last=row
    model.face(last)


def pavilion_cap(model,x,z,y,a,b):
    """The four corner cabinets of the paired hall have separate finials."""
    model.section('暖阁 · 四角攒尖')
    rise=1.59
    for s in SIDES:
        for side in [True,False]:
            def roof(u,t):
                q=u*2-1
                lift=.405*q**6*(1-t)**5
                px,pz=(a,-b*q) if side else (a*q,b)
                return v(x+s*px*(1-.983*t),y+rise*(.39*t+.61*t*t)+lift,z+s*pz*(1-.983*t))
            roof_face(model,roof,2*(b if side else a),a if side else b,5,rafters=.79,crown=True)
            turned_corner(model,[roof(0,i/6) for i in range(7)],.143)
    ceramic_finial(model,v(x,y+rise,z))


def paired_hall(model):
    model.section('鸳鸯厅 · 硬山')
    y,h,a,b=3.73,2.56,4.461,5.99
    def roof(x,z):
        t=1-abs(z)/b
        return v(x,y+h*(.54*t+.46*t*t),z)
    for s in SIDES:
        roof_face(model,lambda u,t:roof(s*a*(2*u-1),s*b*(1-t)),a*2,b,10)
        model.surface(lambda u,t:v(s*(a-.062),y-.137+t*(roof(a,4.968*(2*u-1)).y-y+.09),
                                   4.968*(2*u-1)),22,1,PLASTER)
        for q in SIDES:
            p=[roof(s*a,q*b*i/10) for i in range(11)]
            model.beam([t+UP*.071 for t in p],.121,.089,RIDGE)
            model.beam([t+UP*.163 for t in p],.074,.025,LIME,6)
            model.beam([t-UP*.065 for t in p],.098,.077,PLASTER)
        # A short lean-to links the two warming cabinets on each side.
        model.section('耳房 · 披檐')
        roof_face(model,lambda u,t:v(s*(7.815-3.425*t),3.723+.86*t*t+.23*t,-s*(2*u-1)*1.196),
                  2.392,3.425,6)
        for q in SIDES:
            # Stop at the gable cheek. Extending the little roof underneath
            # the main field leaves two visible drip rows along the same edge.
            pavilion_cap(model,s*6.121,q*3.557,3.767,1.694,2.379)
    model.section('鸳鸯厅 · 正脊')
    ridge(model,v(-a,y+h,0),v(a,y+h,0))
    roof_beams(model,0,0,13.91,9.64,3.62,False,'鸳鸯厅')
    # Four shallow vaults hang below the 3.565 m ceiling. Slender ribs span
    # across the room; the paired inner curves have a flatter boat profile.
    model.section('鸳鸯厅 · 满轩')
    for j in range(4):
        c=2.352*(j-1.5)
        def ceiling(u,t):
            f=2*t-1
            fall=f**2 if j in [0,3] else .49*f*f+.51*f**4
            return v((u-.5)*13.534,3.538-.312*fall,c+f*1.176)
        model.surface(ceiling,1,16,WOOD,9,.94)
        for i in range(32):
            model.beam([ceiling(i/31,t/8)-UP*.035 for t in range(9)],.026,.034,TIMBER)
        for x in [0,1]:
            model.surface(lambda u,t:ceiling(x,u).lerp(v((x-.5)*13.534,3.562,c+(2*u-1)*1.176),t),
                          16,1,WOOD,1.3,.74)
    for k in range(5):
        model.beam([v(q*6.842,3.216,(k-2)*2.352) for q in SIDES],.087,.09,TIMBER)
        model.beam([v(q*6.841,3.125,(k-2)*2.352) for q in SIDES],.066,.014,WOOD)


def assemble():
    count=0
    model=Model('yuanxiang',True)
    hip(model,0,0,3.68,16.32,10.84,2.56,.722,'远香堂')
    roof_beams(model,0,0,13.98,8.50,3.57,False,'远香堂')
    count+=model.finish()
    model=Model('jianshan',True)
    hip(model,0,0,3.15,14.06,10.11,.606,.472,'藕香榭',(10.53,6.60))
    hip(model,0,0,6.93,13.19,9.24,2.15,.624,'见山楼')
    roof_beams(model,0,0,11.72,7.77,3.04,False,'藕香榭')
    roof_beams(model,0,0,10.61,6.66,6.82,True,'见山楼')
    count+=model.finish()
    model=Model('rainbow',True)
    barrel(model,0,0,2.95,13.39,4.09,1.064,'小飞虹',bridge=True)
    count+=model.finish()
    model=Model('boat',True)
    hip(model,0,-2.925,3.04,5.93,4.21,1.57,.511,'香洲前舱')
    barrel(model,0,.434,3.016,2.622,5.49,.805,'香洲中舱',cross=True)
    hip(model,0,3.19,5.67,6.08,4.71,1.81,.512,'香洲后舱')
    roof_beams(model,0,-2.925,4.24,2.35,2.94,False,'香洲前舱')
    roof_beams(model,0,3.19,4.24,2.72,5.57,False,'香洲后舱')
    for x in [-1.91,1.91]:
        model.beam([v(x,3.035,-4.03),v(x,3.035,-4.69)],.051,.063,TIMBER)
    count+=model.finish()
    model=Model('ducks',True)
    paired_hall(model)
    count+=model.finish()
    return count


def contact_bake():
    """Bake a short-range contact term only under cover and at clay joints.
    It sits alongside the albedo in vertex colours so the five assemblies
    still share one sampler, and the browser retains directional lighting."""
    from mathutils.bvhtree import BVHTree
    rays=[]
    for i in range(16):
        h=(i+.5)/16
        phi=i*2.39996323
        rays.append((sqrt(1-h)*cos(phi),sqrt(1-h)*sin(phi),sqrt(h)))
    for name,model in ROOFS.items():
        mesh=bpy.data.objects[name].data
        tree=BVHTree.FromPolygons(model.points,model.faces)
        paint=np.ones((len(mesh.vertices),4),np.float32)
        for j,vertex in enumerate(mesh.vertices):
            section=model.uv[j*2+1]
            # The continuous fields of the sloping roof and the large gable
            # panels retain their diffuse response even across long triangles.
            if section<.41 or .743<section<.826:
                continue
            normal=vertex.normal
            if normal.length_squared<.5:
                continue
            wood=section<.647
            distance=.163 if wood else .09
            u=normal.orthogonal().normalized()
            v=normal.cross(u)
            center=vertex.co+normal*.0016
            covered=0.
            for x,y,z in rays:
                near=tree.ray_cast(center,u*x+v*y+normal*z,distance)[3]
                if near is not None:
                    covered+=(1-near/distance)**2
            factor=(.54 if wood else .43)*covered/len(rays)
            paint[j,:3]=min(1.,1.03-factor)
        layer=mesh.color_attributes.new(name='檐下接触',type='FLOAT_COLOR',domain='POINT')
        mesh.color_attributes.active_color=layer
        layer.data.foreach_set('color',paint.reshape(-1))
        print(name,'contact percentiles',np.round(np.percentile(paint[:,0],[2,25,50,75]),3))
    tree=MAT.node_tree
    pigment=tree.nodes.new('ShaderNodeVertexColor')
    pigment.layer_name='檐下接触'
    pigment.location=(-415,-88)
    tint=tree.nodes.new('ShaderNodeMixRGB')
    tint.blend_type='MULTIPLY'
    tint.inputs[0].default_value=1.
    tint.location=(-95,165)
    atlas=next(n for n in tree.nodes if n.type=='TEX_IMAGE')
    tree.links.new(atlas.outputs[0],tint.inputs[1])
    tree.links.new(pigment.outputs[0],tint.inputs[2])
    tree.links.new(tint.outputs[0],tree.nodes.get('Principled BSDF').inputs['Base Color'])
    return atlas


def distance_remap(gltf,data):
    """Store one signed byte per vertex. It identifies its neighbour in the
    exporter vertex order. Only the shoulders of corrugations, paired rim
    samples and small rafter bevels change, leaving both sides of every seam
    and every load-bearing timber present in the distance mesh."""
    from base64 import b64encode
    from collections import defaultdict

    def attr(index):
        entry=gltf['accessors'][index]
        buf=gltf['bufferViews'][entry['bufferView']]
        assert entry['componentType']==5126 and entry['type']=='VEC3'
        assert buf.get('byteStride',12)==12
        return np.frombuffer(data,dtype='<f4',count=entry['count']*3,
                             offset=buf.get('byteOffset',0)+entry.get('byteOffset',0)).reshape(-1,3)

    for node in gltf['nodes']:
        model=ROOFS[node['name']]
        prim=gltf['meshes'][node['mesh']]['primitives'][0]
        points=attr(prim['attributes']['POSITION'])
        normals=attr(prim['attributes']['NORMAL'])
        lookup=defaultdict(list)
        for i,p in enumerate(points.tolist()):
            lookup[tuple(p)].append(i)
        offset=np.zeros(len(points),np.int8)
        def indices(index):
            x,y,z=model.points[index]
            return lookup[x,z,-y]
        applied=0
        for src,dest in model.weld.items():
            to=indices(dest)
            left=indices(src)
            if not to or not left:
                continue
            if any(abs(i-to[0])>127 for i in left):
                continue
            for i in left:
                j=to[0] if len(to)==1 else max(to,key=lambda j:normals[i].dot(normals[j]))
                if abs(j-i)<=127:
                    offset[i]=j-i
                    applied+=1
        assert applied>len(model.weld)*.85,(node['name'],applied,len(model.weld))
        assert np.max(np.abs(offset[np.arange(len(offset))+offset]))==0
        node.setdefault('extras',{})['eaveWeld']=b64encode(offset.tobytes()).decode('ascii')
        print('Distance vertices',node['name'],len(points),applied)


def pack_attributes(file):
    """Leave positions in metres. Encode normals as signed normalised bytes
    and atlas UVs as normalised shorts using standard glTF extensions. This
    keeps the five node origins, the source mesh in Blender and the one-draw
    material layout intact before optional stream compression.
    """
    source=file.read_bytes()
    head_size=struct.unpack_from('<I',source,12)[0]
    gltf=json.loads(source[20:20+head_size])
    data=memoryview(source)[28+head_size:]
    if __name__=='__main__':
        distance_remap(gltf,data)
    compressed={}
    for mesh in gltf['meshes']:
        for prim in mesh['primitives']:
            if __name__=='__main__' and 'COLOR_0' in prim['attributes']:
                colour=gltf['accessors'][prim['attributes']['COLOR_0']]
                target=colour['bufferView']
                buf=gltf['bufferViews'][target]
                n=colour['count']
                if (colour['componentType']==5123 and colour['type']=='VEC4' and
                    colour.get('normalized') and not colour.get('byteOffset') and
                    buf.get('byteStride',8)==8 and buf['byteLength']==n*8):
                    channel=np.frombuffer(data,dtype='<u2',count=n*4,offset=buf.get('byteOffset',0))
                    compressed[target]=((channel.astype(np.uint32)+128)//257).astype(np.uint8).tobytes()
                    colour['componentType']=5121
                    buf.pop('byteStride',None)
            for attr in ['NORMAL','TEXCOORD_0']:
                entry=gltf['accessors'][prim['attributes'][attr]]
                idx=entry['bufferView']
                view=gltf['bufferViews'][idx]
                count=entry['count']
                width=3 if attr=='NORMAL' else 2
                if (entry.get('byteOffset',0) or entry['componentType']!=5126 or
                    view['byteLength']!=count*width*4):
                    print('Retaining exporter-native interleaved attributes.')
                    return
                values=np.frombuffer(data,offset=view.get('byteOffset',0),count=count*width,
                                     dtype='<f4').reshape((count,width))
                if attr=='NORMAL':
                    packed=np.zeros((count,4),np.int8)
                    packed[:,:3]=np.rint(values*127).astype(np.int8)
                    entry['componentType']=5120
                else:
                    if values.min()<0 or values[:,0].max()>16 or values[:,1].max()>1:
                        return
                    packed=np.rint(values*[65535/16,65535]).astype('<u2')
                    entry['componentType']=5123
                view['byteStride']=4
                entry['normalized']=True
                entry.pop('min',None)
                entry.pop('max',None)
                compressed[idx]=packed.tobytes()
    xform='KHR_texture_transform'
    base=gltf['materials'][0]['pbrMetallicRoughness']['baseColorTexture']
    base['extensions']={xform:{'scale':[16,1]}}
    for field in ('extensionsUsed','extensionsRequired'):
        used=gltf.setdefault(field,[])
        used.extend([xform,'KHR_mesh_quantization'])
    binary=bytearray()
    for idx,view in enumerate(gltf['bufferViews']):
        start=view.get('byteOffset',0)
        block=compressed.get(idx,data[start:start+view['byteLength']])
        view.update(byteOffset=len(binary),byteLength=len(block))
        binary.extend(block)
        binary.extend(bytes((-len(block))%4))
    gltf['buffers'][0]['byteLength']=len(binary)
    j=json.dumps(gltf,separators=(',',':'),ensure_ascii=False).encode('utf8')
    j+=b' '*((-len(j))%4)
    header=struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(binary),len(j),b'JSON')
    file.write_bytes(header+j+struct.pack('<I4s',len(binary),b'BIN\x00')+binary)


def compress_tiles(file):
    """Lossless, in-process entropy coding using the Blender glTF add-on.
    Position bytes, local contacts and the order of all exported vertices
    stay fixed. The browser's decoder ships with Three. On a Blender build
    without this module, the standard packed GLB is already usable."""
    extension='EXT_meshopt_compression'
    settings={'gltf_meshopt_extension':extension}
    try:
        from io_scene_gltf2.io.exp.meshopt import MeshoptEncoder
        MeshoptEncoder.load_library(settings)
    except (ImportError,RuntimeError,OSError,AttributeError) as exc:
        print('Using the uncompressed roof views:',exc)
        return

    source=file.read_bytes()
    size=struct.unpack_from('<I',source,12)[0]
    document=json.loads(source[20:20+size])
    data=memoryview(source)[28+size:]
    assert len(document['buffers'])==1
    raw_length=document['buffers'][0]['byteLength']
    encodable={}
    for item in document['meshes']:
        prim=item['primitives'][0]
        for index in [prim['indices'],*prim['attributes'].values()]:
            entry=document['accessors'][index]
            assert not entry.get('byteOffset')
            encodable[entry['bufferView']]=(entry['count'],index==prim['indices'])
    packed=bytearray()
    for key,view in enumerate(document['bufferViews']):
        start=view.get('byteOffset',0)
        raw=data[start:start+view['byteLength']]
        if key not in encodable:
            # The image stays as an ordinary embedded JPEG.
            view['byteOffset']=len(packed)
            block=raw
        else:
            count,index=encodable[key]
            stride=len(raw)//count
            assert len(raw)==count*stride
            if index:
                indices=np.frombuffer(raw,dtype={2:'<u2',4:'<u4'}[stride])
                block,_=MeshoptEncoder.encode_index_buffer(indices,settings)
                mode='TRIANGLES'
            else:
                # Feed packed bytes, bypassing the optional lossy position
                # and normal filters of the general-purpose glTF exporter.
                attrib=np.frombuffer(raw,dtype=np.uint8).reshape((count,stride))
                block,_=MeshoptEncoder.encode_attribute('RAW',attrib,stride,settings)
                mode='ATTRIBUTES'
            assert len(block)>0
            view['buffer']=1
            view['extensions']={extension:{'buffer':0,'byteOffset':len(packed),
                    'byteLength':len(block),'byteStride':stride,'mode':mode,'count':count}}
        packed.extend(block)
        packed.extend(bytes((-len(packed))%4))
    document['buffers']=[{'byteLength':len(packed)},
        {'byteLength':raw_length,'extensions':{extension:{'fallback':True}}}]
    for group in ('extensionsUsed','extensionsRequired'):
        document.setdefault(group,[]).append(extension)
    header=json.dumps(document,separators=(',',':'),ensure_ascii=False).encode('utf8')
    header+=b' '*((-len(header))%4)
    out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(packed),len(header),b'JSON')
    file.write_bytes(out+header+struct.pack('<I4s',len(packed),b'BIN\x00')+packed)
    print('Roof stream',len(source),'->',file.stat().st_size)


if __name__=='__main__':
    total=assemble()
    atlas_node=contact_bake()
    print('Five buildings, total triangles:',total)
    for filename in (BLEND,GLB):
        filename.parent.mkdir(exist_ok=True,parents=True)
    # Lay out the editable source at its garden coordinates. The glTF nodes
    # are then moved back to zero to let each hall be its own parent in Three.
    layout={'yuanxiang':(5,22),'jianshan':(-21,-25),'boat':(-25,13),
            'ducks':(-54,17),'rainbow':(-16,23)}
    for ob in scene.objects:
        x,z=layout[ob.name]
        ob.location=(x,-z,.12)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                view=area.spaces.active
                view.region_3d.view_location=(-23,-1,4.5)
                view.region_3d.view_distance=73
                view.shading.color_type='TEXTURE'
    bpy.context.view_layer.update()
    with tempfile.TemporaryDirectory(dir=BLEND.parent) as folder:
        editable=Path(folder)/BLEND.name
        runtime=Path(folder)/GLB.name
        prefs=bpy.context.preferences.filepaths
        preview=prefs.file_preview_type
        try:
            prefs.file_preview_type='NONE'
            bpy.ops.wm.save_as_mainfile(filepath=str(editable),copy=True,compress=True)
        finally:
            prefs.file_preview_type=preview
        for ob in scene.objects:
            ob.location=(0,0,0)
        bpy.context.view_layer.update()
        # Direct atlas and vertex colours are multiplied by glTF viewers.
        MAT.node_tree.links.new(atlas_node.outputs[0],MAT.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
        bpy.ops.export_scene.gltf(filepath=str(runtime),export_format='GLB',export_yup=True,
                                  export_animations=False,export_texcoords=True,
                                  export_vertex_color='ACTIVE',export_image_format='JPEG',
                                  export_jpeg_quality=94,
                                  export_materials='EXPORT',export_normals=True)
        pack_attributes(runtime)
        compress_tiles(runtime)
        editable.replace(BLEND)
        runtime.replace(GLB)
    print('Packed glTF bytes:',GLB.stat().st_size)
