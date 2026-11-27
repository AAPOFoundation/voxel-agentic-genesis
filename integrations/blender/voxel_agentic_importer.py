"""
Voxel Agentic Genesis — Blender 4.x One-Click GLB Importer Add-on
=================================================================
Install via Blender -> Edit -> Preferences -> Add-ons -> Install from Disk,
or run directly from Blender's Scripting workspace:
    import voxel_agentic_importer
    voxel_agentic_importer.import_voxel_glb("/path/to/world.glb")
"""

bl_info = {
    "name": "Voxel Agentic Genesis Importer",
    "author": "AAPO Foundation",
    "version": (0, 2, 0),
    "blender": (4, 0, 0),
    "location": "File > Import > Voxel Agentic Genesis (.glb)",
    "description": "Imports .glb worlds from voxel-agentic-genesis with baked AO vertex colors, emissive glow, and translucent water/glass materials.",
    "category": "Import-Export",
}

import bpy
from bpy.props import BoolProperty, FloatProperty, StringProperty
from bpy_extras.io_utils import ImportHelper


def _wire_voxel_materials(emissive_strength: float = 3.2, water_alpha: float = 0.68) -> None:
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        name = mat.name.lower()
        if "voxel_" not in name:
            continue

        nt = mat.node_tree
        nodes = nt.nodes
        links = nt.links

        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue

        # Ensure COLOR_0 linear vertex attribute feeds Base Color
        attr = next((n for n in nodes if n.type == "VERTEX_COLOR"), None)
        if attr is None:
            attr = nodes.new("ShaderNodeVertexColor")
            attr.layer_name = "COLOR_0"
            attr.location = (-360, 200)
        links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])

        if "voxel_emissive" in name:
            if "Emission Color" in bsdf.inputs:
                links.new(attr.outputs["Color"], bsdf.inputs["Emission Color"])
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emissive_strength
            bsdf.inputs["Roughness"].default_value = 0.25
        elif "voxel_translucent" in name:
            bsdf.inputs["Roughness"].default_value = 0.12
            if "IOR" in bsdf.inputs:
                bsdf.inputs["IOR"].default_value = 1.333
            if "Alpha" in bsdf.inputs:
                bsdf.inputs["Alpha"].default_value = water_alpha
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
        else:
            bsdf.inputs["Roughness"].default_value = 0.88
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.22


def _enable_bloom_compositor() -> None:
    scene = bpy.context.scene
    scene.use_nodes = True
    nt = scene.node_tree
    if any(n.type == "GLARE" for n in nt.nodes):
        return
    rl = next((n for n in nt.nodes if n.type == "R_LAYERS"), None)
    comp = next((n for n in nt.nodes if n.type == "COMPOSITE"), None)
    if rl and comp:
        glare = nt.nodes.new("CompositorNodeGlare")
        glare.glare_type = "FOG_GLOW"
        glare.quality = "HIGH"
        glare.threshold = 1.0
        glare.size = 7
        glare.location = (220, 0)
        nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
        nt.links.new(glare.outputs["Image"], comp.inputs["Image"])


def import_voxel_glb(
    filepath: str,
    emissive_strength: float = 3.2,
    water_alpha: float = 0.68,
    setup_bloom: bool = True,
) -> None:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    added = [obj for obj in bpy.data.objects if obj not in before]

    for obj in added:
        if obj.type == "MESH" and obj.data:
            for poly in obj.data.polygons:
                poly.use_smooth = False

    _wire_voxel_materials(emissive_strength=emissive_strength, water_alpha=water_alpha)
    if setup_bloom:
        _enable_bloom_compositor()


class IMPORT_SCENE_OT_voxel_agentic_glb(bpy.types.Operator, ImportHelper):
    bl_idname = "import_scene.voxel_agentic_glb"
    bl_label = "Import Voxel Agentic Genesis (.glb)"
    filename_ext = ".glb"
    filter_glob: StringProperty(default="*.glb;*.gltf", options={"HIDDEN"})
    emissive_strength: FloatProperty(name="Emissive Strength", default=3.2, min=0.0, max=20.0)
    water_alpha: FloatProperty(name="Water/Glass Alpha", default=0.68, min=0.1, max=1.0)
    setup_bloom: BoolProperty(name="Enable Fog Glow Bloom", default=True)

    def execute(self, context):
        import_voxel_glb(
            self.filepath,
            emissive_strength=self.emissive_strength,
            water_alpha=self.water_alpha,
            setup_bloom=self.setup_bloom,
        )
        return {"FINISHED"}


def _menu_func_import(self, context):
    self.layout.operator(IMPORT_SCENE_OT_voxel_agentic_glb.bl_idname, text="Voxel Agentic Genesis (.glb)")


def register():
    bpy.utils.register_class(IMPORT_SCENE_OT_voxel_agentic_glb)
    bpy.types.TOPBAR_MT_file_import.append(_menu_func_import)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(_menu_func_import)
    bpy.utils.unregister_class(IMPORT_SCENE_OT_voxel_agentic_glb)


if __name__ == "__main__":
    register()
