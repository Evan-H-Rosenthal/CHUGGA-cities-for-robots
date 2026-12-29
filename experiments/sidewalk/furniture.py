"""Independent sidewalk trial. Run through Blender with -- RUN_FOLDER operation [name]."""
import json
import sys
from pathlib import Path
from math import radians

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as original


def bin_model():
    m = original.Model("TrashCan", (0, 0, 0))
    # Sweep back down inside the rim to form the dark, recessed disposal well.
    m.turn([
        (0,.219,"iron"), (.019,.235,"rim"), (.072,.235,"iron"),
        (.087,.221,"rim"), (.115,.221,"enamel"), (.133,.247,"rim"),
        (.723,.247,"enamel"), (.735,.253,"rim"), (.752,.253,"brass"),
        (.769,.262,"enamel"), (.796,.262,"iron"), (.821,.24,"rim"),
        (.859,.181,"enamel"), (.859,.159,"brass"), (.839,.15,"iron"),
        (.594,.15,"black"),
    ])
    for k in range(16):
        # Chamfered battens are tangent to a facet of the metal barrel.
        a = (k + .5)*original.pi/8
        c, s = original.cos(a), original.sin(a)
        start = len(m.vertices)
        radius = .247*original.cos(original.pi/16)
        m.box(("cedar","oak","honey","oak")[k%4],radius,radius+.017,-.04,.04,.165,.69,.004)
        for i in range(start,len(m.vertices)):
            x,y,z = m.vertices[i]
            m.vertices[i] = (x*c-y*s,x*s+y*c,z)
    return m


def table():
    m = original.Model("Table", (0, 0, 0))
    # A central pedestal keeps the ends clear for knees.
    m.turn([(0,.285,"iron"),(.018,.30,"rim"),(.035,.30,"enamel"),
            (.053,.25,"enamel"),(.075,.105,"enamel"),(.099,.079,"rim"),
            (.124,.079,"brass"),(.136,.068,"enamel"),(.615,.068,"enamel"),
            (.631,.082,"brass"),(.663,.082,"enamel"),(.678,.146,"rim")])
    m.box("iron",-.515,.515,-.35,.35,.678,.715,.006)
    for i,paint in enumerate(("cedar","oak","honey","oak","honey","oak","cedar")):
        y = -.41 + .119*i
        m.box(paint,-.66,.66,y,y+.106,.715,.76,.006)
    return m


def chair():
    m = original.Model("Chair", (0, 0, 0))
    # Uprights bear directly on the rear legs. The lower rail ties the sides together.
    for x in (-.206,.206):
        for y in (-.204,.176):
            m.box("iron",x-.032,x+.032,y-.032,y+.032,0,.018,.003)
            m.box("enamel",x-.024,x+.024,y-.024,y+.024,.018,.367,.004)
        m.box("enamel",x-.028,x+.028,-.235,.221,.367,.418,.005)
        m.box("enamel",x-.024,x+.024,-.228,-.18,.418,.885,.004)
    for y in (-.204,.176):
        m.box("iron",-.178,.178,y-.018,y+.018,.369,.411,.004)
    for i,paint in enumerate(("cedar","oak","honey","oak","cedar")):
        y = -.155+i*.086
        m.box(paint,-.255,.255,y,y+.076,.418,.456,.005)
    for i,paint in enumerate(("cedar","oak","honey")):
        z = .531+i*.119
        m.box(paint,-.255,.255,-.18,-.144,z,z+.107,.006)
        for x in (-.206,.206):
            m.box("brass",x-.008,x+.008,-.144,-.141,z+.045,z+.061)
    return m


ASSETS = {"Bench": original.bench, "Streetlamp": original.light,
          "TrashCan": bin_model, "Table": table, "Chair": chair}


def build(name, destination):
    m = ASSETS[name]()
    m.name = name
    m.location = (0,0,0)
    m.check()
    # Reuse the trial's file writer in a private staging directory.
    import tempfile
    with tempfile.TemporaryDirectory(dir=destination.parent) as scratch:
        stage = Path(scratch)/"asset"
        original.write_glb(stage,[m])
        next(stage.glob("*.glb")).replace(destination)


def inspect_mesh(obj):
    import bmesh
    mesh = obj.data
    assert not mesh.validate() and len(mesh.materials)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
    assert all(f.calc_area()>1e-10 for f in bm.faces)
    assert bm.calc_volume(signed=True)>0
    bm.free()
    assert abs(min(v.co.z for v in mesh.vertices))<1e-6
    assert abs(obj.location.z)<1e-6
    print("CHECK",obj.name,tuple(round(x,4) for x in obj.dimensions),
          len(mesh.polygons),len(mesh.materials))


def read_asset(name):
    # Preserve the authored indices across material seams. Global positional
    # welding merges the two matching end rings at the pole/arm contact.
    import struct
    file = delivery/(name+".glb")
    bpy.ops.import_scene.gltf(filepath=str(file))
    obj, = bpy.context.selected_objects
    assert obj.type=="MESH" and obj.name==name
    if action == "check":
        assert len(bpy.data.objects)==1
    data = file.read_bytes()
    size = struct.unpack_from("<I",data,12)[0]
    gltf = json.loads(data[20:20+size])
    def values(index, fmt):
        spec = gltf["accessors"][index]
        view = gltf["bufferViews"][spec["bufferView"]]
        start = 28 + size + view["byteOffset"]
        return list(struct.iter_unpack(fmt,data[start:start+view["byteLength"]]))
    primitives = gltf["meshes"][0]["primitives"]
    vertices = [(x,-y,z) for x,z,y in values(primitives[0]["attributes"]["POSITION"],"<3f")]
    faces, slots = [], []
    for slot,prim in enumerate(primitives):
        batch = values(prim["indices"],"<3I")
        faces.extend(batch)
        slots.extend([slot]*len(batch))
    mesh = obj.data
    assert len(mesh.polygons)==len(faces) and len(mesh.materials)==len(primitives)
    assert [p.material_index for p in mesh.polygons]==slots
    mesh.clear_geometry()
    mesh.from_pydata(vertices,[],faces)
    mesh.polygons.foreach_set("material_index",slots)
    mesh.update()
    inspect_mesh(obj)
    return obj


def collection(name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def assemble():
    furniture = collection("Furniture")
    review = collection("Review")
    layout = {"Bench":(-1.68,-.86,0), "Streetlamp":(-3.05,-.85,0),
              "TrashCan":(-.26,-.86,0), "Table":(1.45,-.66,0), "Chair":(1.45,.035,180)}
    for name,(x,y,angle) in layout.items():
        obj = read_asset(name)
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        furniture.objects.link(obj)
        obj.location = (x,y,0)
        obj.rotation_euler.z = radians(angle)

    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,0))
    floor = bpy.context.object
    floor.name = "Review floor"
    for group in list(floor.users_collection):
        group.objects.unlink(floor)
    review.objects.link(floor)
    mat = bpy.data.materials.new("Limestone")
    mat.diffuse_color = (*original.linear("d8d3c8"),1)
    floor.data.materials.append(mat)
    scene.world = bpy.data.worlds.new("Sky")
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (.74,.78,.82,1)
    sun = bpy.data.lights.new("Daylight","SUN")
    sun.energy = 2.4
    sun.angle = .24
    def place(data,eye,aim):
        obj = bpy.data.objects.new(data.name,data)
        review.objects.link(obj)
        obj.location = eye
        obj.rotation_euler = (Vector(aim)-Vector(eye)).to_track_quat("-Z","Y").to_euler()
        return obj
    place(sun,(-5,4,8),(0,0,0))
    views = [
        ("Elevated",(4,10,6),(-.56,-.84,1.91),42),
        ("Rear",(-5.6,-11.5,4.4),(-.54,-.68,1.97),40),
        ("Robot",(-4.45,8.95,.64),(-.60,-.67,2.35),46)]
    for i,(name,eye,aim,fov) in enumerate(views,1):
        camera = bpy.data.cameras.new(name)
        camera.angle = radians(fov)
        obj = place(camera,eye,aim)
        scene.timeline_markers.new(name,frame=i).camera = obj
        if i==1:
            scene.camera = obj
    scene.frame_end = 3
    scene.unit_settings.system = "METRIC"
    scene.view_settings.exposure = -1.1
    scene.render.resolution_x = 960
    scene.render.resolution_y = 560
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    bpy.ops.object.select_all(action="DESELECT")
    for area in bpy.context.screen.areas:
        if area.type == "OUTLINER":
            with bpy.context.temp_override(area=area, region=next(r for r in area.regions if r.type=="WINDOW")):
                bpy.ops.outliner.show_hierarchy()
                bpy.ops.outliner.show_one_level(open=True)

        if area.type == "VIEW_3D":
            area.spaces.active.shading.color_type = "MATERIAL"
            area.spaces.active.overlay.show_extras = False
            area.spaces.active.region_3d.view_perspective = "CAMERA"
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    bpy.ops.wm.save_as_mainfile(filepath=str(delivery/"Furniture.blend"))


def review(render):
    global scene
    bpy.ops.wm.open_mainfile(filepath=str(delivery/"Furniture.blend"))
    scene = bpy.context.scene
    group = scene.collection.children["Furniture"]
    assert sorted(group.objects.keys())==sorted(ASSETS)
    assert len(set(o.data for o in group.objects))==5
    assert all(not o.library and not o.data.library for o in group.objects)
    assert len(scene.objects)==10
    assert set(scene.collection.children.keys())=={"Furniture","Review"}
    assert all(o.type=="MESH" and o.parent is None for o in group.objects)
    for obj in group.objects:
        inspect_mesh(obj)
        others = {o:o.matrix_world.copy() for o in group.objects if o!=obj}
        x = obj.location.x
        obj.location.x += 1
        obj.hide_set(True)
        bpy.context.view_layer.update()
        assert all(o.matrix_world==mat and not o.hide_get() for o,mat in others.items())
        obj.location.x = x
        obj.hide_set(False)
        bpy.context.view_layer.update()
    for group in scene.collection.children:
        print("TREE",group.name,sorted(group.objects.keys()))
    if render:
        scene.render.engine="CYCLES"
        scene.cycles.samples=12
        prefs=bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type="OPTIX"
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = dev.type=="OPTIX"
            if dev.use:
                print("DEVICE",dev.name)
        scene.cycles.device="GPU"
        assert any(d.use for d in prefs.devices)
        for frame in (1,2,3):
            scene.frame_set(frame)
            scene.render.filepath=str(root/f"view{frame}.png")
            bpy.ops.render.render(write_still=True)
        # Lay out the three actual Blender buffers in reading order.
        import numpy as np
        sheet = np.ones((2*560+8,960,4),dtype=np.float32)
        for i in (1,2,3):
            im = bpy.data.images.load(str(root/f"view{i}.png"))
            pixels = np.array(im.pixels[:]).reshape(560,960,4)
            if i == 1:
                sheet[568:] = pixels
            else:
                left = (i-2)*484
                sheet[140:420,left:left+476] = pixels.reshape(280,2,480,2,4).mean(axis=(1,3))[:,2:-2]
        output = bpy.data.images.new("Comparison",width=960,height=1128,float_buffer=True)
        output.pixels.foreach_set(sheet.ravel())
        scene.view_settings.exposure = 0
        output.save_render(str(root/"Comparison.png"),scene=scene)


root_arg, action, *names = sys.argv[sys.argv.index("--")+1:]
root = Path(root_arg).resolve()
delivery = root/"delivery"
delivery.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
if action=="build":
    for name in names or ASSETS:
        build(name,delivery/(name+".glb"))
elif action=="check":
    read_asset(names[0])
elif action=="assemble":
    assemble()
elif action in ("verify","render"):
    review(action=="render")
else:
    raise ValueError(action)
