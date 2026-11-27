@tool
extends EditorScenePostImport
## Voxel Agentic Genesis — Godot 4.x Post-Import Script
##
## Usage:
##   1. Drop any `.glb` exported by voxel-agentic-genesis into your Godot 4 project.
##   2. Select the `.glb` in the FileSystem dock -> Import tab -> Import Script -> Path:
##      res://integrations/godot/voxel_agentic_import.gd
##   3. Click "Reimport".
##
## Automatically wires linear COLOR_0 baked-AO vertex colors, emissive lantern glow,
## translucent Fresnel water/glass alpha blending, and static trimesh collision on macro chunks.

func _post_import(scene: Node) -> Object:
	_process_node(scene)
	return scene

func _process_node(node: Node) -> void:
	if node is MeshInstance3D and node.mesh != null:
		var mesh: Mesh = node.mesh
		var is_macro: bool = node.name.ends_with("_macro")
		for s in range(mesh.get_surface_count()):
			var mat := mesh.surface_get_material(s)
			if mat is StandardMaterial3D:
				var std: StandardMaterial3D = mat.duplicate()
				std.vertex_color_use_as_albedo = true
				std.vertex_color_is_srgb = false
				var lname := std.resource_name.to_lower()
				if "voxel_emissive" in lname:
					std.emission_enabled = true
					std.emission_energy_multiplier = 2.6
					std.roughness = 0.25
				elif "voxel_translucent" in lname:
					std.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
					std.cull_mode = BaseMaterial3D.CULL_DISABLED
					std.roughness = 0.12
					std.albedo_color.a = 0.68
				else:
					std.roughness = 0.88
				mesh.surface_set_material(s, std)

		if is_macro:
			node.create_trimesh_collision()

	for child in node.get_children():
		_process_node(child)
