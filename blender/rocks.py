"""Rocks and ice for the places visitors can land on. Run inside Blender 5; writes rocks_raw.glb beside this file.

Every rock is a ball cut by random planes, roughened with noise, then reduced to a few hundred faces.
The normals of the detailed rock stay on the light one, and hollows and worn edges are kept as a vertex colour.
Afterwards: npx @gltf-transform/cli meshopt blender/rocks_raw.glb public/models/rocks.glb
"""
import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

OUT = Path(bpy.path.abspath("//") or Path(__file__).parent) / "rocks_raw.glb"
# name, seed, planes, softness, spread, largest radius, stretch, roughness, layers, cracks, faces
ROCKS = [
    ("boulder_a", 12, 12, 0.14, 0.24, 1.35, (1.0, 0.86, 0.74), 0.9, 0, 0.05, 900),
    ("boulder_b", 29, 18, 0.20, 0.22, 1.30, (0.88, 1.0, 0.70), 1.0, 0, 0.04, 900),
    ("boulder_c", 45, 10, 0.10, 0.28, 1.40, (1.0, 0.76, 0.84), 0.9, 0.05, 0.05, 900),
    ("cobble", 41, 30, 0.9, 0.10, 1.2, (1.0, 0.84, 0.56), 0.35, 0, 0, 420),
    ("slab", 53, 12, 0.07, 0.16, 1.5, (1.1, 0.95, 0.20), 0.5, 0.06, 0.04, 700),
    ("ice_a", 61, 9, 0.03, 0.26, 1.7, (0.9, 0.8, 0.85), 0.34, 0, 0.05, 700),
    ("ice_b", 71, 10, 0.03, 0.30, 1.8, (0.62, 0.55, 1.35), 0.4, 0, 0.06, 700),
]


def smin(a, b, k):
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * k * 0.25


def faceted(seed, planes, soft, spread, cap):
    rnd = random.Random(seed)
    cuts = []
    for _ in range(planes):
        n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
        cuts.append((n, 1.0 + rnd.uniform(-spread, spread)))

    def radius(d):
        r = cap
        for n, p in cuts:
            c = d.dot(n)
            if c > 0.05:
                r = smin(r, p / c, soft)
        return r

    return radius


def shape(bm, seed, radius, scale, rough, layers, crack):
    off = Vector((seed * 3.7, seed * 1.3, seed * 9.1))
    for v in bm.verts:
        d = v.co.normalized()
        p = d * radius(d)
        p = Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2]))
        q = p + off
        n = noise.fractal(q * 1.2, 0.9, 2.1, 3) * 0.11 + noise.fractal(q * 3.6, 0.9, 2.0, 3) * 0.035 + noise.fractal(q * 14.0, 0.8, 2.0, 3) * 0.010
        if crack:
            f = noise.voronoi(q * 1.3)[0]
            n -= crack * math.exp(-(((f[1] - f[0]) / 0.06) ** 2))
        if layers:
            s = p.z * 9.0 + noise.noise(q * 1.1) * 0.7
            n += layers * (min(1.0, abs((s % 1.0) - 0.5) * 5) - 0.5) * (1 - abs(d.z))
        v.co = p + d * n * rough
    bm.normal_update()


def cavity(bm):
    """How far each point stands out from its surroundings."""
    lay = bm.verts.layers.float_color.new("Cavity")
    links = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    co = [v.co.copy() for v in bm.verts]
    soft = co
    for _ in range(10):
        soft = [(soft[i] + sum((soft[j] for j in l), Vector()) / len(l)) / 2 for i, l in enumerate(links)]
    for v in bm.verts:
        c = min(1.0, max(0.0, 0.5 + (co[v.index] - soft[v.index]).dot(v.normal) * 26))
        v[lay] = (c, c, c, 1)


def rock(name, seed, planes, soft, spread, cap, scale, rough, layers, crack, faces):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
    bm.verts.ensure_lookup_table()
    shape(bm, seed, faceted(seed, planes, soft, spread, cap), scale, rough, layers, crack)
    cavity(bm)
    size = max(max(abs(c) for c in v.co) for v in bm.verts)
    for v in bm.verts:
        v.co = v.co / size
    bm.normal_update()
    full = bpy.data.meshes.new(name)
    bm.to_mesh(full)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    ob = bpy.data.objects.new(name, full)
    bpy.context.collection.objects.link(ob)
    ob.modifiers.new("d", "DECIMATE").ratio = faces / len(full.polygons)
    light = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = light
    bpy.data.meshes.remove(full)
    normals = [(tree.find_nearest(v.co)[1] * 0.5 + v.normal * 0.5).normalized() for v in light.vertices]
    light.shade_smooth()
    light.normals_split_custom_set_from_vertices(normals)
    light.color_attributes.active_color = light.color_attributes["Cavity"]
    return ob


bpy.ops.object.select_all(action="DESELECT")
for spec in ROCKS:
    rock(*spec).select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT), export_format="GLB", use_selection=True, export_apply=True, export_materials="NONE",
    export_vertex_color="ACTIVE", export_texcoords=False, export_animations=False,
)
