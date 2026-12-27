"""Encode the recorded Three.js walkthrough with Blender's sequence editor."""
import bpy
import json
import re
import sys
import wave
from pathlib import Path

root = Path(__file__).resolve().parent.parent
args = sys.argv[sys.argv.index('--') + 1:]
run = args[0]
compact = '--compact' in args
if not re.fullmatch(r'[a-zA-Z0-9_-]+', run):
    raise ValueError(run)
folder = root / 'screens' / run
scene = bpy.context.scene
editor = scene.sequence_editor_create()
strips = editor.strips if hasattr(editor, 'strips') else editor.sequences
render = scene.render
fmt = render.image_settings
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
render.resolution_percentage = 50 if compact else 100
render.use_sequencer = True
if hasattr(fmt, 'media_type'):
    fmt.media_type = 'VIDEO'
fmt.file_format = 'FFMPEG'
settings = render.ffmpeg
settings.format = 'MPEG4'
settings.codec = 'H264'
settings.constant_rate_factor = 'MEDIUM' if compact else 'PERC_LOSSLESS'
settings.ffmpeg_preset = 'GOOD'
settings.audio_codec = 'AAC'
settings.audio_bitrate = 160 if compact else 224
settings.audio_mixrate = 48000
settings.audio_channels = 'STEREO'
settings.gopsize = 30 if compact else 15
render.use_file_extension = True
if '--inspect' in args:
    print('Encoder', bpy.app.version_string, settings.format, settings.codec, settings.audio_codec, fmt.file_format)
else:
    plan = json.loads((folder / 'timeline.json').read_text('utf8'))
    report = json.loads((folder / 'report.json').read_text('utf8'))
    assert plan['render'] and not report['faults']
    render.fps = plan['fps']
    render.fps_base = 1
    render.resolution_x = plan['width']
    render.resolution_y = plan['height']
    total = plan['frames']
    files = [folder / 'frames' / f'{i:05d}.jpg' for i in range(1, total + 1)]
    assert all(p.is_file() and p.stat().st_size > 5000 for p in files)
    scene.frame_start, scene.frame_end = 1, total
    for item in plan['items']:
        index, count = item['offset'], item['count']
        title = item['shot'][1]
        strip = strips.new_image(name=title, filepath=str(files[index]), channel=2, frame_start=1+index)
        for f in files[index+1:index+count]:
            strip.elements.append(f.name)
        strip.frame_final_duration = count
    sound = folder / 'garden.wav'
    with wave.open(str(sound)) as audio:
        assert audio.getnchannels() == 2
        assert audio.getnframes() * render.fps == total * audio.getframerate()
    strips.new_sound(name='庭前风雨与足音', filepath=str(sound), channel=1, frame_start=1)
    render.filepath = str(folder / ('garden-compact.mp4' if compact else 'garden.mp4'))
    print('Garden capture', render.resolution_x, render.resolution_y, total, flush=True)
    if '--compose-only' not in args:
        bpy.ops.render.render(animation=True)
        file = Path(render.filepath)
        assert file.exists() and file.stat().st_size > 32000
        print('Completed', file.stat().st_size)
