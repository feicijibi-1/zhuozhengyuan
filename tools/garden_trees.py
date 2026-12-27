"""Build the garden's arboretum with Blender's bundled Python.

blender -b --factory-startup --python-exit-code 1 --python tools/garden_trees.py

Dimensions are metres. Each tree's mesh is rooted at its local origin. X and Y
are horizontal, with Z up. GLTF maps these axes to X, -Z, Y respectively.
All source meshes and the generated bark and foliage images are packed in the blend.
"""
import json
import struct
import random
import sys
from math import sin, cos, tau, pi, exp, sqrt
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
BLEND = ROOT / 'models' / 'garden_trees.blend'
GLB = ROOT / 'public' / 'models' / 'garden_trees.glb'
if '--out' in sys.argv:
    # Keep candidate exports out of an active development server.
    target = Path(sys.argv[sys.argv.index('--out')+1]).resolve()
    BLEND,GLB = target/BLEND.name,target/GLB.name
UP = Vector((0, 0, 1))
V = Vector
SOLID = (.81,.525)


def image(name, rgba, opaque=False,linear=False):
    h, w = rgba.shape[:2]
    data = bpy.data.images.new(name=name, width=w, height=h, alpha=not opaque)
    if linear:
        data.colorspace_settings.name='Non-Color'
    data.pixels.foreach_set(np.clip(rgba, 0, 1).astype('f').ravel())
    data.pack()
    return data


def bark_tile(kind):
    """A periodic strip of weeping willow, garden pine or mature camphor bark."""
    n=1024
    rng=np.random.default_rng(6198+kind*1823)
    y,x=np.mgrid[0:n,0:n]/n
    def grain(w,h,warp=0):
        grid=rng.random((h,w))
        a,b=(x+warp)*w,y*h
        j,k=np.floor(a).astype('i'),np.floor(b).astype('i')
        u,v=a-j,b-k
        u,v=u*u*(3-2*u),v*v*(3-2*v)
        return ((grid[k%h,j%w]*(1-u)+grid[k%h,(j+1)%w]*u)*(1-v)+
                (grid[(k+1)%h,j%w]*(1-u)+grid[(k+1)%h,(j+1)%w]*u)*v)

    # Deflect the fibres round a few old pruning scars. The displacement
    # and every noise octave are periodic across both cylindrical seams.
    warp=.074*grain(7,4)+.024*grain(16,8)+.008*grain(39,26)+.005*grain(88,76)
    scar=np.zeros_like(x)
    for i in range(5):
        u=(x+rng.random())%1.-.5
        v=(y+rng.random())%1.-.5
        width=rng.uniform(.014,.036)
        d=np.sqrt(u*u+.73*v*v)/width
        warp-=u*.79*np.exp(-.55*d*d)
        scar+=.24*np.exp(-((d-.95)*4)**2)-.58*np.exp(-d*d*3.)
    fibre=grain((43,31,39)[kind],(6,14,12)[kind],warp)
    bundle=grain(127,(18,44,38)[kind],warp)
    splits=np.maximum(0.,.49-grain(79,32,warp*.4)-.13*grain(311,84,warp*.45))**.61
    rough=grain(214,82,warp)
    # Irregular ridges are deeper between the reddish plates on the pine.
    nx,ny=((26,8),(21,13),(37,18))[kind]
    a,b=(x+warp)*nx,(y+.044*grain(13,8)+.018*grain(53,27))*ny
    u,v=np.floor(a).astype('i'),np.floor(b).astype('i')
    cells=rng.uniform(.059,.941,(ny,nx,3))
    closest=np.full_like(x,10.)
    second=closest.copy()
    plate=np.zeros_like(x)
    for i in range(-1,2):
        for j in range(-1,2):
            seed=cells[(v+i)%ny,(u+j)%nx]
            d=(a-u-j-seed[:,:,0])**2+(b-v-i-seed[:,:,1])**2
            second=np.minimum(second,np.maximum(d,closest))
            plate=np.where(d<closest,seed[:,:,2],plate)
            closest=np.minimum(d,closest)
    seam=np.sqrt(second)-np.sqrt(closest)
    edge=np.exp(-seam*(8,9,11)[kind])*(.31+.91*grain(34,11))
    ridge=1.-np.exp(-seam*(4,5,9)[kind])
    furrow=np.maximum(0.,.56-fibre-.11*bundle)**.63
    flakes=grain(149,89,warp*.57)*grain(67,32,warp*.22)
    height=(.47*fibre+.33*bundle+.23*rough+scar-.53*splits+.42*flakes
            -furrow*(1.19,.73,.82)[kind]-edge*(.82,.97,.62)[kind]
            +(plate-.48)*(.28,.48,.35)[kind]+.11*ridge)
    # The thin outer scales flake sideways on the pine. A willow has
    # thinner strands and the broken edges follow its long grain.
    weather=grain(12,7,warp*.16)
    chips=grain((154,117,183)[kind],(33,86,104)[kind],warp*.57)
    contour=np.abs(.38+.24*weather-chips)
    fissure=np.maximum(.0,.92-6.3*contour)**1.3
    height-=fissure*(.28,.46,.23)[kind]*(.37+.81*weather)
    height+=.34*weather*(grain(267,161,warp*.41)-.48)
    # Pale weathering catches on lifted edges. Lichen follows the coarse,
    # damp grain under the crown, with smaller broken islands at its rim.
    sun=np.clip((height-np.roll(height,2,axis=1))*1.31,-.37,.32)
    patches=grain(9,6,warp)
    colonies=grain(32,31)+grain(89,87)*.47+patches*.78+chips*.23
    lichen=np.clip((colonies-1.67)*6,0.,1.)
    fringe=np.clip(1.-np.abs(colonies-1.76)*13.,0.,1.)
    value=.507+height*.37+sun+.24*(patches-.5)+rng.normal(0.,.068,x.shape)
    rgb=value[...,None]*[(1.,.987,.978),(1.,.936,.87),(.945,.992,.943)][kind]
    rgb+=(lichen+.34*fringe)[...,None]*[.137,.227,.186]
    if kind==1:
        rgb+=(edge*plate+.29*fissure)[...,None]*[.178,.052,-.043]
    return np.dstack((rgb,np.ones(x.shape))).astype('f')


def bark_images():
    return [image(name,bark_tile(i),True) for i,name in enumerate(
        ('Willow furrows','Pine plates','Camphor mosaic'))]


class Painting:
    """Small software rasterizer for individual curved, tapered leaf blades."""
    def __init__(self, seed):
        self.r = random.Random(seed).uniform
        self.tilt = random.Random(14*seed+715).uniform
        self.p = np.zeros((512,512,4),dtype='f')
        self.normal=np.empty_like(self.p)
        self.normal[:]=(.5,.5,1.,1.)

    def stroke(self,a,b,width,v,blade=False):
        x,y = a
        dx,dy = b[0]-x,b[1]-y
        length = max(1.,sqrt(dx*dx+dy*dy))
        bend = self.r(-.16,.16)*length if blade else 0.
        pad = abs(bend)+width+2
        left,right = max(3,int(x+min(0,dx)-pad)), min(509,int(x+max(0,dx)+pad))
        bottom,top = max(3,int(y+min(0,dy)-pad)), min(509,int(y+max(0,dy)+pad))
        if top<=bottom or right<=left:
            return
        q,u = np.ogrid[bottom:top,left:right]
        t = ((u-x)*dx+(q-y)*dy)/(length*length)
        cross = ((q-y)*dx-(u-x)*dy)/length - bend*(4*t*(1-t))
        radius = width * (np.maximum(0,4*t*(1-t))**.76 if blade else 1.)
        if blade and width>4.6:
            radius*=1.+.036*np.sin(t*53.+np.sign(cross))
        signed = radius-np.abs(cross)
        inside = (signed>-.45)&(t>=0)&(t<=1)
        out = self.p[bottom:top,left:right]
        if blade:
            l = v*(.83+.2*t+.09*np.sign(cross)+.13*np.exp(-cross*cross*1.5))
            if width>4.6:
                l*=1.+.084*(.5+.5*np.cos((t-.071*np.abs(cross))*28.))**8
            hue = np.array([self.r(.91,1.05),1.,self.r(.72,1.07)])
            # Curvature is local to the individual blade. Follow the
            # painted midrib as it bends, then twist its two shoulders
            # about that tangent. Store actual angular information so
            # adjacent leaves can take different colours in raking sun.
            r=self.tilt
            h=t[inside]
            w=cross[inside]
            curl=bend*4.*(1.-2.*h)/length
            amp=1./(length*np.sqrt(1.+curl*curl))
            ux=(dx-dy*curl)*amp
            uy=(dy+dx*curl)*amp
            wing=r(-.82,.82)+r(-.83,.83)*(h-.39)
            wing+=r(.14,.42)*np.tanh(w*.95)
            if width>4.6:
                wing+=.059*np.sin(31*h-abs(w)*1.16)*np.sign(w)
            bow=r(-.52,.49)+r(.32,.93)*(h-.35)
            gx=ux*bow-uy*wing
            gy=uy*bow+ux*wing
            self.normal[bottom:top,left:right][inside,:3]=unit_normals(gx,gy)
        else:
            l,hue = np.zeros_like(cross)+v,np.array([1.,.85,.62])
            self.normal[bottom:top,left:right][inside,:3]=(.5,.5,1.)
        out[inside,:3]=l[inside,None]*hue
        out[inside,3]=np.maximum(out[inside,3],np.clip(signed[inside]+.55,0,1))

    def blade(self,x,y,a,length,w,shade):
        self.stroke((x,y),(x+cos(a)*length,y+sin(a)*length),w,shade,True)

    def tuft(self,drooping):
        """An individual crown of slender leaves on the end of an arching stem."""
        r=self.r
        n=11 if drooping else 9
        tilt=1. if drooping else -1.
        phase=r(0.,tau)
        def axis(t):
            return (256+tilt*25*sin(pi*t)+11*sin(9*t+phase)*t,3+391*t)
        for i in range(n):
            t=i/n
            source=axis(t)
            self.stroke(source,axis((i+1)/n),4.2-2.5*t,.44+.13*t)
            if not i:
                continue
            side=(-1)**i
            reaching=(.84+.16*sin(4.*t))*(1.-.48*t*t)
            span=side*r(94,178)*reaching
            tip=(source[0]+span,source[1]+r(55,115)*(1.-.5*t))
            self.stroke(source,tip,2.2-.61*t,.5+.13*t)
            shade=r(.61,.96)
            for j in range(1,9):
                q=(j-.13)/8
                x=source[0]+span*q
                y=source[1]+(tip[1]-source[1])*q
                angle=pi/2-side*((-1)**j*r(.23,1.17)+.16*(1.-q))
                angle+=r(-.15,.15)
                reach=r(37,81)*(1.-.21*t)
                ex=x+cos(angle)*reach
                y1=min(501,y+sin(angle)*reach)
                if ex>496 or ex<16:ex=x*2-ex
                self.stroke((x,y),(ex,y1),r(5.,9.1),shade*r(.8,1.21),True)
        x,y=axis(1.)
        for j in range(-4,5):
            self.blade(x,y,pi/2.+j*.291,r(46,96),r(4.2,8.4),r(.72,1.12))

    def pine(self):
        """Needles in paired fascicles around short annual shoots."""
        r=self.r

        def tuft(x,y,theta,shade):
            d=r(23,46)
            c,s=cos(theta),sin(theta)
            self.stroke((x,y),(x+c*d,y+s*d),2.3,.39)
            n=int(r(14,23))
            for i in range(n):
                t=(i+r(.13,.88))/n
                opening=r(-1.81,1.81)*(1.-.38*t)
                brightness=shade*(.71+.47*t)*r(.74,1.14)
                length=r(32,71)*(.76+.31*sin(pi*t))
                start=(x+t*c*d,y+t*s*d)
                for shift in (-1,1):
                    angle=theta+opening+shift*r(.039,.117)
                    ray=min(length*r(.86,1.29),
                            (500-start[0])/max(.01,cos(angle)),
                            (start[0]-12)/max(.01,-cos(angle)),
                            (500-start[1])/max(.01,sin(angle)))
                    if ray>9.:
                        self.blade(*start,angle,ray,r(1.36,2.26),brightness*r(.87,1.14))
            self.stroke((x+d*.9*c,y+d*.9*s),(x+(d+8)*c,y+(d+8)*s),2.3,.87*shade)

        x,y=256,4
        lean=r(-24,24)
        for i in range(8):
            t=(i+1)/8
            X,Y=256+lean*sin(t*pi)+r(-3,3),4+355*t
            self.stroke((x,y),(X,Y),4.74-2.95*t,.39+.14*t)
            if i:
                k=(-1)**i
                extent=r(117,163)*(1.-.42*t*t)
                u=x+k*extent
                v=y+r(40,87)*(1.-.56*t)
                px,py=x,y
                angle=pi/2.-k*r(.21,.72)
                for j in range(1,5):
                    f=j*.25
                    a=x+(u-x)*f
                    b=y+(v-y)*f+sin(pi*f)*r(-17,4)
                    self.stroke((px,py),(a,b),3.19-1.69*f,.4)
                    if j>=2:
                        tuft(a,b,angle+r(-.56,.56),r(.61,.94)*(.86+t*.21))
                    px,py=a,b
            x,y=X,Y
        tuft(x,y,pi*.5,1.)

    def spray(self,kind):
        """A leader with alternate lateral shoots, opposed leaves and clear sky gaps."""
        r=self.r
        willow=kind=='willow'
        lean=r(-.25,.25)

        def pos(a,b,t):
            return a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t

        def twig(base,direction,shade,tip):
            length=r(31,53)
            end=(base[0]+cos(direction)*length,base[1]+sin(direction)*length)
            self.stroke(base,end,1.27,.55)
            n=6 if willow else 4
            for i in range(n):
                t=(i+.75)/n
                p=pos(base,end,t)
                theta=direction+(-1)**i*r(.59,1.61)*(1.-.55*t)
                size=r(32,58) if willow else r(27,48)
                w=size*(r(.118,.19) if willow else r(.234,.331))
                # A shoot which reaches the edge turns inwards. Uncut terminal
                # leaves keep even a greatly magnified silhouette natural.
                if p[0]+cos(theta)*size<8 or p[0]+cos(theta)*size>503:
                    theta=pi-theta
                size=min(size,max(9.,(500-p[1])/max(.01,sin(theta))))
                self.blade(*p,theta,size,w,shade*r(.79,1.24)*(.88+.17*t+.10*tip))

        count=9
        x,y=256,4
        height=r(353,389)
        curve=r(-12,12)
        apex=r(-7,7)
        for i in range(1,count+1):
            t=i/count
            X=256+curve*sin(pi*t)+apex*t+r(-2,2)
            Y=4+height*t
            self.stroke((x,y),(X,Y),4.11-2.47*t,.49+.12*t)
            side=(-1)**i
            if i>=2:
                dx=side*r(126,176)*(1.-.57*t**2.25)*(1.+lean*side)
                dx=max(-162,min(dx,162))
                dy=r(76,146)*(1.-.58*t)
                random_bend=r(-24,23)
                steps=4 if t<.69 else 3
                shade=r(.63,.96)*(.91+.18*t)
                px,py=x,y
                for j in range(1,steps+1):
                    k=j/steps
                    qx=x+dx*k+r(-5,5)
                    qy=y+dy*k+random_bend*sin(pi*k)+r(-4,4)
                    self.stroke((px,py),(qx,qy),2.55-1.22*k,.51)
                    if j>1 or t>.63:
                        angle=pi/2-side*(r(.28,1.15) if j%2 else r(-.5,.3))
                        twig((qx,qy),angle,shade*r(.78,1.21),k)
                    px,py=qx,qy
            x,y=X,Y
        twig((x,y),pi*.5,.965,1.)

    def result(self):
        # Dilate the opaque colours into transparent texels for clean mip edges.
        mask=self.p[:,:,3]>0
        for i in range(4):
            for axis in (0,1):
                for step in (-1,1):
                    copy=(~mask)&np.roll(mask,step,axis)
                    self.p[copy,:3]=np.roll(self.p[:,:,:3],step,axis)[copy]
                    self.normal[copy,:3]=np.roll(self.normal[:,:,:3],step,axis)[copy]
                    mask |= copy
        return self.p,self.normal


def unit_normals(nx,ny):
    z=.5/np.sqrt(nx*nx+ny*ny+1.)
    return .5+np.stack((nx*z,ny*z,z),axis=-1)


def blade_atlas(willow):
    """Dorsal and ventral half-blades with raised primary and secondary veins."""
    rng=np.random.default_rng(1739 if willow else 2201)
    v,u=np.mgrid[0:512,0:512]/511.
    t=np.clip((v-.018)/.964,.0,1.)
    # Each blade now has its own curved outline. Keep the main vein on
    # its geometric ridge so the relief and the colour move together.
    bend=.0
    axis=(u-.5)*2.-bend
    width=(.78 if willow else .838)*(4.*t*(1.-t))**(.71 if willow else .64)
    width*=1.08-.16*t if willow else 1.21-.42*t
    # Asymmetric teeth, kept fine enough to disappear in the first mip.
    width*=1.+.013*np.sin(194*t+np.sign(axis))
    vein=np.exp(-(axis*31.)**2)
    edge=np.abs(axis)
    cross=t-.133*edge-.078*edge*edge
    lateral=(.5+.5*np.cos((15 if willow else 9)*tau*cross+np.sign(axis)*2.))**19
    rim=np.exp(-((edge-width)*68.)**2)
    cell=np.sin(71.*t-17.*edge+2.*np.sin(24.*axis))+np.cos(63.*axis+19.*t)
    wax=.85+.059*axis+.016*np.tanh(axis*14.)+.071*t-.141*edge+.117*lateral+.196*vein
    wax+=.015*cell+.073*rim+.044*np.cos(7.*axis-3.3*t)
    wax+=rng.normal(0,.012,wax.shape)
    hue=np.array((.967,1.,.875)) if willow else np.array((.954,1.,.866))
    rgb=wax[...,None]*hue+(vein+.43*lateral)[...,None]*[.075,.025,.06]
    alpha=np.clip((width-edge)*118.+.53,0.,1.)*np.clip((.491-np.abs(v-.5))*180.,0.,1.)
    p=np.dstack((rgb,alpha)).astype('f')
    p[(width-edge)<-.027,:3]=(.83,.85,.73)
    # Opaque swatch for the tiny petioles and radial pine needles.
    p[9:43,9:43]=1.
    n=np.ones_like(p)
    # Keep the physical fold in the mesh. Only the thin secondary
    # veins and the ridge of the midrib belong in the normal map.
    height=.0046*vein+.00113*lateral+.00026*cell
    y,x=np.gradient(height*511.)
    n[:,:,:3]=unit_normals(-x,-y*(.103 if willow else .295))
    n[9:43,9:43,:3]=(.5,.5,1.)
    return p,n


def leaves_atlas():
    tiles=[]
    for i in range(8):
        p=Painting(602+i*39)
        if i%4==0:
            p.tuft(i>0)
        elif i%4==3:
            p.pine()
        else:
            p.spray('willow' if i%4==1 else 'broad')
        tiles.append(p.result())
    atlas=tiles[:4]+[blade_atlas(True)]+tiles[4:]+[blade_atlas(False)]
    def channel(i):
        return np.vstack([np.hstack([tile[i] for tile in row]) for row in (atlas[:5],atlas[5:])])
    return (image('Twigs, buds and trailing willow leaves',channel(0)),
            image('Lamina inclination and venation',channel(1),True,True))


def shader(name,texture,leaf,slopes=None):
    mat=bpy.data.materials.new(name)
    if bpy.app.version < (5,0,0):
        mat.use_nodes=True
    mat.use_backface_culling=not leaf
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.815 if leaf else .932
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=texture
    tex.location=(-840,80)
    vc=tree.nodes.new('ShaderNodeVertexColor')
    vc.layer_name='Pigment'
    vc.location=(-830,380)
    mult=tree.nodes.new('ShaderNodeMixRGB')
    mult.blend_type='MULTIPLY'
    mult.inputs[0].default_value=1.
    mult.location=(-400,240)
    tree.links.new(vc.outputs[0],mult.inputs[1])
    tree.links.new(tex.outputs[0],mult.inputs[2])
    tree.links.new(mult.outputs[0],bsdf.inputs['Base Color'])
    if leaf:
        tree.links.new(tex.outputs[1],bsdf.inputs['Alpha'])
        relief=tree.nodes.new('ShaderNodeTexImage')
        relief.image=slopes
        relief.location=(-842,-260)
        normal=tree.nodes.new('ShaderNodeNormalMap')
        normal.location=(-403,-265)
        normal.inputs['Strength'].default_value=.89
        tree.links.new(relief.outputs['Color'],normal.inputs['Color'])
        tree.links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])
    return mat


class Mesh:
    def __init__(self):
        self.v=[]
        self.rgb=[]
        self.uv=[]
        self.response=[]
        self.training=[]
        self.whip=0
        self.lift=0.
        self.f=[]

    def vert(self,p,uv,c,flex=0.,flutter=0.,distance=0.):
        self.v.append(tuple(p))
        self.uv.append(uv)
        # Store two biomechanical weights in the second UV set. glTF's
        # y-axis is flipped on export, so the browser receives both directly.
        self.response.append((flex,1.-flutter))
        self.training.append((self.whip/1024. if self.lift else 0.,1.-distance*self.lift*.25))
        self.rgb.append((*c,1.))
        return len(self.v)-1

    def build(self,collection,name,x,mat):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.f,shade_flat=False)
        mesh.update()
        layer=mesh.uv_layers.new(name='Growth')
        corners=np.empty(len(mesh.loops),dtype=np.int32)
        mesh.loops.foreach_get('vertex_index',corners)
        layer.data.foreach_set('uv',np.asarray(self.uv,dtype='f')[corners].ravel())
        if name.endswith('Leaves'):
            response=mesh.uv_layers.new(name='Response')
            response.data.foreach_set('uv',np.asarray(self.response,dtype='f')[corners].ravel())
            if name.startswith('Willow_'):
                training=mesh.uv_layers.new(name='Shoreline pruning')
                training.data.foreach_set('uv',np.asarray(self.training,dtype='f')[corners].ravel())
            mesh.uv_layers.active_index=0
        color=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        color.data.foreach_set('color',np.asarray(self.rgb,dtype='f').ravel())
        mesh.color_attributes.active_color=color
        mesh.materials.append(mat)
        obj=bpy.data.objects.new(name,mesh)
        obj.location.x=x
        collection.objects.link(obj)
        return obj


def point(p,angle,distance,h):
    return p + V((cos(angle)*distance,sin(angle)*distance,h))


def catmull(nodes,samples):
    """Sample the centreline and its taper together in four dimensions."""
    pts=[V(p) for p in nodes]
    result=[pts[0]]
    for i in range(len(pts)-1):
        a,b,c,d=pts[max(i-1,0)],pts[i],pts[i+1],pts[min(i+2,len(pts)-1)]
        for j in range(1,samples+1):
            t=j/samples
            result.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+
                               (-a+3*b-3*c+d)*t*t*t))
    return result


def paint(base,k,light=.0):
    return tuple(min(1.,v*k+light) for v in base)


def graft(source,segments):
    """Find the closest spot on a parent limb, including pruned LODs."""
    def projection(a,b):
        delta=b-a
        t=max(0,min(1,(source-a).dot(delta)/max(.00001,delta.length_squared)))
        return a+delta*t
    return min((projection(a,b) for a,b in segments),key=lambda p:(p-source).length_squared)


class Tree:
    """Construct a common skeleton and leaf anchors, then sample it at three LODs."""
    def __init__(self,name,lod):
        self.name=name
        self.lod=lod
        self.wood=Mesh()
        self.leaf=Mesh()
        self.pine=name=='Pine'
        self.willow=name in ('Willow','Shore')
        seeds={'Pine':4123,'Willow':4513,'Shore':78,'Grove':4287,'Elm':2167,'Hackberry':659}
        self.r=random.Random(seeds[name]).uniform
        self.bark=(.244,.166,.118) if self.pine else (.163,.149,.125) if self.willow else (.172,.148,.119)
        self.green=(.094,.218,.116) if self.pine else (.181,.349,.115) if self.willow else (.114,.251,.093)
        self.broad=not (self.pine or self.willow)
        if name=='Elm':
            self.green=(.134,.264,.086)
        if name=='Hackberry':
            self.green=(.086,.234,.093)
        self.stem_id=0
        self.segments=[]
        self.buds=[]
        self.detail=random.Random(74921).uniform
        self.needle=random.Random(3319).uniform
        self.shoots=random.Random(64312).uniform
        self.lamina=random.Random(173105).uniform
        self.heel=[]

    def tube(self,geometry,rank=0):
        self.stem_id+=1
        lod=self.lod
        sides=((19,10,6,4),(11,6,4,3),(6,4,3,3))[lod][rank]
        # Extra spline subdivision on curved Pine trunks/limbs eliminates faceted elbows.
        samples=4 if self.pine and lod==0 and rank<=1 else 3 if lod==0 and rank<=1 else 3 if self.pine and lod==1 and rank==0 else 2 if lod==1 and rank==0 else 1
        nodes=catmull(geometry,samples)
        if lod==1 and rank==1 and geometry[0][2]>1.2:
            # Round the elbows overhead without changing a single span
            # of the lower, walkable envelope on the young side leaders.
            nodes=[p for j,p in enumerate(catmull(geometry,3 if self.pine else 2)) if not j%2 or p.z>4.18]
        if lod==2 and len(nodes)>3:
            nodes=nodes[:1]+nodes[1:-1:2]+nodes[-1:]
        curve=[(v.to_3d(),max(.001,v[3])) for v in nodes]
        if rank==1 and curve[0][0].z>1.2:
            # All secondary leaders spring from an actual ring-to-ring span.
            # Snapping to the nearest surface centre prevents a disconnected
            # fork when the low-detail version has pruned a bend.
            curve[0]=(graft(curve[0][0],self.segments),curve[0][1])
        if rank<=1:
            self.segments.extend((a[0],b[0]) for a,b in zip(curve,curve[1:]))
        m=self.wood
        if not rank:
            self.spine=(len(m.v),sides,curve)
        seed=self.stem_id*2.774
        axis=V((1,0,0))
        total=seed%1
        for i,(p,r) in enumerate(curve):
            u=min(i+1,len(curve)-1)
            v=max(0,i-1)
            direction=(curve[u][0]-curve[v][0]).normalized()
            if abs(axis.dot(direction))>.986:
                axis=V((0,1,0)) if abs(direction.y)<.84 else UP
            normal=direction.cross(axis).normalized()
            axis=normal.cross(direction).normalized()
            if i:
                total+=(p-curve[i-1][0]).length
            for j in range(sides+1):
                theta=tau*j/sides
                groove=sin(6*theta+.38*total+seed)*.083+cos(3*theta-.8*total)*.071
                relief=.055*sin(8*theta+total*3+seed) if not rank else .023*sin(total*4+theta*2)
                dx=axis*cos(theta)+normal*sin(theta)
                flare=0.
                if rank in (1,2) and curve[0][0].z>4.:
                    collar=(p-curve[0][0]).length/curve[0][1]
                    flare=(.43-.19*dx.z)*exp(-.29*collar*collar)
                q=p+dx*(r*(1+groove+relief+flare))
                hue=.94+groove*1.43+relief+.11*dx.z
                if q.z<.7:
                    hue*=.66+.42*max(.0,q.z)
                color=paint(self.bark,hue)
                if rank<2:
                    lichens=max(0.,.48+.37*dx.z+.14*sin(q.x*17+q.z*3)-q.z*.49)
                    color=tuple(c+(b-c)*lichens for c,b in zip(color,(.147,.17,.054)))
                # Follow each turn of a scarred trunk with an integral
                # number of wraps. Twigs sample just part of the same grain.
                width=2. if not rank else 1. if geometry[0][3]>.15 else max(.12,geometry[0][3]*4.18)
                u=.37*sin(seed)+width*(j/sides+.017*sin(theta*.5)*sin(total*2.114))
                if not rank:
                    u+=.061*sin(total*2.06+seed)
                uv=(u,total*(.73 if self.willow else .81))
                n=m.vert(q,uv,color)
                if i and j:
                    m.f.append((n-sides-2,n-sides-1,n,n-1))
        return [p for p,_ in curve]

    def roots(self,r):
        # Smooth, soil-hugging buttress roots that taper gradually into turf
        # instead of arching above the ground like rigid claws.
        for i in range(7):
            a=tau*i/7+self.r(-.24,.24)
            d=self.r(1.55,2.75)*r
            base=point(V((0,0,0)),a,r*.28,self.r(.18,.34))
            mid=point(V((0,0,0)),a+self.r(-.08,.08),r*.82,self.r(.035,.075))
            foot=point(V((0,0,0)),a+self.r(-.18,.18),d*.62,self.r(-.04,.012))
            toe=a+self.r(-.22,.22)
            turn=point(V((0,0,0)),toe,d*.88,-.18)
            # Roots on the narrow bank of the creek continue into the bed,
            # below the water line even for the smaller courtyard specimens.
            end=point(V((0,0,0)),toe,d,-1.05)
            if self.lod<2:
                leader=self.tube([(*base,r*.44),(*mid,r*.39),(*foot,r*.23),(*turn,.085),(*end,.024)],1)
                if not self.lod:
                    self.heel.append((leader[min(6,len(leader)-1)],toe))

    def wound(self,position,azimuth,size):
        """Roll a lip of old bark around an exposed, contracting cut."""
        m=self.wood
        start,sides,curve=self.spine

        def point_on_ring(i,j):
            return V(m.v[start+i*(sides+1)+(j%sides)])

        def sample(u,v):
            # Follow the actual asymmetric cross sections of the trunk.
            i=int(v)
            j=int(u+sides)-sides
            p=point_on_ring(i,j).lerp(point_on_ring(i,j+1),u-j)
            q=point_on_ring(i+1,j).lerp(point_on_ring(i+1,j+1),u-j)
            return p.lerp(q,v-i)

        row=round(position)
        origin,r=curve[row]
        width=size*sides/(tau*r)
        length=size*2.47/(curve[row+1][0]-curve[row-1][0]).length
        facing=V((cos(azimuth),sin(azimuth),.08))
        slot=max(range(sides),key=lambda j:(point_on_ring(row,j)-origin).normalized().dot(facing))
        rhythm=position+3.1*azimuth
        rings=[(1.17,-.19,.85),(.96,.146,1.16),(.74,.267,1.04),(.59,.216,.49),
               (.54,.147,.78),(.38,.121,1.),(.31,.112,.75),(.11,.096,.86)]
        segments=17
        for k,(scale,height,light) in enumerate(rings):
            for j in range(segments+1):
                a=tau*j/segments
                ripple=1.+.067*sin(3*a+rhythm)+.082*cos(4*a-.24*rhythm)
                x=(cos(a)-.15*sin(a))*scale*ripple
                y=sin(a)*scale*(1.+.13*cos(5*a))-.1
                u=slot+width*x
                v=position+length*y
                p=sample(u,v)
                spine=curve[int(v)][0].lerp(curve[int(v)+1][0],v%1.)
                rise=height+.021*sin(4*a)*(1. if k<4 else .3)
                pig=self.bark if k<4 else (.26,.183,.118)
                tone=light*(.91+.198*cos(a*2.61+rhythm))
                n=m.vert(p+(p-spine).normalized()*(rise*size),(.27+.051*x,.4+.078*y),paint(pig,tone))
                if j and k:
                    m.f.append((n-segments-2,n-segments-1,n,n-1))
        m.f.append(tuple(range(n-segments,n)))

    def age(self):
        # Keep the raised scars above the walking envelope and the fine
        # feeder roots entirely below its lower edge. The primary foot and
        # lower trunk retain their original surveyed surface.
        scars={
            'Willow':[(13.92,-2.64,.119),(17.26,.71,.074)],
            'Shore':[(10.06,-1.89,.134),(15.36,1.48,.093),(20.16,-1.77,.077)],
            'Pine':[(13.52,.89,.108),(18.97,2.43,.073),(24.6,-1.82,.049)],
            'Grove':[(15.61,-2.54,.091),(19.5,.31,.065)]}
        for station,bearing,size in scars[self.name]:
            self.wound(station,bearing,size)
        for i,(root,a) in enumerate(self.heel):
            side=1. if i%2 else -1.
            angle=a+side*(.76+.42*sin(i*2.74))
            width=.038+.013*sin(i*5.78)
            knee=point(root,angle,.147+.038*cos(i),.0)
            knee.z=.039+.017*cos(i*4.89)
            toe=point(knee,angle-.58*side,.128,.0)
            toe.z=-.044
            self.tube([(*root,width),(*knee,.77*width),(*toe,.49*width),
                       (*point(toe,angle,.05,-1.01),.005)],2)

    def fan(self,p,q,width,col,texture,twist,roll=0.):
        """Three short compound shoots around one growing tip.

        All three have their own rachis and curvature; the two shorter
        branches meet the leader at vertices retained in every mesh.
        """
        delta=q-p
        d=delta.normalized()
        side=d.cross(UP if abs(d.z)<.94 else V((0,1,0))).normalized()
        across=side*cos(twist)+d.cross(side)*sin(twist)
        above=d.cross(across)
        key=p.x*1.3-p.y*4.3+p.z*6.18+twist*5.1
        phase=sin(key)
        extent=width*(.56+.05*phase)
        if self.pine:
            extent*=1.14
        mid=self.compound(p,q,extent,col,texture,twist,roll,True)
        sign=-1 if phase<0 else 1
        for i in range(2):
            # The first lateral leaves at the base and the second at
            # the elbow. Their light-seeking tips rise into other planes.
            sign=-sign
            t=(.632,.851)[i]+.156*cos(key+1.4*i)
            start=mid if i else p
            compass=.64*sign+1.04*sin(1.56*key+i*2.1)
            radial=across*(sign*cos(compass))+above*sin(compass)
            radial*=width*((.35,.315)[i]+.069*sin(key-2.*i))
            end=p+delta*t+radial
            # Lateral branches tend to sag lower on the shaded parts.
            # A more open, flattened growing tip belongs to the pine.
            droop=.042 if self.broad else .069 if self.pine else .098
            height=.09-droop+(.134 if self.pine else .21)*cos(key*1.86+1.32*i)
            end+=UP*delta.length*height
            reach=.443+.085*sin(3.61*key+2.3*i)-i*.032
            hue=.925+.183*cos(key*.61+i*2.51)
            bearing=twist+sign*(1.07+.47*cos(key+1.8*i))
            tex=0 if self.willow and (phase>0 or i) else texture
            self.compound(start,end,width*reach,paint(col,hue),tex,bearing,-.94*roll,False,.5*i)

    def compound(self,p,q,width,col,texture,twist,roll,main,join=0.):
        m=self.leaf
        v=q-p
        d=v.normalized()
        a=d.cross(UP if abs(d.z)<.94 else V((0,1,0))).normalized()
        b=d.cross(a).normalized()
        rows=((4,2,2) if main else (3,2,2))[self.lod]
        columns=1 if self.lod==2 and not main else 2
        tile=int(abs(twist*335.3+p.x*19.52+p.z*25.82))%2
        phase=sin(p.x*4.19+p.y*3.71+twist*2.61)
        lift=.123 if self.willow else .094 if self.pine else .15+.085*phase
        # A fold extends all the way to the terminal bud. The two
        # laterals do not have matching radii or a shared plane.
        curl=.99+.257*phase
        sway=twist*11.01+q.x*7.1-q.z*3.38
        mid=None
        for j in range(rows+1):
            t=j/rows
            along=join+(1.-join)*t
            angle=twist+roll*(t-.5)+.19*phase*sin(pi*t)
            across=a*cos(angle)+b*sin(angle)
            fold=d.cross(across)
            center=p+v*t+UP*(lift*v.length*sin(pi*t))
            center+=fold*(width*.087*sin(t*pi)*sin(t*5.1+sway))
            if j*2==rows:
                mid=center
            for i in range(columns+1):
                u=i/columns
                uv=((texture+.005+(u if phase>0 else 1-u)*.99)/5,(tile+.005+t*.99)/2)
                s=u-.5
                radial=abs(s)
                phi=curl*(.205+.72*radial)+.23*sin(sway+9.41*t+s*3.8)
                radius=width*(1.037+.14*cos(sway-8.47*t+s*4.78))
                bend=radius*radial*sin(phi)
                sweep=.116*width*radial*sin(sway-5.2*t+s*5.)
                pos=center+across*(s*radius*cos(phi))+fold*bend+d*sweep
                if self.pine and pos.z<2.64:
                    pos.z=2.64+.14*(pos.z-2.64)
                shade=(.68+t*.61)*(1.+.22*phase*s+.092*radial*cos(7.9*t+s*3.4))
                n=m.vert(pos,uv,paint(col,shade),.094*along*along,along*.64,along)
                if i and j:
                    m.f.append((n-columns-2,n-columns-1,n,n-1))
        return mid

    def candle(self,base,angle,size,color,count):
        """A new pine shoot bearing pairs of needles on its terminal wood."""
        r=self.needle
        m=self.leaf
        tip=point(base,angle,size*r(.46,1.18),size*r(.57,1.24))
        axis=(tip-base).normalized()
        right=axis.cross(UP).normalized()
        forward=axis.cross(right)
        for i in range(2):
            p=base if not i else tip
            width=.006 if not i else .0029
            light=(.103,.054,.023) if not i else (.303,.216,.053)
            for k in range(3):
                theta=k*tau/3
                p0=p+(right*cos(theta)+forward*sin(theta))*width
                n=m.vert(p0,SOLID,light,.009*i)
                if i:
                    a=n+1 if k<2 else n-2
                    m.f.append((n-3,a-3,a,n))
        t0=r(0,tau)
        for j in range(count):
            t=(j+r(.18,.84))/count
            root=base.lerp(tip,t)
            theta=t0+j*2.39996
            lateral=right*cos(theta)+forward*sin(theta)
            side=axis.cross(lateral)
            needle=axis*(.24+.58*t)+lateral*r(.36,.97)
            shade=r(.73,1.22)*(.77+.36*t)
            for sign in (-1.,1.):
                d=(needle+side*sign*r(.04,.14)).normalized()
                end=root+d*r(.057,.132)+UP*r(.003,.026)
                half=(side+axis*.21)*r(.0017,.0031)
                n=m.vert(root-half,SOLID,paint(color,shade*.57),.009*t)
                m.vert(root+half,SOLID,paint(color,shade*.74),.009*t)
                hue=(color[0]*1.24,color[1]*1.08,color[2]*.86)
                m.vert(end,SOLID,paint(hue,shade*1.23),.009*t,.38)
                m.f.append((n,n+1,n+2))

    def blade(self,start,end,side,fold,color,flex,willow,attachment=0.,fine=True):
        """Sweep a folded blade along a twisted midrib, from petiole to tip."""
        m=self.leaf
        r=self.lamina
        def add(p,u,t,light,flutter=None):
            uv=((4.+u)*.2,((0 if willow else 1)+.019+.961*t)*.5)
            return m.vert(p,uv,paint(color,light),flex,t if flutter is None else flutter,attachment)
        mid=end-start
        axis=mid.normalized()
        lateral=(side-axis*axis.dot(side)).normalized()
        front=axis.cross(lateral)
        if front.dot(fold)<0:
            front.negate()
        radius=side.length
        twist=r(-1.04,1.04)
        camber=r(.14,.43)
        hook=r(-.53,.53)
        off=r(-.099,.099)
        bow=fold*r(.71,1.13)
        if self.lod and willow:
            # Retain each hanging leaf when the stem is seen sideways.
            # At projected widths of about a pixel use the core of the
            # same leaf texture, to keep the shrinking sides from eroding.
            t=.446+.051*twist
            aim=twist*.28
            u=lateral*cos(aim)+front*sin(aim)
            shoulder=start+t*mid+bow*.83+u*(.37*radius*hook)
            span=radius*(1.32 if self.lod==1 else 1.40)
            if self.lod==2:
                # Sub-pixel leaves are narrow tapered wedges. One edge
                # straddles the exact stem node. Store its full width at
                # that node to preserve the area of the folded lamina.
                left=add(start-u*span,.221,.231,.78,0.)
                right=add(start+u*span,.779,.231,.94,0.)
                tip=add(end,.5,.953,1.17,1.)
                m.f.append((left,tip,right))
                return
            rib=shoulder-front*(camber*span)
            first=add(start,.5,0.,.64)
            left=add(rib-u*span*(1.-off),.174,t,.91)
            right=add(rib+u*span*(1.+off),.826,t,1.06)
            tip=add(end,.5,1.,1.14)
            if fine and start.z<3.85:
                ridge=add(shoulder,.5,t,1.066)
                m.f.extend(((first,left,ridge),(first,ridge,right),
                            (left,tip,ridge),(ridge,tip,right)))
            else:
                m.f.extend(((first,left,right),(left,tip,right)))
            return
        first=add(start,.5,0.,.64)
        prev=None
        # Put the extra rows on the lower part of a hanging branch. They
        # are most conspicuous when the visitor looks along the leaf edge.
        if willow and start.z<3.68:
            steps=(.128,.331,.557,.765,.917)
        elif willow and start.z<4.68:
            steps=(.202,.474,.738,.913) if fine else (.236,.521,.793)
        else:
            steps=(.217,.493,.791) if fine else (.297,.708)
        for t in steps:
            angle=twist*(t-.27)
            right=lateral*cos(angle)+front*sin(angle)
            normal=front*cos(angle)-lateral*sin(angle)
            bell=4*t*(1.-t)
            profile=bell**(.71 if willow else .64)*((1.08-.16*t) if willow else (1.21-.42*t))
            spine=start+mid*t+bow*bell+right*(radius*hook*bell*t)
            # Give the serrated alpha edge a little room outside the true
            # outline. UV and position advance by the same extra width.
            edge=min(.487,(.39 if willow else .419)*profile+.098)
            w=radius*edge/(.39 if willow else .419)
            h=camber*w*(.81+.36*t)
            j=add(spine-right*w*(1.-off)-normal*h*(1.-.42*angle),.5-edge,t,.84+.13*t)
            add(spine,.5,t,1.02+.121*t)
            add(spine+right*w*(1.+off)-normal*h*(1.+.42*angle),.5+edge,t,.94+.15*t)
            if prev is None:
                m.f.extend(((first,j,j+1),(first,j+1,j+2)))
            else:
                m.f.extend(((prev,j,j+1,prev+1),(prev+1,j+1,j+2,prev+2)))
            prev=j
        end_id=add(end,.5,1.,1.14)
        m.f.extend(((prev,end_id,prev+1),(prev+1,end_id,prev+2)))

    def leaflets(self,p,q,shade,secondary=False):
        """A willow whip with a live midrib, short petioles and free tips."""
        r=self.shoots
        m=self.leaf
        length=(q-p).length
        steps=max(3,round(length/.31))
        theta=r(0,tau)
        plane=V((cos(theta),sin(theta),0))
        ortho=UP.cross(plane)
        amp=min(.21,.087*length)
        skew=r(-.69,.94)
        weight=min(.98,.17+.176*length)
        axis=[]
        for j in range(steps+1):
            t=j/steps
            v=p.lerp(q,t)+plane*(amp*sin(4.47*t)*sin(pi*t))
            v+=ortho*(amp*(skew+.217*sin(7*t))*sin(t*pi))
            axis.append(v)
            tone=paint((.175,.135,.045),.78+.27*t)
            if self.lod:
                # At sub-pixel radii a gently twisting centreline carries
                # the same nodes. Keep an equal projected area on average.
                for k in range(2):
                    pos=point(v,theta+j*.562+k*pi,.0081-.0056*t,.0)
                    n=m.vert(pos,SOLID,tone,weight*t*t,0.,t)
                if j:
                    m.f.append((n-3,n-2,n,n-1))
            else:
                for k in range(3):
                    point_on_stem=point(v,theta+k*tau/3,.0058-.0041*t,.0)
                    n=m.vert(point_on_stem,SOLID,tone,weight*t*t,0.,t)
                    if j:
                        a=n+1 if k<2 else n-2
                        m.f.append((n-3,a-3,a,n))
        interval=r(.046,.064)
        if self.name=='Willow':
            interval*=1.11 if q.z<3.75 else 1.49
        count=max(4,int(length/interval))
        a=theta
        for j in range(count):
            t=(j+r(.17,.83))/count
            f=steps*t
            root=axis[int(f)].lerp(axis[int(f)+1],f%1)
            a+=r(2.24,3.29)
            ray=V((cos(a),sin(a),0))
            offset=r(.044,.11)*(.8+.23*sin(t*3.4))
            tip=root+ray*offset-UP*r(.059,.148)
            # Leave room below the pruned whip for its last leaf. Use
            # the same attachment weight as the runtime shoreline cut.
            # Keep the tip and both shoulders on a single curved blade.
            if self.name=='Willow':
                floor=2.70-t*m.lift
                if tip.z<floor:
                    tip.z=min(root.z-.026,floor)
            normal=UP.cross(ray)
            side=(normal+ray*r(-.86,.86)).normalized()*r(.008,.014)
            fold=ray*r(.013,.029)+UP*r(.006,.019)
            hue=r(.79,1.23)*(.91+.21*t)
            back=r(-.34,.43)
            palette=(shade[0]*hue*(.91-.19*back),shade[1]*hue*.968,shade[2]*hue*(1.12+back))
            # Interpolate the two neighbouring stem rings. This also
            # preserves the attachment when the shore pruning lifts a whip.
            lo=int(f)/steps
            flex=weight*(lo*lo+(f%1)*(2*lo+1./steps)/steps)
            self.blade(root,tip,side,fold,palette,flex,True,t,not secondary)

    def pendant(self,base,anchor,end,shade,twist,span,main):
        """Near-bank stems occupy different planes even when seen end-on."""
        m=self.leaf
        if not main:
            for j,p in enumerate((base,anchor)):
                for k in range(3):
                    a=k*tau/3
                    u=(anchor-base).normalized()
                    v=u.cross(UP if abs(u.z)<.94 else V((1,0,0))).normalized()
                    pos=p+(v*cos(a)+u.cross(v)*sin(a))*(.006 if j==0 else .0038)
                    n=m.vert(pos,SOLID,(.136,.09,.045))
                    if j:
                        other=n+1 if k<2 else n-2
                        m.f.append((n-3,other-3,other,n))
        self.leaflets(anchor,end,shade,not main)
        # Side whips share a woody base, with individual weights along
        # their lengths. Keep all shortened tips above the parent cut.
        if anchor.z-end.z>.87 and (self.name=='Shore' or main or end.z<3.04):
            lift=m.lift
            for side in (-1,1) if main else (1,):
                ratio=.73+.18*sin(3.61*twist+side*1.7)
                m.lift=lift*ratio
                tip=point(anchor.lerp(end,ratio),twist+side*1.51,span*(.27+.095*side),0.)
                self.leaflets(anchor,tip,paint(shade,1.+side*.092),True)
            m.lift=lift

    def flush(self,p,angle,size,col):
        """Last-year wood and a spray of actual folded leaves or needles."""
        r=self.detail
        q=point(p,angle,size*r(.47,.88),size*r(.11,.48))
        knee=point(p.lerp(q,.56),angle+pi*.5,size*r(-.121,.121),size*r(-.063,.064))
        self.tube([(*p,.012),(*knee,.007),(*q,.002)],3)
        if self.pine:
            self.candle(knee.lerp(q,.26),angle-1.21,.158,col,9)
            self.candle(knee.lerp(q,.55),angle+1.32,.137,col,8)
            self.candle(q,angle,.123,col,14)
            return
        n=11
        for j in range(n):
            t=(j+r(.12,.86))/n
            root=p.lerp(knee,t*2) if t<.5 else knee.lerp(q,2*t-1)
            a=angle+(-1)**j*r(.22,1.88)
            if self.willow:
                length=r(.072,.132)
                width=r(.009,.015)
                height=r(-.162,-.071)
            else:
                length=r(.088,.156)
                width=r(.024,.043)
                height=r(-.059,.088)
            end=point(root,a,length,height)
            mid=root.lerp(end,.47)+UP*length*.21
            tilt=r(-.63,.63)
            left=point(mid,a+pi/2,width,width*(tilt-.24))
            right=point(mid,a-pi/2,width,width*(-tilt-.24))
            tone=paint(col,(.84+.52*t)*r(.82,1.28))
            self.blade(root,end,(right-left)*.53,UP*length*.207,tone,0.,self.willow)

    def shade_buds(self):
        """Bake the density of nearby foliage above each growing tip."""
        anchors=np.asarray(self.buds,dtype='f')
        for m in [self.leaf,self.wood]:
            tint=np.asarray(m.rgb,dtype='f')
            xyz=np.asarray(m.v,dtype='f')
            for start in range(0,len(xyz),2048):
                delta=xyz[start:start+2048,None,:]-anchors[None,:,:]
                delta[:,:,2]=delta[:,:,2]*.72+.45
                d2=np.einsum('ijk,ijk->ij',delta,delta)
                occlusion=np.exp(-d2*.65).sum(axis=1)
                if m is self.leaf:
                    # Nearby shoots darken each other at twig scale, while
                    # diffuse sky still filters sideways between the limbs.
                    overlap=np.exp(-d2*1.68).sum(axis=1)
                    light=np.clip(1.22-.071*occlusion-.052*overlap,.49,1.19)
                    tint[start:start+2048,:3]*=np.stack([light**1.29,light,light**.59],axis=1)
                else:
                    tint[start:start+2048,:3]*=np.clip(1.02-.057*occlusion,.68,1.)[:,None]
            m.rgb=tint

    def tips(self,p,size,k,low,previous):
        r=self.r
        pine=self.pine
        self.buds.append(tuple(p))
        n=10 if pine else 8
        phase=r(0,tau)
        # Each tier uses precisely the same buds, growth and number of
        # laterals. Only the sampling of a shoot becomes coarser.
        vigour=.5+.26*sin(p.x*1.76+p.y*1.29-p.z*.8)+.24*cos(p.y*1.82+p.z*2.44)
        active=n-(vigour<.72)-(vigour<.35)
        axis=(p-previous).normalized()
        if self.broad:
            # Flushes are correlated along each bough. Young yellow-green
            # leaves and older deep green ones form irregular small patches.
            age=.5+.32*sin(p.x*1.57+p.z*1.03)+.18*cos(p.y*2.13+p.z)
            colour=(self.green[0]*(.71+.61*age),self.green[1]*(.88+.29*age),
                    self.green[2]*(1.16-.41*age))
        else:
            colour=self.green
        if self.lod==0:
            for j in range(2 if self.pine or vigour>.52 else 1):
                self.flush(p,phase+2.39996*j,size,paint(colour,k))
        for i in range(n):
            a=phase+i*2.39996+r(-.31,.31)
            h=r(-.11,.57) if pine else r(-.29,.8)
            q=point(p,a,size*r(.44,1.14),size*h)
            root=p
            if self.broad:
                # Alternate lateral twigs grow from successive positions
                # along the wood, leaving some daylight around the terminal.
                root=p.lerp(previous,(.0,.27,.58,.11,.36,.64,.17,.49)[i])
                q=root+(q-p)*(.75+.21*vigour)+axis*(size*(.17+.086*cos(i)))
            if pine:
                h=.07+.83*h
                q.z=p.z+size*h
                q+=V((p.x,p.y,0)).normalized()*size*.166
            width=size*r(.71,1.21)
            color=paint(colour,k*r(.74,1.39))
            angle=r(-1.31,1.31)
            roll=r(-1.43,1.43)
            if self.broad:
                width*=.87+.16*vigour
                roll*=1.28
            if self.pine:
                width*=.843+.052*vigour
                roll*=1.16
            if i<active:
                self.fan(root,q,width,color,
                         1 if self.willow else 3 if pine else 2,angle,roll)
            if self.willow and i<5:
                t=r(.36,.715)
                anchor=p.lerp(q,t)+UP*(.123*(q-p).length*sin(pi*t))
                length=min(max(.5,anchor.z-low+r(-.11,.24)),r(1.35,5.12))
                habit=.46*sin(p.x*1.45+p.y*.74)+.38*cos(p.y*1.49+p.x*.57)
                length=max(.34,min(anchor.z-2.76,length-.21+.58*habit+.36*sin(a*12.559)))
                end=point(anchor,a,r(.076,.45),-length)
                shade=paint(self.green,k*r(.84,1.54))
                twist=r(0,tau)
                w=r(.52,.96)*min(1.,length*.77)
                if self.name=='Shore':
                    if i>=3:
                        continue
                    opening=exp(-((anchor.x-6.71)/1.06)**2)
                    accent=.93*max(.0,sin(anchor.x*1.56-anchor.y*1.24))**3*(1.-opening)-.18*opening
                    end.z=max(2.55,min(anchor.z-.26,end.z+.54+.42*sin(anchor.x*3.1+anchor.y)-accent))
                # A few outer whips are allowed to sweep the pond. The
                # gardening cut is stored per attachment, so an entire
                # shoot can be kept short wherever a path or rock is below.
                if self.name=='Willow' and i<2 and end.z<4.28 and end.xy.length>2.44:
                    self.leaf.whip+=1
                    margin=.97+.51*sin(anchor.x*3.31+1.23*anchor.y+twist)+.31*cos(a*3.)
                    self.leaf.lift=min(2.66,max(.0,end.z-margin))
                    end.z-=self.leaf.lift
                if i<5-(vigour<.35):
                    if i==0:
                        self.tube([(*p,.015),(*anchor,.009)],3)
                    self.pendant(p,anchor,end,shade,twist,w,i==0)
                self.leaf.lift=0.

    def fork(self,start,elbow,tip,radius,scale,shade,count=6,low=2.36):
        r=self.r
        axis=V(tip)-V(start)
        side=axis.cross(UP).normalized()
        root=V(start)
        knee=V(elbow)
        end=V(tip)
        bend=root.lerp(knee,.58)+side*r(-.24,.25)
        rise=knee.lerp(end,.68)+side*r(-.29,.26)+UP*r(-.18,.11)
        profile=[(*root,radius),(*bend,radius*.86),(*knee,radius*.67),
                 (*rise,radius*.44),(*end,radius*.15)]
        leader=self.tube(profile,1)
        # Choose every bud on a fixed high-resolution curve. Only the twig
        # base follows simplification of the parent, never the entire spray.
        guide=[v.to_3d() for v in catmull(profile,2)]
        for i in range(count):
            t=(i+1)/count
            f=(len(guide)-1)*(.36+t*.584 if self.broad else .5+t*.43)
            p=guide[int(f)].lerp(guide[int(f)+1],f%1)
            a=t*13.12+start[2]*5+sin(t*11)
            spread=scale*r(.42,1.22)
            q=point(p,a,spread,spread*(r(.02,.51) if self.pine else r(.25,1.02)))
            if self.pine:
                q.z=max(q.z,2.71)
            if self.broad:
                q.z=max(q.z,4.51)
            j=p.lerp(q,r(.42,.67))+side*r(-.15,.24)-UP*.098
            join=graft(p,zip(leader,leader[1:]))
            twig=self.tube([(*join,radius*.29),(*j,radius*.21),(*q,.009)],2)
            w=r(.72,1.24)*scale
            self.tips(q,w,shade*r(.67,1.13),low,j)
        self.tips(end,scale,shade,low,guide[-2])

    def willow_tree(self):
        self.roots(.41)
        self.tube([(0,0,-.77,.53),(.05,.01,.33,.382),(.18,-.08,1.22,.319),
                   (.12,.025,2.04,.328),(.49,-.06,2.67,.35),(.39,.35,3.52,.254),
                   (.72,.58,4.33,.209),(.61,.34,5.44,.186),(1.1,.17,6.47,.124),
                   (1.45,.29,7.39,.057)])
        for a,b,c,d,k,h in [
            ((.47,-.02,2.61),(1.38,-1.89,3.53),(3.21,-2.05,4.57),.219,1.05,.66),
            ((.43,.18,3.12),(-1.64,.94,4.02),(-3.82,1.06,5.25),.212,1.07,.75),
            ((.55,.47,3.95),(.12,2.29,4.38),(-.44,3.17,6.1),.182,1.09,.8),
            ((.61,.56,4.23),(-1.03,-1.25,4.29),(-2.68,-2.56,5.4),.17,1.05,.85),
            ((.72,.39,5.11),(2.29,1.44,5.44),(3.86,1.51,6.41),.148,1.15,.98),
            ((.78,.29,5.67),(-.17,-1.69,6.4),(.15,-3.14,7.31),.139,1.19,.93),
            ((.69,.41,5.18),(-1.03,1.29,6.2),(-1.66,1.98,7.66),.152,1.27,1.11),
            ((.91,.16,6.25),(2.17,-.5,6.8),(3.11,-.29,8.11),.132,1.17,1.12),
            ((1.1,.16,6.48),(.72,1.14,7.47),(.92,1.14,8.93),.097,1.14,1.25),
            ((1.38,.28,7.28),(-.48,-.45,8.21),(-1.49,-.98,8.53),.089,1.29,1.18),
        ]:
            self.fork(a,b,c,d,k,h,8,2.96)

    def shore(self):
        self.roots(.43)
        self.tube([(0,0,-.77,.59),(-.046,.04,.38,.414),(.15,-.05,1.53,.35),(.76,.24,2.8,.366),
                   (1.99,.43,3.78,.298),(3.44,-.36,4.35,.268),(4.39,-.35,5.58,.224),
                   (5.69,-.65,5.95,.195),(7.79,.17,6.29,.148),(9.89,.01,7.05,.091),
                   (11.84,.35,7.58,.044)])
        for j,(start,knee,end,thick) in enumerate([
            ((.76,.24,2.8),(1.34,1.26,4.46),(.68,1.53,5.98),.23),
            ((1.99,.43,3.78),(1.43,-1.42,4.78),(2.56,-1.95,6.67),.21),
            ((3.44,-.36,4.35),(4.34,1.13,4.71),(3.59,2.94,6.41),.176),
            ((4.39,-.35,5.58),(5.43,-2.09,5.82),(6.58,-2.67,7.15),.165),
            ((5.69,-.65,5.95),(6.31,1.34,6.01),(7.1,2.31,6.67),.145),
            ((5.3,-.6,5.87),(5.68,.12,7.67),(5.12,.55,8.83),.143),
            ((7.79,.17,6.29),(8.43,-1.58,6.82),(9.61,-2.06,7.23),.122),
            ((7.79,.17,6.29),(8.78,1.46,6.47),(9.76,2.11,7.38),.114),
            ((9.89,.01,7.05),(10.61,-.94,7.52),(11.83,-1.76,8.33),.092),
            ((10.4,.05,7.17),(10.78,.96,7.54),(11.3,1.58,8.16),.068),
            ((11.84,.35,7.58),(12.15,.84,8.06),(12.79,.92,8.41),.044),
        ]):
            self.fork(start,knee,end,thick,1.12 if j<6 else .935,.76+.03*j,6,
                      2.64 if j<6 else 3.54 if j<8 else 4.77)

    def pine_tree(self):
        self.roots(.379)
        self.tube([(0,0,-.77,.448),(-.043,.032,.38,.322),(.19,.083,1.28,.292),
                   (.27,.19,2.01,.271),(-.09,.27,2.82,.24),(-.64,.126,3.38,.209),
                   (-.99,.13,4.1,.212),(-.79,.07,4.72,.176),(-.16,-.22,5.06,.152),
                   (.13,-.26,5.79,.125),(-.06,-.15,6.33,.114),(-.82,-.017,6.9,.076),
                   (-.66,.13,7.45,.061)])
        for j,(p,q,b,w) in enumerate([
            ((-.09,.27,2.82),(1.51,.36,2.46),(3.57,-.48,2.81),.128),
            ((-.64,.126,3.38),(-1.94,-.51,3.11),(-3.92,-.79,3.85),.151),
            ((-.99,.13,4.1),(-1.55,1.41,3.61),(-2.35,2.94,4.16),.112),
            ((-.79,.07,4.72),(.53,-1.31,4.06),(1.03,-2.48,4.53),.133),
            ((-.16,-.22,5.06),(1.28,.95,4.72),(2.98,1.26,4.98),.135),
            ((.13,-.26,5.79),(-1.18,.19,5.36),(-2.86,-.37,5.92),.117),
            ((-.06,-.15,6.33),(-.22,.88,6.13),(-.47,2.42,6.61),.095),
            ((-.06,-.15,6.33),(1.23,-.76,6.01),(2.04,-1.34,6.84),.087),
            ((-.82,-.017,6.9),(-1.22,-.79,6.57),(-1.77,-1.67,6.97),.077),
            ((-.66,.13,7.45),(.49,.57,7.39),(1.27,.85,7.61),.055),
            ((-.66,.13,7.45),(-1.08,.74,7.6),(-1.43,1.04,7.94),.052),
        ]):
            self.fork(p,q,b,w,1.03-.022*j,.74+j*.039,7)
        self.tube([(-.89,.08,4.05,.086),(-1.34,-.28,4.43,.071),(-1.77,-.11,4.78,.042),
                   (-1.86,-.17,5.07,.005)],1)

    def grove(self):
        self.roots(.356)
        self.tube([(0,0,-.77,.481),(.01,.09,.33,.322),(-.073,.04,1.23,.27),
                   (-.108,.035,1.94,.252),(.14,-.25,2.71,.232),(.11,-.53,4.21,.196),
                   (.73,-.19,5.01,.177),(1.09,-.43,6.42,.141),(1.01,-.11,7.64,.112),
                   (.46,-.39,8.09,.07)])
        for j,(start,elbow,end,size) in enumerate([
            ((-.1,.035,1.94),(-.84,.36,3.51),(-2.95,1.84,5.34),.211),
            ((.14,-.25,2.71),(.86,.81,4.52),(3.62,1.31,5.72),.192),
            ((-.84,.36,3.51),(-2.03,-.11,4.81),(-2.98,-1.23,5.91),.154),
            ((.11,-.53,4.21),(1.54,-1.53,4.94),(2.74,-2.63,6.33),.153),
            ((.86,.81,4.52),(.61,2.38,5.36),(.08,3.27,6.76),.13),
            ((-.84,.36,3.51),(-1.36,1.07,5.93),(-1.88,1.72,7.85),.188),
            ((.73,-.19,5.01),(-.35,-1.78,6.29),(-1.46,-2.69,7.12),.141),
            ((1.09,-.43,6.42),(2.18,.22,6.97),(3.54,-.15,8.1),.107),
            ((1.09,-.43,6.42),(.41,1.06,7.58),(.75,1.72,8.63),.112),
            ((1.01,-.11,7.64),(-.18,-.21,8.44),(-1.21,.23,9.23),.074),
            ((.46,-.39,8.09),(.95,-1.25,8.83),(1.31,-1.33,9.62),.087),
        ]):
            self.fork(start,elbow,end,size,1.35,.62+.055*j,8)

    def elm(self):
        """Twin leaders and upswept, comparatively narrow outer boughs."""
        self.tube([(0,0,-.78,.396),(-.14,.11,.71,.29),(.16,.18,1.86,.281),
                   (.05,-.04,3.31,.23),(.54,-.28,4.44,.173),(.77,-.12,5.8,.152),
                   (.82,.05,7.36,.135),(.41,.14,8.43,.082),(.13,.42,9.59,.046)])
        for j,(base,elbow,tip,radius) in enumerate([
            ((.05,-.04,3.31),(-1.13,.25,4.16),(-2.81,.66,6.54),.19),
            ((.54,-.28,4.44),(1.57,-1.2,5.05),(2.55,-2.02,7.53),.139),
            ((.77,-.12,5.8),(1.52,1.38,6.04),(1.63,2.77,7.83),.13),
            ((-.79,.25,3.96),(-1.84,-.61,5.6),(-2.71,-1.71,7.13),.15),
            ((-1.13,.25,4.16),(-1.43,.92,6.12),(-1.53,1.82,8.53),.145),
            ((.82,.05,7.36),(2.13,.32,7.57),(2.75,.47,9.01),.091),
            ((.82,.05,7.36),(.76,-1.27,7.98),(.21,-2.37,9.15),.097),
            ((.41,.14,8.43),(-1.17,.05,8.71),(-1.66,-.05,9.68),.081),
            ((.13,.42,9.59),(.18,.92,9.97),(.76,1.26,10.47),.048),
        ]):
            self.fork(base,elbow,tip,radius,1.27-.019*j,.75+.049*j,7)

    def hackberry(self):
        """A sloping, broad-topped crown, lower on the leeward side."""
        self.tube([(0,0,-.78,.476),(.01,.02,.83,.366),(-.27,-.12,2.35,.317),
                   (-.05,.36,3.71,.24),(.81,.66,5.15,.201),(1.92,.56,6.2,.159),
                   (2.34,.18,7.27,.119),(3.02,-.27,8.61,.066)])
        for j,(base,elbow,tip,radius) in enumerate([
            ((-.27,-.12,2.35),(-1.52,-.72,3.68),(-3.64,-1.4,5.67),.226),
            ((-.05,.36,3.71),(-1.24,1.87,4.5),(-3.31,2.05,5.68),.166),
            ((.81,.66,5.15),(2.35,1.09,5.46),(3.57,1.5,6.34),.154),
            ((-.05,.36,3.71),(.24,-1.58,5.29),(1.07,-3.03,6.71),.17),
            ((-1.52,-.72,3.68),(-1.41,-1.8,5.91),(-1.62,-2.55,7.59),.157),
            ((.81,.66,5.15),(.18,2.12,6.32),(-.55,3.19,7.33),.144),
            ((-1.24,1.87,4.5),(-1.98,1.45,6.21),(-2.52,1.09,7.61),.116),
            ((1.92,.56,6.2),(2.89,-1.13,7.05),(3.22,-1.83,7.87),.104),
            ((2.34,.18,7.27),(1.91,1.38,8.24),(1.38,1.82,9.36),.093),
            ((.81,.66,5.15),(-.36,-.38,6.74),(-.24,-.71,8.61),.155),
        ]):
            self.fork(base,elbow,tip,radius,1.37,.66+.056*j,7)

    def grow(self):
        if self.willow:
            self.shore() if self.name=='Shore' else self.willow_tree()
        elif self.pine:
            self.pine_tree()
        elif self.name=='Elm':
            self.elm()
        elif self.name=='Hackberry':
            self.hackberry()
        else:
            self.grove()
        if self.lod==0:
            self.age()
        self.shade_buds()


def web_buffers(data,binary,images,path):
    """Keep full XYZ positions for stem contacts and compress bounded attributes."""
    packed={}
    views=data['bufferViews']
    for image_data in images:
        # Preserve the full packed image in Blender. Use a high-quality
        # opaque JPEG on the web, leaving the foliage mask lossless.
        record=next(entry for entry in data['images'] if entry['name']==image_data.name)
        temp=path/(image_data.name+'.jpg')
        image_data.file_format='JPEG'
        image_data.save(filepath=str(temp),quality=94,save_copy=True)
        image_data.file_format='PNG'
        packed[record['bufferView']]=temp.read_bytes()
        assert packed[record['bufferView']].startswith(b'\xff\xd8')
        record['mimeType']='image/jpeg'
    for mesh_id,mesh in enumerate(data['meshes']):
        for primitive in mesh['primitives']:
            for name,i in primitive['attributes'].items():
                a=data['accessors'][i]
                index=a['bufferView']
                if index in packed:
                    continue
                view=views[index]
                offset=view.get('byteOffset',0)
                source=binary[offset:offset+view['byteLength']]
                assert a.get('byteOffset',0)==0 and 'byteStride' not in view
                if name=='POSITION' and mesh['name'].endswith('Leaves'):
                    # Signed short coordinates, one unit = 0.488 mm.
                    # glTF requires each vector to start at a 4-byte
                    # boundary. Preserve full-precision contact geometry.
                    xyz=np.frombuffer(source,'<f4').reshape(-1,3)
                    scale=2048.
                    assert np.abs(xyz).max()*scale<32767.
                    target=np.zeros((len(xyz),4),dtype='<i2')
                    target[:,:3]=np.rint(xyz*scale)
                    packed[index]=target.tobytes()
                    a.update(componentType=5122,min=target[:,:3].min(0).tolist(),
                             max=target[:,:3].max(0).tolist())
                    view['byteStride']=8
                    for node in data['nodes']:
                        if node.get('mesh')!=mesh_id:
                            continue
                        assert 'matrix' not in node and 'scale' not in node
                        node['scale']=[1./scale]*3
                elif name=='NORMAL' and a['componentType']==5126:
                    normals=np.frombuffer(source,'<f4').reshape(-1,3)
                    target=np.zeros((len(normals),4),dtype='i1')
                    target[:,:3]=np.rint(normals*127)
                    packed[index]=target.tobytes()
                    a.update(componentType=5120,normalized=True)
                    view['byteStride']=4
                elif name.startswith('TEXCOORD_') and mesh['name'].endswith('Leaves'):
                    # An unsigned short resolves 25 subtexel steps between
                    # samples, even along the long side of the leaf sheet.
                    uv=np.frombuffer(source,'<f4')
                    assert uv.min()>=0. and uv.max()<=1.
                    packed[index]=np.rint(uv*65535).astype('<u2').tobytes()
                    a.update(componentType=5123,normalized=True)
                elif name=='COLOR_0' and a['componentType']==5123:
                    pigment=np.frombuffer(source,'<u2')
                    packed[index]=np.rint(pigment/257).astype('u1').tobytes()
                    a.update(componentType=5121,normalized=True)
    for field in ('extensionsUsed','extensionsRequired'):
        data.setdefault(field,[]).append('KHR_mesh_quantization')
    out=bytearray()
    for i,view in enumerate(views):
        start=view.get('byteOffset',0)
        part=packed[i] if i in packed else binary[start:start+view['byteLength']]
        view.update(byteOffset=len(out),byteLength=len(part))
        out.extend(part)
        out.extend(b'\0'*(-len(out)%4))
    data['buffers'][0]['byteLength']=len(out)
    return bytes(out)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system='METRIC'
    images=bark_images()
    bark={name:shader(texture.name,texture,False) for name,texture in zip(('Willow','Pine','Grove'),images)}
    bark['Shore']=bark['Willow']
    bark['Elm']=bark['Hackberry']=bark['Grove']
    leaves,slopes=leaves_atlas()
    foliage=shader('Summer foliage',leaves,True,slopes)
    levels=[]
    for lod in range(3):
        group=bpy.data.collections.new(('01 • Botanical study','02 • Courtyard','03 • Distant shore')[lod])
        levels.append(group)
        scene.collection.children.link(group)
        # The forest across the walls is only seen from a distance. The
        # overhanging willow is always close enough to keep its middle LOD.
        line=[('Willow',-21),('Pine',-8),('Grove',5)]
        line.extend([('Elm',18),('Hackberry',32)] if lod==2 else [('Shore',14)])
        for name,x in line:
            tree=Tree(name,lod)
            tree.grow()
            for part,g,m in [('Bark',tree.wood,bark[name]),('Leaves',tree.leaf,foliage)]:
                obj=g.build(group,name+'_'+str(lod)+'_'+part,x,m)
                print(obj.name,len(obj.data.vertices),'vertices',sum(len(face)-2 for face in g.f),'triangles')
    GLB.parent.mkdir(exist_ok=True,parents=True)
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=BLEND.parent) as d:
        path=Path(d)
        export=path/GLB.name
        bpy.ops.export_scene.gltf(filepath=str(export),export_format='GLB',export_yup=True,
                                  export_vertex_color='ACTIVE',export_image_format='AUTO',
                                  export_animations=False,export_cameras=False,export_lights=False)
        payload=export.read_bytes()
        size=struct.unpack_from('<I',payload,12)[0]
        data=json.loads(payload[20:20+size])
        for mat in data['materials']:
            if mat['name']=='Summer foliage':
                mat.update(alphaMode='MASK',alphaCutoff=.29,doubleSided=True)
        assert len(data['images'])==5
        assert any('normalTexture' in m for m in data['materials'] if m['name']=='Summer foliage')
        assert all('TEXCOORD_1' in p['attributes'] for m in data['meshes']
                   if m['name'].endswith('Leaves') for p in m['primitives'])
        assert all('TEXCOORD_2' in p['attributes'] for m in data['meshes']
                   if m['name'].startswith('Willow_') and m['name'].endswith('Leaves')
                   for p in m['primitives'])
        assert all('COLOR_0' in p['attributes'] and 'TEXCOORD_0' in p['attributes']
                   for m in data['meshes'] for p in m['primitives'])
        binary=web_buffers(data,payload[28+size:],images,path)
        out=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode('utf-8')
        out+=b' '*(-len(out)%4)
        export.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(out)+len(binary),
                           len(out),b'JSON')+out+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
        print('Packed',export.stat().st_size,'bytes')
        GLB.write_bytes(export.read_bytes())
        for level in levels[1:]:
            level.hide_viewport=True
            level.hide_render=True
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_distance=43
                area.spaces.active.region_3d.view_location=V((1,0,4.9))
                area.spaces.active.shading.color_type='VERTEX'
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(path/BLEND.name),copy=True,compress=True)
        BLEND.write_bytes((path/BLEND.name).read_bytes())


if __name__=='__main__':
    build()
