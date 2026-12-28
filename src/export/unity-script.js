// A small editor script for the Unity ZIP that does what the README explains, once, when the folder comes into a project.
// It hooks into OnPreprocessAsset only: with OnPreprocessModel or OnPreprocessTexture, Unity would import every model or
// picture of the project anew when the script comes and again when it goes.

const text = value => JSON.stringify(value).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const all = values => values.map(text).join(', ');

/** Two scripts with the same class would stop a project from compiling, so the name depends on what is in the folder. */
export function scriptName(bytes) {
  let hash = 0x811c9dc5;
  for (const b of bytes) hash = Math.imul(hash ^ b, 0x01000193);
  return `CharacterSetup_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * name: of the class and the file. model: file name of the FBX. repeats: names of the movements that repeat.
 * cut: names of the materials whose pictures are cut out by their clear parts. masks: {material: path of its mask picture}.
 */
export const unityScript = ({name, model, repeats, cut, cutoff, masks}) => `// Sets up ${model.replace(/[^\w .-]/g, '')} the first time it comes into a project: a Humanoid rig, movements that repeat,
// materials of their own that can be changed, and hair with sharp strands. Works in the Built-in and the Universal pipeline.
// You can delete this file afterwards; the settings stay.
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

class ${name} : AssetPostprocessor
{
    const string Model = ${text(model)}, Done = "${name}";
    static readonly HashSet<string> Repeats = new HashSet<string> { ${all(repeats)} };
    static readonly HashSet<string> Cut = new HashSet<string> { ${all(cut)} };
    static readonly Dictionary<string, string> Masks = new Dictionary<string, string>
    {
${Object.entries(masks).map(([material, path]) => `        { ${text(material)}, ${text(path)} },`).join('\n')}
    };

    static string FolderOf(string path)
    {
        var cut = path.LastIndexOf('/');
        return cut < 0 ? "" : path.Substring(0, cut);
    }

    static bool IsOurs(string folder)
    {
        return File.Exists(folder + "/Editor/${name}.cs");
    }

    void OnPreprocessAsset()
    {
        if (!assetImporter.importSettingsMissing) return;
        var folder = FolderOf(assetPath);
        var texture = assetImporter as TextureImporter;
        if (texture != null && IsOurs(FolderOf(folder)))
        {
            if (assetPath.Contains("_Normal.")) texture.textureType = TextureImporterType.NormalMap;
            if (assetPath.Contains("_Mask.")) texture.sRGBTexture = false;
        }
        var model = assetImporter as ModelImporter;
        if (model != null && Path.GetFileName(assetPath) == Model && IsOurs(folder))
        {
            model.animationType = ModelImporterAnimationType.Human;
            model.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
        }
    }

    static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
    {
        foreach (var path in imported)
            if (Path.GetFileName(path) == Model && IsOurs(FolderOf(path)))
                EditorApplication.delayCall += () => Finish(path);
    }

    static void Finish(string path)
    {
        var model = AssetImporter.GetAtPath(path) as ModelImporter;
        if (model == null || model.userData == Done) return;
        string folder = FolderOf(path), materials = folder + "/Materials";
        if (!AssetDatabase.IsValidFolder(materials)) AssetDatabase.CreateFolder(folder, "Materials");
        foreach (var asset in AssetDatabase.LoadAllAssetsAtPath(path))
        {
            if (!(asset is Material)) continue;
            var file = materials + "/" + asset.name + ".mat";
            if (!string.IsNullOrEmpty(AssetDatabase.ExtractAsset(asset, file))) continue;
            var material = AssetDatabase.LoadAssetAtPath<Material>(file);
            if (material != null) Improve(material, folder);
        }
        AssetDatabase.SaveAssets();

        var clips = model.defaultClipAnimations;
        foreach (var clip in clips)
        {
            clip.loopTime = Repeats.Contains(clip.takeName);
            // The movements stay on the spot; without this the body would leave the chair or table it uses.
            clip.lockRootRotation = clip.lockRootHeightY = clip.lockRootPositionXZ = true;
            clip.keepOriginalOrientation = clip.keepOriginalPositionY = clip.keepOriginalPositionXZ = true;
        }
        if (clips.Length > 0) model.clipAnimations = clips;
        model.userData = Done;
        model.SaveAndReimport();
    }

    static void Improve(Material material, string folder)
    {
        var universal = material.HasProperty("_AlphaClip");
        if (Cut.Contains(material.name))
        {
            Set(material, "_Mode", 1);
            Set(material, "_Surface", 0);
            Set(material, "_AlphaClip", 1);
            Set(material, "_AlphaToMask", 1);
            Set(material, "_Cutoff", ${cutoff.toFixed(2)}f);
            Set(material, "_SrcBlend", (float)BlendMode.One);
            Set(material, "_DstBlend", (float)BlendMode.Zero);
            Set(material, "_SrcBlendAlpha", (float)BlendMode.One);
            Set(material, "_DstBlendAlpha", (float)BlendMode.Zero);
            Set(material, "_ZWrite", 1);
            material.SetOverrideTag("RenderType", "TransparentCutout");
            material.EnableKeyword("_ALPHATEST_ON");
            material.DisableKeyword("_ALPHABLEND_ON");
            material.DisableKeyword("_ALPHAPREMULTIPLY_ON");
            material.DisableKeyword("_SURFACE_TYPE_TRANSPARENT");
            material.SetShaderPassEnabled("DepthOnly", true);
            material.SetShaderPassEnabled("ShadowCaster", true);
            material.renderQueue = (int)RenderQueue.AlphaTest;
        }
        string file;
        var mask = Masks.TryGetValue(material.name, out file) ? AssetDatabase.LoadAssetAtPath<Texture>(folder + "/" + file) : null;
        if (mask != null && material.HasProperty("_MetallicGlossMap") && material.HasProperty("_OcclusionMap"))
        {
            material.SetTexture("_MetallicGlossMap", mask);
            material.SetTexture("_OcclusionMap", mask);
            Set(material, universal ? "_Smoothness" : "_GlossMapScale", 1);
            Set(material, "_SmoothnessTextureChannel", 0);
            material.EnableKeyword(universal ? "_METALLICSPECGLOSSMAP" : "_METALLICGLOSSMAP");
            if (universal) material.EnableKeyword("_OCCLUSIONMAP");
        }
        EditorUtility.SetDirty(material);
    }

    static void Set(Material material, string property, float value)
    {
        if (material.HasProperty(property)) material.SetFloat(property, value);
    }
}
`;
