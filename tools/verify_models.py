"""Inspect the delivered Blender files without saving or executing embedded scripts."""
from pathlib import Path
import json
import bpy
import numpy as np

root = Path(__file__).resolve().parent.parent
result = {"version": bpy.app.version_string, "models": []}
for path in sorted((root / "models").glob("*.blend")):
    status = bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    if "FINISHED" not in status:
        raise RuntimeError("Could not open " + path.name)
    scene = bpy.context.scene
    objects = [ob for ob in scene.objects if ob.type == "MESH"]
    if not objects:
        raise RuntimeError("Missing mesh in " + path.name)
    raw = {ob.data for ob in objects}
    vertices = 0
    triangles = 0
    for mesh in raw:
        coords = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", coords)
        if not np.isfinite(coords).all():
            raise RuntimeError("Non-finite coordinate " + mesh.name)
        vertices += len(mesh.vertices)
        triangles += sum(len(poly.vertices) - 2 for poly in mesh.polygons)
    missing = []
    for image in bpy.data.images:
        if image.source == 'FILE' and not image.packed_file and image.users and image.filepath:
            if not Path(bpy.path.abspath(image.filepath)).is_file():
                missing.append(image.filepath)
    if not all(np.isfinite(np.asarray(ob.matrix_world)).all() for ob in objects):
        raise RuntimeError("Bad object transform in " + path.name)
    if triangles <= 0 or vertices <= 0:
        raise RuntimeError("Empty mesh in " + path.name)
    result["models"].append({
        "file": path.name, "objects": len(objects), "dataBlocks": len(raw),
        "vertices": vertices, "trianglesBeforeModifiers": triangles,
        "materials": len(bpy.data.materials), "missingImages": missing,
        "metersPerUnit": scene.unit_settings.scale_length,
    })
    print(path.name, len(objects), vertices, triangles, "missing images", len(missing))
report = root / "screens" / "blender-sources.json"
report.parent.mkdir(exist_ok=True)
report.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
expected = {"wuzhu", "beisi", "carp", "columns", "dragonflies", "furnishings", "garden_joinery", "garden_roofs",
            "garden_trees", "hefeng", "hill_pavilions", "limestone", "scholar_rock"}
sources = {Path(m["file"]).stem for m in result["models"]}
exports = {path.stem for path in (root / "public" / "models").glob("*.glb")}
if not expected <= sources or sources != exports or any(m["missingImages"] for m in result["models"]):
    raise RuntimeError("Inspect " + str(report))
print("Verified", len(sources), "Blender sources")
