"""Render a known garden mesh for a single-image reconstruction test."""
import bpy, math, sys
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[1]
dest=root/'screens'/'splat-rock'
dest.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'public/models/scholar_rock.glb'))
s=bpy.context.scene
verts=[o.matrix_world@Vector(c) for o in s.objects if o.type=='MESH' for c in o.bound_box]
low,high=[Vector([op(p[j] for p in verts) for j in range(3)]) for op in (min,max)]
center=(low+high)*.5
scale=max(high-low)
s.render.engine='CYCLES'
s.cycles.samples=6
s.cycles.use_denoising=True
s.render.film_transparent=True
s.render.resolution_x=s.render.resolution_y=768
s.render.resolution_percentage=100
s.render.image_settings.color_mode='RGBA'
s.world=bpy.data.worlds.new('Haze')
s.world.color=(.51,.55,.61)
bpy.ops.object.light_add(type='SUN',rotation=(.52,-.72,-.11))
bpy.context.object.data.energy=2.35
bpy.context.object.data.angle=.14
bpy.ops.object.camera_add()
cam=bpy.context.object
s.camera=cam
cam.data.type='ORTHO'
cam.data.ortho_scale=scale*1.16
for i in range(4):
    a=math.pi*i/2+.19
    cam.location=center+Vector((math.sin(a),-math.cos(a),.16))*scale*3
    cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    s.render.filepath=str(dest/('view%d.png'%i))
    bpy.ops.render.render(write_still=True)
