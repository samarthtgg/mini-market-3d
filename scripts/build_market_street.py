import bpy
import math
import os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND_OUT = os.path.join(ROOT, 'assets', 'environment', 'mini-market-street.blend')
GLB_OUT = os.path.join(ROOT, 'public', 'assets', 'models', 'mini-market-street.glb')
PREVIEW_OUT = '/tmp/mini-market-street-preview.png'

# Blender uses Z-up. The GLB exporter converts that to Three.js Y-up. Building
# depth is Blender Y; a facade at larger Y faces the store/player approach.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
    for block in list(datablocks):
        if block.users == 0:
            datablocks.remove(block)


def rgba(hex_color):
    value = hex_color.lstrip('#')
    return tuple(int(value[i:i + 2], 16) / 255.0 for i in (0, 2, 4)) + (1.0,)


def material(name, color, roughness=0.68, metallic=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgba(color)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = rgba(color)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    if emission > 0:
        shader.inputs['Emission Color'].default_value = rgba(color)
        shader.inputs['Emission Strength'].default_value = emission
    return mat


M = {
    'plaster': material('Warm lime plaster', '#e8d7b4', .86),
    'cream': material('Ivory trim', '#f7eddb', .56),
    'stone': material('Warm stone plinth', '#887c68', .92),
    'terracotta': material('Terracotta roof tile', '#a95137', .74),
    'roof_dark': material('Deep roof shadow', '#673c32', .78),
    'wood': material('Honey oak timber', '#815435', .74),
    'wood_light': material('Oak highlight', '#c28e53', .68),
    'door': material('Painted teal doors', '#235e58', .55),
    'glass': material('Smoky shop glass', '#638c89', .20, .16),
    'glass_dark': material('Window shadow', '#263f42', .25, .10),
    'gold': material('Brushed warm brass', '#c89d50', .28, .72),
    'brick': material('Handmade brick red', '#ae664c', .85),
    'leaf': material('Deep garden foliage', '#416849', .88),
    'leaf_light': material('Sunlit foliage', '#719258', .86),
    'pot': material('Glazed planter', '#b06a49', .46),
    'sign_green': material('Namaste green enamel', '#155447', .36),
    'sign_blue': material('River blue enamel', '#28636b', .38),
    'sign_rust': material('Bakery rust enamel', '#8b4633', .40),
    'awning_cream': material('Canvas awning cream', '#fff0d4', .72),
    'awning_rust': material('Canvas awning terracotta', '#b9533d', .76),
    'awning_green': material('Canvas awning green', '#457b55', .76),
    'awning_gold': material('Canvas awning saffron', '#d3a344', .76),
    'lamp': material('Warm shop lantern glass', '#ffd58b', .24, 0.0, .5),
    'black': material('Dark metal details', '#283b3a', .34, .56),
    'white': material('Window frames', '#f4ead4', .58),
    'soil': material('Garden soil', '#4d3f2e', .98),
}


def cube(name, location, dimensions, mat, bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel and min(dimensions) > bevel * 2:
        mod = obj.modifiers.new('Soft crafted edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.modifiers.clear()
    return obj


def polygon(name, vertices, faces, mat):
    mesh = bpy.data.meshes.new(name + ' mesh')
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def text_mesh(name, text, location, size, mat, rotation_x=math.pi / 2):
    data = bpy.data.curves.new(name + ' lettering', 'FONT')
    data.body = text
    data.align_x = 'CENTER'
    data.align_y = 'CENTER'
    data.size = size
    data.extrude = 0.006
    data.bevel_depth = 0.0015
    data.bevel_resolution = 1
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (rotation_x, 0, 0)
    obj.scale.x = -1
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.select_set(False)
    return obj


def sphere(name, location, scale, mat, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def cylinder(name, location, radius, depth, mat, vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    mod = obj.modifiers.new('Tiny edge bevel', 'BEVEL')
    mod.width = min(.025, radius * .18)
    mod.segments = 2
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def add_window_frame(prefix, cx, front_y, center_z, width, height, frame_mat=None):
    frame_mat = frame_mat or M['cream']
    t = .095
    glass_y = front_y + .035
    trim_y = front_y + .085
    cube(prefix + ' glass', (cx, glass_y, center_z), (width - 2 * t, .055, height - 2 * t), M['glass'])
    for dx in (-width / 2, width / 2):
        cube(prefix + ' jamb', (cx + dx, trim_y, center_z), (t, .13, height), frame_mat, .012)
    for dz in (-height / 2, height / 2):
        cube(prefix + ' rail', (cx, trim_y, center_z + dz), (width + .06, .13, t), frame_mat, .012)
    cube(prefix + ' center mullion', (cx, trim_y + .012, center_z), (.055, .14, height - .13), frame_mat, .008)
    cube(prefix + ' sill', (cx, front_y + .17, center_z - height / 2 - .065), (width + .25, .34, .11), M['wood_light'], .018)
    for dz in (-height * .17, height * .17):
        cube(prefix + ' crossbar', (cx, trim_y + .012, center_z + dz), (width - .12, .14, .045), frame_mat, .006)


def add_shop(cx, center_y, title, subtitle, sign_mat, awning_mat, window_mat=None):
    width, depth, wall_h = 4.25, 4.8, 3.35
    front_y = center_y + depth / 2 + .035  # south-facing facade; faces the player
    cube(title + ' raised stone foundation', (cx, center_y, .16), (width + .28, depth + .22, .32), M['stone'], .04)
    cube(title + ' painted exterior walls', (cx, center_y, wall_h / 2 + .28), (width, depth, wall_h), M['plaster'], .045)
    cube(title + ' flat parapet coping', (cx, center_y, wall_h + .34), (width + .25, depth + .20, .18), M['cream'], .025)
    cube(title + ' roof edge', (cx, center_y, wall_h + .19), (width + .13, depth + .10, .16), M['sign_green'], .025)
    # Recessed, divided picture window and a glazed entrance door.
    window_cx = cx - .55
    add_window_frame(title + ' display window', window_cx, front_y, 1.48, 2.48, 1.42, M['cream'])
    door_cx = cx + 1.48
    door_w, door_h = .88, 2.28
    cube(title + ' door frame', (door_cx, front_y + .105, door_h / 2 + .30), (door_w + .18, .18, door_h + .12), M['wood'], .018)
    cube(title + ' glazed door', (door_cx, front_y + .225, door_h / 2 + .30), (door_w, .055, door_h), M['glass_dark'], .018)
    cube(title + ' door lower panel', (door_cx, front_y + .27, .79), (.62, .05, .72), M['door'], .015)
    cube(title + ' door glazing bar', (door_cx, front_y + .27, 1.65), (.72, .05, .055), M['cream'], .008)
    sphere(title + ' brass door knob', (door_cx - .27, front_y + .34, 1.12), (.055, .04, .055), M['gold'], 12, 8)
    cube(title + ' doorstep', (door_cx, front_y + .42, .31), (1.18, .85, .16), M['stone'], .025)
    # Deep striped canvas awning, front fascia and support rods.
    awn_y = front_y + .49
    cube(title + ' awning canopy', (cx, awn_y, 2.48), (4.55, .78, .15), awning_mat, .025)
    for idx in range(7):
        stripe_x = cx - 1.95 + idx * .65
        stripe_mat = M['awning_cream'] if idx % 2 == 0 else awning_mat
        cube(title + ' awning stripe', (stripe_x, awn_y + .01, 2.49), (.31, .80, .158), stripe_mat, .009)
        cube(title + ' scalloped valance', (stripe_x, front_y + .90, 2.34), (.31, .09, .20), stripe_mat, .018)
    for sx in (cx - 1.98, cx + 1.98):
        cube(title + ' canopy brace', (sx, front_y + .38, 2.15), (.055, .65, .055), M['black'], .012)
    # Raised signboard with converted 3D lettering, legible from the store exit.
    board_z = 3.14
    cube(title + ' enamel sign border', (cx, front_y + .12, board_z), (4.04, .18, .64), M['wood'], .025)
    cube(title + ' enamel sign panel', (cx, front_y + .225, board_z), (3.88, .06, .52), sign_mat, .014)
    text_mesh(title + ' sign lettering', title, (cx, front_y + .267, board_z), .31 if len(title) < 11 else .245, M['awning_cream'])
    text_mesh(title + ' small subtitle', subtitle, (cx, front_y + .268, 2.86), .105, M['cream'])
    # Brass wall lights and a little ledge planter make the fascia read at a distance.
    for side in (-1, 1):
        lx = cx + side * 1.90
        cube(title + ' lamp backing', (lx, front_y + .19, 2.88), (.19, .18, .25), M['black'], .025)
        sphere(title + ' warm wall lamp', (lx, front_y + .31, 2.88), (.075, .055, .105), M['lamp'], 12, 8)
    if window_mat:
        cube(title + ' window display shelf', (window_cx, front_y + .28, .88), (2.08, .2, .08), window_mat, .012)
    # Side return stripe gives depth without intruding into the accessible walkway.
    for side in (-1, 1):
        cube(title + ' facade pilaster', (cx + side * 2.02, front_y + .11, 1.52), (.12, .18, 2.62), M['cream'], .014)


def add_house(cx, center_y):
    width, depth = 5.9, 4.8
    eave, ridge = 3.03, 4.48
    front_y, back_y = center_y + depth / 2 + .02, center_y - depth / 2
    cube('House stone plinth', (cx, center_y, .17), (width + .3, depth + .25, .34), M['stone'], .045)
    cube('Small house warm plaster walls', (cx, center_y, eave / 2 + .16), (width, depth, eave), M['plaster'], .045)
    # Front and rear gable infill.
    for y in (front_y, back_y):
        polygon('House gable', [(cx - width / 2, y, eave + .12), (cx + width / 2, y, eave + .12), (cx, y, ridge)], [(0, 1, 2)], M['plaster'])
    # Two broad pitched roof planes with visible rafter lines and raised ridge caps.
    roof_front, roof_back = front_y + .28, back_y - .28
    left = [(cx, roof_back, ridge + .08), (cx, roof_front, ridge + .08), (cx - width / 2 - .25, roof_front, eave), (cx - width / 2 - .25, roof_back, eave)]
    right = [(cx, roof_back, ridge + .08), (cx + width / 2 + .25, roof_back, eave), (cx + width / 2 + .25, roof_front, eave), (cx, roof_front, ridge + .08)]
    polygon('House left clay roof slope', left, [(0, 1, 2, 3)], M['terracotta'])
    polygon('House right clay roof slope', right, [(0, 1, 2, 3)], M['terracotta'])
    ridge_cap = cylinder('House roof ridge cap', (cx, (roof_front + roof_back) / 2, ridge + .12), .095, depth + .72, M['roof_dark'], 12)
    ridge_cap.rotation_euler[0] = math.pi / 2
    for side in (-1, 1):
        for j in range(1, 8):
            dx = j * .37
            x = cx + side * dx
            z = ridge + .075 - dx * ((ridge - eave) / (width / 2))
            cube('Raised terracotta roof seam', (x, center_y, z), (.045, depth + .52, .055), M['roof_dark'], .008)
        cube('House eave fascia', (cx + side * (width / 2 + .20), center_y, eave - .02), (.17, depth + .68, .16), M['wood'], .018)
    for y in (roof_front + .02, roof_back - .02):
        cube('House rain gutter', (cx, y, eave - .04), (width + .45, .12, .11), M['gold'], .02)
    # Front door, transom and sidelights.
    front = front_y + .09
    door_cx = cx - .65
    cube('House timber door frame', (door_cx, front + .07, 1.36), (1.33, .16, 2.48), M['wood'], .025)
    cube('House teal front door', (door_cx, front + .17, 1.32), (1.06, .07, 2.25), M['door'], .02)
    for z in (.77, 1.60):
        cube('Raised door panel', (door_cx, front + .22, z), (.72, .035, .55), M['wood_light'], .015)
    sphere('House brass door handle', (door_cx + .35, front + .27, 1.24), (.052, .045, .052), M['gold'], 12, 8)
    cube('House transom glass', (door_cx, front + .145, 2.55), (.78, .05, .27), M['glass'])
    # A tall divided cottage window and an upper attic roundel.
    add_window_frame('House front picture window', cx + 1.75, front_y + .01, 1.65, 1.58, 1.40, M['wood_light'])
    sphere('House attic window glass', (cx, front_y + .10, 3.53), (.36, .075, .36), M['glass_dark'], 20, 12)
    cylinder('House attic window rim', (cx, front_y + .17, 3.53), .42, .095, M['cream'], 24).rotation_euler[0] = math.pi / 2
    # Covered front porch and two steps.
    cube('House porch deck', (cx - .42, front_y + .67, .24), (2.75, 1.25, .20), M['wood_light'], .035)
    cube('House porch roof', (cx - .42, front_y + .83, 2.72), (3.0, 1.70, .17), M['terracotta'], .035)
    for sx in (cx - 1.62, cx + .78):
        cube('House porch post', (sx, front_y + .92, 1.48), (.12, .13, 2.35), M['cream'], .02)
    cube('House porch stair', (cx - .42, front_y + 1.30, .12), (2.18, .48, .18), M['stone'], .025)
    # Wall plaque, brick band and downpipes.
    cube('House number plaque', (cx + 2.50, front + .10, 2.55), (.42, .12, .54), M['sign_green'], .025)
    text_mesh('House number 24', '24', (cx + 2.50, front + .175, 2.55), .28, M['awning_cream'])
    for side in (-1, 1):
        cylinder('House copper downpipe', (cx + side * (width / 2 - .08), center_y, 1.62), .045, 2.78, M['gold'], 12)
    # Two glazed pots and leafy shrubs beside the porch.
    for side in (-1, 1):
        px = cx + side * 2.05
        py = front_y + .95
        cylinder('House porch flower pot', (px, py, .30), .25, .47, M['pot'], 20)
        cylinder('House pot soil', (px, py, .55), .20, .04, M['soil'], 18)
        for j, (dx, dz, s) in enumerate(((0, .82, .33), (-.19, .72, .24), (.18, .72, .25))):
            sphere('House garden foliage', (px + dx, py, dz), (s, s * .85, s), M['leaf_light'] if j == 0 else M['leaf'], 14, 10)


def add_tree(x, game_z, height=3.4):
    y = -game_z
    cylinder('Street tree trunk', (x, y, height * .31), .16, height * .62, M['wood'], 12)
    for dx, dy, dz, radius in ((0, 0, .66, .73), (-.35, .04, .55, .52), (.35, -.03, .58, .55), (0, .05, .96, .48)):
        sphere('Street tree canopy', (x + dx, y + dy, height * dz), (radius, radius * .88, radius), M['leaf_light'] if dz > .9 else M['leaf'], 16, 10)
    cylinder('Tree planter', (x, y, .14), .58, .22, M['stone'], 20)


# The small house sits to the left; three distinct stores line the right of the
# clear central walk from the supermarket doors and the delivery pallet.
add_house(-8.5, -23.05)
add_shop(2.9, -23.05, 'BAKERY', 'FRESH FROM THE OVEN', M['sign_rust'], M['awning_rust'], M['wood_light'])
add_shop(7.5, -23.05, 'NAMASTE MART', 'DAILY NEEDS • GOOD VALUE', M['sign_green'], M['awning_green'], M['gold'])
add_shop(12.1, -23.05, 'CHAI & SNACKS', 'TEA • JUICE • TREATS', M['sign_blue'], M['awning_gold'], M['wood_light'])
add_tree(-13.55, 22.25, 3.25)
add_tree(14.15, 22.35, 3.15)

# Render setup retained in the native .blend for straightforward review/editing.
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 32
scene.render.resolution_x = 1500
scene.render.resolution_y = 860
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = PREVIEW_OUT
scene.world.color = (.30, .36, .36)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'

world = scene.world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.42, .53, .58, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .45

bpy.ops.object.light_add(type='AREA', location=(-7, -15, 14))
key = bpy.context.object
key.name = 'Soft afternoon key light'
key.data.energy = 1800
key.data.shape = 'DISK'
key.data.size = 12
key.rotation_euler = (math.radians(28), 0, math.radians(-18))

bpy.ops.object.light_add(type='AREA', location=(13, -20, 8))
fill = bpy.context.object
fill.name = 'Warm storefront fill'
fill.data.energy = 950
fill.data.shape = 'DISK'
fill.data.size = 9
fill.rotation_euler = (math.radians(22), 0, math.radians(15))

bpy.ops.object.camera_add(location=(1.3, -16.0, 7.2))
camera = bpy.context.object
camera.name = 'Market street review camera'
target = Vector((.4, -23.0, 1.9))
camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 30
scene.camera = camera
scene.render.film_transparent = False
scene.camera.data.dof.use_dof = False

# Save an editable Blender project. Camera and lights are left in the .blend but
# excluded from the runtime GLB by selecting just the modeled meshes.
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        obj.select_set(True)
bpy.context.view_layer.objects.active = next((obj for obj in bpy.context.scene.objects if obj.type == 'MESH'), None)
bpy.ops.export_scene.gltf(filepath=GLB_OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False, export_materials='EXPORT')

# A local preview helps catch orientation and composition errors before commit.
scene.render.filepath = PREVIEW_OUT
bpy.ops.render.render(write_still=True)
print('Saved Blender source:', BLEND_OUT)
print('Exported game GLB:', GLB_OUT)
print('Rendered preview:', PREVIEW_OUT)
