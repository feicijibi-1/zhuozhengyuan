"""Local-space column families and a Suzhou-style hanging lamp. Blender 5."""
from pathlib import Path
from math import cos, sin, pi
import bpy
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from garden_roofs import Model, v, UP, TIMBER, WOOD, PLASTER, uv, scene, MAT, pack_attributes
scene.name='柱础 · 木作 · 宫灯'
ebony=(.57,.68,.74)
oak=(1.,1.,1.)
carmine=(.422,.038,.016)
grey=(.417,.43,.44)
brass=(.72,.403,.121)
out=ROOT/'public/models/columns.glb'
assembly=[]


class Piece(Model):
    def __init__(self,name):
        super().__init__(name)
        self.tint=oak
        self.colors=[]

    def vertex(self,p,tc):
        self.colors.extend((*self.tint,1.))
        return super().vertex(p,tc)

    def turn(self,profile,material,band,n=20,folds=0,center=v(0,0,0)):
        last=None
        for j,(y,r) in enumerate(profile):
            row=[]
            for k in range(n+1):
                self.tint=material
                angle=2*pi*k/n
                rr=r
                if folds:
                    swell=(.5-.5*cos(folds*angle))*sin(pi*j/(len(profile)-1))
                    rr+=.012*swell
                    self.tint=tuple(c*(.79+.25*swell) for c in material)
                p=center+v(rr*sin(angle),y,rr*cos(angle))
                row.append(self.vertex(p,uv(band,k/n,j/(len(profile)-1))))
            if last:
                self.join(last,row,True)
            else:
                self.face(row[:-1][::-1])
            last=row
        self.face(last[:-1])

    def complete(self,x,y=0):
        self.finish()
        ob=bpy.data.objects[self.name]
        ob.data.name=self.name+' · 木石'
        attr=ob.data.color_attributes.new(name='Tints',type='FLOAT_COLOR',domain='POINT')
        attr.data.foreach_set('color',self.colors)
        ob.data.color_attributes.active_color=attr
        ob.location=(x,0,y)
        assembly.append(ob)


def make_post(name,shade,slot,upper=False,bridge=False):
    post=Piece(name)
    if upper:
        post.section('木柱脚')
        post.turn([(0,.163),(.049,.163),(.068,.149),(.114,.147)],ebony,TIMBER)
    else:
        post.section('鼓镜柱础')
        post.turn([(0,.194),(.022,.196),(.038,.19),(.049,.175)],grey,PLASTER,24)
        if bridge:
            post.turn([(.048,.173),(.09,.176),(.158,.162),(.193,.15)],grey,PLASTER)
        else:
            post.section('覆莲瓣')
            post.turn([(.045,.173),(.061,.18),(.112,.174),(.139,.153),(.15,.151)],
                      grey,PLASTER,36,12)
            post.turn([(.149,.155),(.167,.164),(.186,.164),(.19,.143)],grey,PLASTER)
        post.turn([(.187,.143),(.211,.145),(.228,.139)],ebony,TIMBER)
    post.section('收分圆柱')
    post.turn([(.101 if upper else .225,.136),(.291,.135),(2.44,.13),(3.35,.125)],
              shade,PLASTER if bridge else TIMBER,24)
    post.section('柱头 · 栌斗')
    post.turn([(2.93,.13),(2.977,.147),(3.002,.147),(3.026,.137)],ebony,TIMBER,20)
    for y,d,h,mat in [(3.022,.269,.06,ebony),(3.077,.314,.061,shade),
                       (3.147,.406,.085,ebony),(3.206,.466,.04,shade),
                       (3.28,.525,.124,ebony)]:
        post.tint=mat
        post.beam([v(-d/2,y,0),v(d/2,y,0)],d/2,h/2,PLASTER if mat==carmine else WOOD)
    post.complete(slot)


make_post('Chestnut',oak,-2)
make_post('Rosewood',ebony,-1)
make_post('BridgePost',carmine,0,bridge=True)
make_post('Balcony',(.93,.86,.82),1,upper=True)
lamp=Piece('Pendant')
lamp.section('八角宫灯框')
for sign in [-1,1]:
    profile=sorted([(sign*y,r) for y,r in [(.235,.194),(.26,.196),(.274,.212),
                                            (.289,.212),(.30,.176),(.328,.118),(.36,.045)]])
    lamp.turn(profile,oak,TIMBER,8)
    lamp.turn(sorted([(sign*.261,.198),(sign*.272,.198)]),brass,PLASTER,8)
    for j in range(8):
        a=j*pi/4
        radial=v(sin(a),0,cos(a))
        tangent=v(cos(a),0,-sin(a))
        p=radial*.184
        if sign==1:
            lamp.tint=(.74,.63,.66)
            lamp.beam([p-UP*.25,p+UP*.25],.011,.011,TIMBER,6)
        else:
            lamp.turn([(-.492,.009),(-.428,.007),(-.354,.004),(-.33,.012),(-.286,.004)],
                      carmine,PLASTER,6,center=p)
        for s in [-1,1]:
            side=.924*radial+.383*tangent*s
            lamp.tint=ebony
            lamp.beam([p+UP*sign*.17,side*.17+UP*sign*.232],.006,.006,TIMBER,5)
lamp.turn([(-.508,.017),(-.432,.016),(-.396,.01),(-.375,.032),(-.355,.019)],carmine,PLASTER,8)
lamp.complete(2,2.54)

nodes=MAT.node_tree.nodes
links=MAT.node_tree.links
tex=next(k for k in nodes if k.type=='TEX_IMAGE')
mix=nodes.new('ShaderNodeMixRGB')
mix.blend_type='MULTIPLY'
mix.inputs[0].default_value=1.
mix.location=(-107,300)
paint=nodes.new('ShaderNodeVertexColor')
paint.layer_name='Tints'
paint.location=(-410,-100)
links.new(tex.outputs[0],mix.inputs[1])
links.new(paint.outputs[0],mix.inputs[2])
links.new(mix.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'models/columns.blend'),compress=True)
for ob in assembly:
    ob.location=(0,0,0)
links.new(tex.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
                          export_animations=False,export_vertex_color='ACTIVE',
                          export_image_format='JPEG',export_jpeg_quality=92,
                          export_materials='EXPORT',export_texcoords=True,export_normals=True)
pack_attributes(out)
