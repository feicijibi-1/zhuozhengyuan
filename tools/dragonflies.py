"""Build the scarlet skimmers at the bridge, at their actual size.

blender -b --factory-startup --python-exit-code 1 --python tools/dragonflies.py

Design coordinates below are millimetres, with the head towards +Y and Z up.
The four articulated wing origins are their hinge points in the thorax.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from math import sin, cos, tau, pi, sqrt, exp, floor
from mathutils import Vector
from random import Random
import json
import struct
import sys
import zlib

import bpy
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
BLEND = ROOT / 'models' / 'dragonflies.blend'
GLB = ROOT / 'public' / 'models' / 'dragonflies.glb'
if '--out' in sys.argv:
    target = Path(sys.argv[sys.argv.index('--out')+1]).resolve()
    BLEND, GLB = target / BLEND.name, target / GLB.name


def curve(keys, x):
    """Cubic through irregularly spaced control stations."""
    if x <= keys[0][0]:
        return keys[0][1]
    if x >= keys[-1][0]:
        return keys[-1][1]
    i = next(k for k in range(len(keys)-1) if keys[k][0] <= x <= keys[k+1][0])
    a,b,c,d = keys[max(0,i-1)],keys[i],keys[i+1],keys[min(i+2,len(keys)-1)]
    span = c[0]-b[0]
    t = (x-b[0])/span
    m = (c[1]-a[1])/(c[0]-a[0])*span
    n = (d[1]-b[1])/(d[0]-b[0])*span
    return b[1]+m*t+(3*(c[1]-b[1])-2*m-n)*t*t+(2*(b[1]-c[1])+m+n)*t*t*t


def wing_paint(hind):
    """Costal and radial veins, the discal triangle and irregular cross cells.
    Work in unwrapped coordinates so pigment and veins follow the wing folds.
    """
    w,h = 1024,256
    rand = Random(1981+hind)
    v,u = (np.mgrid[0:h,0:w]+.5)/np.array([h,w])[:,None,None]
    amber = np.clip((.22 if hind else .132) + .045*np.sin(v*10) - u,0.,1.)
    amber = np.clip(amber*14.,0.,1.) * np.clip(2.-1.48*v,0.,1.)
    grain = np.random.default_rng(180+hind).uniform(0.,.018,(h,w))
    base = np.zeros((h,w,4),dtype='f')
    base[:,:,:3] = [.744,.832,.862] + amber[:,:,None]*[.162,-.233,-.661]
    base[:,:,3] = .043 + grain*.26 + .415*amber + .019*np.cos(37*v+3*u)**4

    def stroke(p,q,r,colour=(.22,.16,.09),opacity=.78):
        r*=1.68
        opacity=min(1.,opacity*1.21)
        x,y = p[0]*w,p[1]*h
        a,b = q[0]*w,q[1]*h
        dx,dy = a-x,b-y
        x0,x1 = max(0,int(min(x,a)-r-1)),min(w,int(max(x,a)+r+2))
        y0,y1 = max(0,int(min(y,b)-r-1)),min(h,int(max(y,b)+r+2))
        if x1<=x0 or y1<=y0:
            return
        row,col = np.ogrid[y0:y1,x0:x1]
        s,t = col+.5-x,row+.5-y
        d = np.clip((s*dx+t*dy)/(dx*dx+dy*dy+1.e-12),0.,1.)
        dist = np.sqrt((s-d*dx)**2+(t-d*dy)**2)
        alpha = opacity*np.clip(.53+r-dist,0.,1.)
        region = base[y0:y1,x0:x1]
        region[:,:,:3] += (np.asarray(colour)-region[:,:,:3])*np.minimum(1,alpha*1.74)[:,:,None]
        region[:,:,3] = np.maximum(region[:,:,3],alpha)

    def vein(keys,r=.84,colour=(.22,.15,.06),density=.86):
        prev = keys[0]
        for x in np.linspace(keys[0][0],keys[-1][0],65)[1:]:
            point = (x,curve(keys,x))
            stroke(prev,point,r*(1-.31*x),colour,density)
            prev = point
        return keys

    top = vein([(0,0),(1,0)],2.45,(.34,.205,.077),.97)
    base_arc = vein([(0,.23),(.14,.09),(.42,.068),(.55,.008)])
    radius = vein([(0,.34),(.16,.172),(.5,.103),(.8,.123),(1,.18)],1.09)
    fork = vein([(.19,.168),(.43,.219),(.59,.243),(.86,.296),(1,.59)])
    medial = vein([(0,.52),(.19,.297),(.39,.342),(.69,.471),(.91,.842),(.94,1)])
    lower = vein([(0,.61),(.19,.455),(.4,.523),(.63,.765),(.705,1)])
    cubital = vein([(0,.72),(.17,.62),(.28,.746),(.409,1)])
    heel = vein([(0,1),(1,1)],1.83,(.18,.155,.114))
    vein([(.092,.168),(.138,.323),(.146,.406),(.160,.612),(.164,.895)])
    vein([(.147,.62),(.216,.452),(.238,.667),(.25,.735)])
    vein([(.331,.312),(.406,.264),(.59,.355),(.791,.465),(.98,.97)],.69)
    vein([(.225,.334),(.413,.441),(.661,.588),(.852,.972)],.65)
    if hind:
        vein([(.07,.69),(.123,.803),(.17,1.)],.97)
    # Each row is staggered. Neighbouring cells meet at three-way junctions.
    def field(lo,hi,start,end,rows,width):
        count = max(3,int((end-start)/width))
        last = []
        for j in range(rows+1):
            points = []
            for k in range(count+1):
                x = (k+(j%2)*.42+rand.uniform(-.122,.122))/count
                x = start+(end-start)*min(1.,max(0.,x))
                p,q = curve(lo,x),curve(hi,x)
                f = (j+(rand.uniform(-.14,.14) if 0<j<rows else 0))/rows
                points.append((x,p+(q-p)*f))
            if last:
                for k in range(count):
                    stroke(last[k],points[k],rand.uniform(.32,.56),(.20,.147,.105),.73)
                    if j<rows:
                        m = points[k]
                        n = points[k+1]
                        joint = (.5*(m[0]+n[0]),.5*(m[1]+n[1])+(q-p)*.097/rows)
                        stroke(m,joint,.385)
                        stroke(joint,n,.385)
            last = points
    field(top,base_arc,.055,.541,1,.034)
    field(base_arc,radius,.05,.544,1,.031)
    field(top,radius,.55,.99,1,.027)
    field(radius,fork,.189,.963,1,.026)
    field(fork,medial,.285,.933,3,.028)
    field(medial,lower,.16,.701,2,.029)
    field(lower,cubital,.05,.395,2,.028)
    field(cubital,heel,.016,.395,3,.027)
    field(lower,heel,.405,.695,3,.03)
    field(medial,heel,.705,.933,3,.025)
    # Opaque pterostigma braced against the leading edge.
    mask = (u>.803+.14*v)&(u<.902+.12*v)&(v<.117)&(v>.005)
    base[mask]=(.573,.265,.055,.985)
    for a,b in [((.803,.003),(.82,.117)),((.902,.003),(.916,.117)),((.82,.116),(.916,.116))]:
        stroke(a,b,1.25,opacity=.96)
    return np.clip(base,0.,1.)


def shader(name,texture=None):
    mat=bpy.data.materials.new(name)
    if bpy.app.version < (5,0,0):
        mat.use_nodes=True
    mat.use_backface_culling=texture is None
    tree=mat.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.29 if texture else .49
    if texture:
        source=tree.nodes.new('ShaderNodeTexImage')
        source.image=texture
        tree.links.new(source.outputs['Alpha'],bsdf.inputs['Alpha'])
    else:
        source=tree.nodes.new('ShaderNodeVertexColor')
        source.layer_name='Pigment'
    source.location=(-420,180)
    tree.links.new(source.outputs[0],bsdf.inputs['Base Color'])
    return mat


def tint(hexcode,gain=1.):
    return [min(1.,gain*(((hexcode>>k)&255)/255.)**2.2) for k in (16,8,0)]


class Surface:
    def __init__(self):
        self.points=[]
        self.colours=[]
        self.uv=[]
        self.faces=[]

    def vert(self,p,colour=None,uv=None):
        self.points.append(tuple(.001*value for value in p))
        if colour is not None:
            self.colours.append((*colour,1.))
        if uv is not None:
            self.uv.append(uv)
        return len(self.points)-1

    def strip(self,a,b):
        for i in range(len(a)):
            k=(i+1)%len(a)
            self.faces.append((a[i],a[k],b[k],b[i]))

    def cap(self,ring,point,colour,reverse=False):
        k=self.vert(point,colour)
        if reverse:
            ring=list(reversed(ring))
        for i,j in enumerate(ring):
            self.faces.append((j,ring[(i+1)%len(ring)],k))

    def ellipsoid(self,p,r,paint,n=12,m=7):
        x,y,z=p
        rx,ry,rz=r
        if not callable(paint):
            value=tint(paint)
            paint=lambda a,t:value
        prev=None
        for j in range(1,m):
            t=-pi/2+pi*j/m
            row=[]
            for i in range(n):
                a=tau*i/n
                v=(x+rx*cos(a)*cos(t),y+ry*sin(a)*cos(t),z+rz*sin(t))
                row.append(self.vert(v,paint(a,t)))
            if prev:
                self.strip(prev,row)
            else:
                self.cap(row,(x,y,z-rz),paint(0,-pi/2),True)
            prev=row
        self.cap(prev,(x,y,z+rz),paint(0,pi/2))

    def tube(self,knots,pigment,n=6):
        nodes=[Vector(k[:3]) for k in knots]
        u=None
        prev=None
        for j,(knot,p) in enumerate(zip(knots,nodes)):
            axis=(nodes[min(len(knots)-1,j+1)]-nodes[max(0,j-1)]).normalized()
            if u is None:
                u=axis.orthogonal().normalized()
            v=axis.cross(u).normalized()
            u=v.cross(axis).normalized()
            shade=tint(pigment[j] if isinstance(pigment,(list,tuple)) else pigment)
            row=[self.vert(p+knot[3]*(u*cos(tau*i/n)+v*sin(tau*i/n)),shade) for i in range(n)]
            if prev:
                self.strip(prev,row)
            else:
                self.cap(row,p,shade,True)
            prev=row
        self.cap(prev,nodes[-1],shade)

    def build(self,parent,name,material,offset=(0,0,0)):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.points,[],self.faces,shade_flat=False)
        mesh.update()
        if self.uv:
            layer=mesh.uv_layers.new(name='Venation')
            corners=np.empty(len(mesh.loops),dtype='i')
            mesh.loops.foreach_get('vertex_index',corners)
            layer.data.foreach_set('uv',np.asarray(self.uv,dtype='f')[corners].ravel())
        if self.colours:
            colours=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
            colours.data.foreach_set('color',np.asarray(self.colours,dtype='f').ravel())
            mesh.color_attributes.active_color=colours
        mesh.materials.append(material)
        obj=bpy.data.objects.new(name,mesh)
        obj.parent=parent
        obj.location=tuple(.001*value for value in offset)
        bpy.context.collection.objects.link(obj)
        print(name,len(self.points),'vertices',sum(len(f)-2 for f in self.faces),'triangles')
        return obj


def specimen(male):
    shell=Surface()
    ruby,shade,glow=(0xc92419,0x79231c,0xff5330) if male else (0xc28a2d,0x6a431e,0xffdf79)
    dark=0x351a14 if male else 0x392418
    # Ten flattened abdominal plates. The thin dorsal line continues
    # through the transverse seams, widening at each segment's posterior.
    stations=[(1.9,1.31),(4.1,1.89),(8.,2.18),(12.,2.03),(17.,1.69),
              (23.,1.32),(27.,1.08),(29.5,1.22),(32.1,.88),(33.15,.51)]
    ends=[1.92,3.64,6.94,10.36,14.26,18.12,22.07,26.07,29.28,31.59,33.11]
    def center(d):
        return 4.38+.29*sin(.174*d)+.034*d
    prev=None
    # Closely-spaced longitudinal stations preserve the narrow black line.
    angles=[0,.31,.62,.98,1.21,1.40,1.485,1.57,1.655,1.74,1.92,2.16,
            2.52,2.83,pi,3.62,4.,4.42,4.72,5.,5.42,5.86]
    for k,(start,end) in enumerate(zip(ends,ends[1:])):
        for f,scale in [(0.,.92),(.087,1.),(.52,1.03),(.934,.99),(.988,.938)]:
            d=start+f*(end-start)
            width=curve(stations,d)*scale*(1.0 if male else 1.051)
            height=width*(.57+.306*exp(-((d-3.)/4.)**2))
            row=[]
            for a in angles:
                stripe=abs(a-1.57)<(.105 if f<.89 else .19)
                side=sin(a)<-.165
                paint=shade if side else ruby
                if cos(2*a)<-.32 and not side:
                    paint=glow if f>.085 else ruby
                if not male and abs(sin(a))<.12:
                    paint=dark
                if stripe or f>.98:
                    paint=dark
                v=(width*cos(a),-d,center(d)+height*sin(a))
                row.append(shell.vert(v,tint(paint,.94-.16*abs(cos(a)))))
            if prev:
                shell.strip(prev,row)
            prev=row
    shell.cap(prev,(0,-33.18,center(33.18)),tint(shade))
    for side in [-1.,1.]:
        shell.tube([(.32*side,-32.5,5.42,.32),(.4*side,-33.41,5.46,.19),
                    (.153*side,-34.32,5.29,.045)],[shade,ruby,dark])
    shell.tube([(0,-32.7,5.13,.43),(0,-33.55,4.99,.275),
                (0,-34.54,5.05,.079)],[shade,ruby,dark],8)
    # Convex thoracic plates and the folded collar behind the head.
    def thorax(a,t):
        line=cos(a*5+2.54*t)
        value=glow if line>.55 else shade if line<-.66 else ruby
        if t<-.43:
            value=shade
        return tint(value,1.+.123*sin(13*a+3.*t))
    shell.ellipsoid((0,.12,4.68),(2.46,3.94,2.53),thorax,24,13)
    shell.ellipsoid((0,3.05,4.95),(1.88,1.32,1.91),shade,15,9)
    shell.ellipsoid((0,5.21,5.33),(2.64,1.72,1.87),shade,17,8)
    shell.ellipsoid((0,6.45,4.92),(1.81,1.07,1.15),glow,13,8)
    shell.ellipsoid((0,6.98,4.42),(1.18,.84,.51),shade)
    shell.ellipsoid((0,7.12,5.1),(1.16,.74,.54),ruby)
    for side in [-1.,1.]:
        # Both eyes touch on the crown. The ventral margin is a lighter
        # colour, the dark dorsal facets form a large false pupil.
        def eye(a,t):
            top=.86*sin(t)+.58*cos(t)*sin(a)
            spot=exp(-11*((cos(t)*cos(a)*side-.45)**2+(top-.78)**2))
            colour=(0x902321 if male else 0x75502e) if top>.08 else (
                0xbd4e28 if male else 0xa7a15f)
            grain=.935+.089*cos(39*a+23*t)*sin(34*t-5*a)
            return tint(colour,grain*(1-.84*spot))
        shell.ellipsoid((1.76*side,5.47,5.96),(1.861,2.03,2.08),eye,27,16)
        shell.tube([(.55*side,6.96,6.23,.134),(.75*side,7.5,6.74,.085),
                    (.84*side,7.61,7.53,.021)],dark,5)
        shell.ellipsoid((.37*side,6.52,7.07),(.165,.18,.157),0x2e1611,8,5)
        for y in (1.61,-.88):
            shell.ellipsoid((1.413*side,y,6.49),(.76,.72,.594),shade,10,6)
            shell.ellipsoid((1.492*side,y+.147,6.78),(.58,.637,.325),glow,10,6)
        for j in range(3):
            start=2.29-j*1.67
            edge=(3.5+.48*j)*side
            outer=2.47-j*2.16
            ankle=.94-j*1.08
            # Folded femur, tibia and tarsus. The terminal claws curve in
            # around the bud. The two sexes alight on differently shaped seats.
            a=(1.13*side,start,3.66,.304)
            b=(edge,outer,2.41+.36*j,.219)
            c=(1.77*side,ankle,.793,.126)
            pin=.74 if male else 1.31
            # The two contacts are the sloping last whorl of the bud and
            # the lip of the receptacle. Fit each claw separately in mm.
            grip=((-0.89, -.63, -.85),(-1.18, -.69, -1.14)) if male else (
                (-.38,-.46,-1.08),(-1.10,-.94,-.79))
            z=grip[int(side>0)][j]
            shell.tube([a,b,c,(pin*side,ankle,.157,.083),
                        ((.34 if male else .956)*side,ankle*(.46 if male else .89),z,.042)],
                       [ruby,shade,dark,dark,dark],7)
            shell.ellipsoid(b[:3],(.248,.257,.242),dark,7,5)
            for n in range(3):
                f=.21+n*.23
                pos=tuple(b[k]*(1.-f)+c[k]*f for k in range(3))
                tip=(pos[0]-.22*side,pos[1]+.438,pos[2]-.118)
                shell.tube([(*pos,.094),(*tip,.016)],dark,4)
            y=2-j*1.36
            shell.tube([(2.04*side,y,3.86,.219),(2.43*side,y-.46,4.69,.185),
                        (2.07*side,y-1.14,5.69,.091)],glow)
    return shell


def wing(hind,side):
    membrane=Surface()
    if hind:
        front=[(0,.12),(.17,-.885),(.44,-1.234),(.71,-1.36),(.89,-1.92),(.973,-2.78),(1.,-4.04)]
        rear=[(0,-.442),(.07,-3.8),(.21,-7.94),(.42,-9.362),(.69,-9.24),(.88,-8.02),(.98,-5.71),(1.,-4.15)]
    else:
        front=[(0,.381),(.15,2.079),(.39,3.371),(.72,4.209),(.929,3.632),(.983,2.51),(1.,1.25)]
        rear=[(0,-.493),(.19,-1.86),(.37,-2.793),(.66,-3.07),(.887,-2.342),(.982,-.356),(1.,1.144)]
    rows=15
    spans=[.5-.5*cos(i*pi/36.) for i in range(37)]
    for i,t in enumerate(spans):
        lead=curve(front,t)
        trail=curve(rear,t)
        span=(31.62 if hind else 32.74)*t
        for j in range(rows+1):
            v=j/rows
            y=lead*(1.-v)+trail*v
            # A slight chordwise camber and pleats along the major veins.
            z=(.62*sin(pi*v)-.17*v+.098*sin(10*pi*v+.83*t))*sin(pi*t)**.52
            z+=.51*t*t+.127*sin(pi*t*2)
            uv=(.001+.998*t,(.003+.994*v+(1 if hind else 0))*.5)
            k=membrane.vert((span*side,y,z),uv=uv)
            if i and j:
                face=(k-rows-2,k-rows-1,k,k-1)
                membrane.faces.append(face if side>0 else tuple(reversed(face)))
    return membrane


def compact_image(rgba):
    """Palette-index the amber film, preserving opacity in the tiny cells."""
    pix=np.flipud(rgba).copy()
    height,width=pix.shape[:2]
    r,g,b,a=np.moveaxis(pix,-1,0)
    tone=np.clip(np.floor((r-b+.14)*4.6),0,3)
    value=np.clip(np.floor((r+2*g+b)*1.18),0,3)
    level=np.rint(a*15)
    index=(16*level+4*tone+value).astype('u1')
    weights=np.maximum(1,np.bincount(index.ravel(),minlength=256))
    palette=np.zeros((256,4),dtype='u1')
    for c in range(4):
        mass=np.bincount(index.ravel(),weights=pix[:,:,c].ravel(),minlength=256)
        palette[:,c]=np.rint(255*mass/weights)
    def chunk(label,data):
        return (struct.pack('>I',len(data))+label+data+
                struct.pack('>I',zlib.crc32(label+data)))
    rows=b''.join(bytes([0])+row.tobytes() for row in index)
    return (bytes.fromhex('89504e470d0a1a0a')+
            chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,3,0,0,0))+
            chunk(b'PLTE',palette[:,:3].tobytes())+
            chunk(b'tRNS',palette[:,3].tobytes())+
            chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b''))


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.scene.unit_settings.length_unit='MILLIMETERS'
    pigment=shader('Rolled chitin')
    rgba=np.vstack([wing_paint(0),wing_paint(1)])
    image=bpy.data.images.new('Crocothemis wing tracery',width=rgba.shape[1],height=rgba.shape[0],alpha=True)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    film=shader('Veined amber',image)
    wing_data={}
    for male,name in [(True,'Scarlet'),(False,'Amber')]:
        root=bpy.data.objects.new(name,None)
        root.empty_display_size=.004
        root.location.x=-.042 if male else .042
        bpy.context.collection.objects.link(root)
        specimen(male).build(root,name+'Body',pigment)
        for hind in (False,True):
            for side in (-1,1):
                tag=('Hind' if hind else 'Fore')+('R' if side>0 else 'L')
                hinge=(1.742*side,-1.02 if hind else 1.576,6.72 if hind else 6.88)
                if tag in wing_data:
                    obj=bpy.data.objects.new(name+tag,wing_data[tag])
                    obj.parent=root
                    obj.location=tuple(.001*v for v in hinge)
                    bpy.context.collection.objects.link(obj)
                else:
                    wing_data[tag]=wing(hind,side).build(root,name+tag,film,hinge).data
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.clip_start=.00004
            view.clip_end=5.
            view.region_3d.view_distance=.142
            view.region_3d.view_location=Vector((0,-.012,.003))
            view.shading.color_type='VERTEX'
    GLB.parent.mkdir(exist_ok=True,parents=True)
    BLEND.parent.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=BLEND.parent) as d:
        path=Path(d)/GLB.name
        # Pack the indexed colour and opacity together below. During export
        # the sampler is assigned only once, via the colour connection.
        links=film.node_tree.links
        alpha=next(link for link in links if link.to_socket.name=='Alpha')
        source,target=alpha.from_socket,alpha.to_socket
        links.remove(alpha)
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,
            export_vertex_color='ACTIVE',export_image_format='AUTO',
            export_animations=False,export_cameras=False,export_lights=False)
        links.new(source,target)
        buf=path.read_bytes()
        size=struct.unpack_from('<I',buf,12)[0]
        gltf=json.loads(buf[20:20+size])
        assert len(gltf['meshes'])==6 and len(gltf['images'])==1
        for mesh in gltf['meshes']:
            attrs=mesh['primitives'][0]['attributes']
            assert ('COLOR_0' if mesh['name'].endswith('Body') else 'TEXCOORD_0') in attrs
        for mat in gltf['materials']:
            if mat['name']=='Veined amber':
                mat.update(doubleSided=True,alphaMode='BLEND')
        binary=buf[28+size:]
        packed=bytearray()
        for i,v in enumerate(gltf['bufferViews']):
            begin=v.get('byteOffset',0)
            sample=binary[begin:begin+v['byteLength']]
            if i==gltf['images'][0]['bufferView']:
                sample=compact_image(rgba)
            v.update(byteOffset=len(packed),byteLength=len(sample))
            packed.extend(sample)
            packed.extend(bytes(-len(packed)%4))
        gltf['buffers'][0]['byteLength']=len(packed)
        content=json.dumps(gltf,ensure_ascii=False,separators=(',',':')).encode('utf8')
        content+=b' '*(-len(content)%4)
        tail=struct.pack('<I4s',len(packed),bytes([66,73,78,0]))+packed
        result=struct.pack('<4sIII4s',b'glTF',2,20+len(content)+len(tail),len(content),b'JSON')
        GLB.write_bytes(result+content+tail)
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(path.with_suffix('.blend')),copy=True,compress=True)
        BLEND.write_bytes(path.with_suffix('.blend').read_bytes())
        print('Wrote',GLB.stat().st_size,'bytes for the browser and',BLEND.stat().st_size,'for Blender')


if __name__=='__main__':
    build()
