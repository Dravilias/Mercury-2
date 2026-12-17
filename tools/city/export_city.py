# Exports the city vehicles from civkit.py as game models: game/assets/civ_<name>.glb (+X forward, ground at 0).
# Run: blender -b --factory-startup -P tools/city/export_city.py -- <project_dir>
import bpy, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(os.path.dirname(HERE), "aliens"))
import kit2, civkit
ROOT = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
OUT = os.path.join(ROOT, "game", "assets")
UNITS = [("sedan", civkit.sedan, {}), ("taxi", civkit.sedan, {"taxi": True}), ("suv", civkit.suv, {}),
         ("pickup", civkit.pickup, {}), ("police", civkit.police, {}), ("police_la", civkit.police, {"livery": "la"}),
         ("box_truck", civkit.box_truck, {}), ("semi", civkit.semi, {}), ("ambulance", civkit.ambulance, {}),
         ("fire_engine", civkit.fire_engine, {}), ("ladder_truck", civkit.fire_engine, {"ladder": True}),
         ("city_bus", civkit.city_bus, {}), ("school_bus", civkit.school_bus, {}), ("ferry", civkit.ferry, {})]
for name, fn, kw in UNITS:
    bpy.ops.wm.read_factory_settings(use_empty=True); kit2.init(bpy.context.scene)
    fn(**kw)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"civ_{name}.glb"), export_format="GLB", use_selection=True, export_apply=True)
    print("EXPORTED", name)
