# Files for other programs: what was tried

![Five people, each opened in the programs named above the columns](exports.jpg)

Five people (a man in a suit, a woman in an abaya, a woman in a long dress, a heavy old man with hat and beard, a person with
braids, sunglasses and a bow) were saved for every target in both levels of detail, 90 files in all, each with three movements
where the target takes movements. The files were then opened in other programs and compared with what the app itself shows at
the same moment. The pictures show game detail.

All files in game detail went through the programs in the table, except that Babylon.js and PlayCanvas were tried with two
people. In full detail, all FBX files and the GLB files for Blender were opened in Blender, but only two each of the GLB files
for Godot and the USDZ files were opened in a program; the web and VRM files in full detail were only checked for errors by
the validator.

**Not tried:** Unity, Unreal Engine, Maya, 3ds Max, an iPhone or iPad, and the avatar apps. They do not run on the machine the
tests ran on. Their files were opened in the programs below instead, which cannot show everything those programs would do with
them.

| Target | File | Opened in | Size, MB (game / full) | Seconds (game / full) | Furthest point from the app: skin, clothes, hair |
| --- | --- | --- | --- | --- | --- |
| Unity | ZIP, FBX in metres, Y up | Blender 5.3.1, Godot 4.5, ufbx | 6 to 12 / 10 to 26 | 5 to 7 / 6 to 10 | 12 mm, **41 mm**, 18 mm |
| Unreal Engine | ZIP, one FBX per movement, Z up | Blender, Godot, ufbx | 6 to 12 / 10 to 26 | 4 to 5 / 3 to 7 | 0.2 mm, 3.4 mm, 18 mm |
| Godot | GLB | Godot, Khronos validator | 5 to 9 / 10 to 21 | 3 to 4 / 1 to 2 | 0.8 mm, 0.9 mm, 16 mm |
| Blender | GLB | Blender, Khronos validator | 5 to 9 / 10 to 21 | 2 to 4 / 1 to 2 | 0.2 mm, 1.0 mm, 16 mm |
| Web | GLB, meshopt and WebP | three.js, Babylon.js 9.40, PlayCanvas 2.25 | 1.6 to 3 / 3 to 6 | 3 to 5 / 2 to 3 | looked at only |
| VRM 1.0 and 0.x | VRM | three-vrm, VRM schemas, Khronos validator | 5 to 10 / 9 to 21 | 4 to 7 / 3 to 5 | no movements in the file |
| iPhone and iPad | USDZ | Blender, USD's own checker with the ARKit rules | 8 to 17 | 1 to 3 | no movements in the file |
| Other programs | ZIP, FBX in centimetres, Y up | Blender, Godot, ufbx | 5 to 8 / 9 to 17 | 3 to 5 / 3 to 5 | 0.2 mm, 1.0 mm, 18 mm |

The distances are the worst single points of all people, at three moments of each movement, measured in Blender (for the Godot
file in Godot). The average in Blender is below 0.2 mm, except for the clothes in the Unity file (1.4 mm). In game detail the
edge of a shoe can be 7 mm off. The seconds are from a computer with four cores that had other work to do as well; with more
of it they were three to six times as long.

## What was found

- **Size and place.** A person of 175 cm is 1.75 m tall in all programs, stands on the floor and faces the same way as in the
  app. Sandals dip 2 cm into the floor while walking, in the app too. Bodies of 150 cm (very heavy) and 200 cm (very thin)
  came out at 1.52 m and 2.01 m, shoes included.
- **Movements.** Names and lengths are right everywhere. In Godot the ones that repeat do so by themselves. FBX cannot say
  what repeats, so README.txt lists it, and the script in the Unity folder sets it.
- **Things to sit on and hold** show in their own movement and nowhere else, also with ten movements in one file.
- **Pictures.** None is missing. Hair is cut out strand by strand, no part of a person comes twice, and hair under a hat is
  left out.
- **Faces.** 18 shapes for the face, with brows, lashes and beard that go along.
- **Bone names.** All 54 names in the Unity file are names of Unity's own list (`HumanBodyBones` in UnityEngine.dll; only the
  jaw is not there). The names in the Unreal file are those of the Unreal Engine 5 mannequin, which has six more kinds of
  bones that we leave out: spine_04, spine_05, neck_02, the palms, and the helpers for chest and IK.
- **The script for Unity** compiles without a warning against the libraries of Unity 2019.4 and 2021.
- **Stopping** was tried at five moments for every target and took a second at most. Saving twice gives the same file; in a
  ZIP only the time stamps differ.
- **Memory.** After each of twelve files in a row the page's own data was back at 51 MB.

## What to know

- In the **Unity** and **VRM** files, sleeves and trousers twist a little less finely than in the app: a Humanoid has no bones
  for that. This is where the 41 mm come from, inside the wide sleeve of an abaya. No skin came through in the poses that
  differ most.
- **Skirts, dresses and robes** bring bones of their own, called `Skirt…`, when the file has a movement or the pose of the moment.
  They play what the app shows, but do not react to other movements. A file in the rest pose has none: there the cloth follows the
  legs, as skirts usually do.
- **Long hair** follows with at most four bones per point. Single tips are up to 18 mm off when it swings fast, 45 mm in the
  long curls of the tallest person.
- **Blender** leaves out the movement of things held in the hand when it opens the file made for *Unity*. Use the file for
  Blender.
- The specks of shadow on the clothes in the **Unity** column are Godot's: the file has back sides just behind the cloth.
  Whether Unity shows them too is not known.
- The **Web** file is packed with meshopt. The Blender used here could not open it; three.js, Babylon.js and PlayCanvas can.
- **Glass** (a door) is clear in the GLB files. The FBX files say so as well, but Blender shows it solid.
- **Unreal Engine** needs a few clicks per person for the hair. README.txt in the ZIP lists them; nobody has followed them in
  Unreal Engine yet.
- Names in other scripts, such as Arabic or Chinese, become `Character` in the file.

`node tools/export.mjs person.json all folder` makes all files for one person; `--truth` adds where every point has to be.
