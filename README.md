# Chale, It's Snowing!

A one-on-one snowball fighting game for phones, PCs and game controllers. Pick a fighter and take on the computer on a snowy Accra street at dusk: walk, jump, punch, kick, block and throw snowballs, use each fighter's special move, and finish the fight with a snowy finisher. Blizzards roll in mid-fight and then clear.

It runs in the browser as a web app (it can be added to a phone's home screen once it is on its own site).

## What's in here

| Folder | What it is |
| --- | --- |
| `app3d/` | The current game, in 3D (Three.js). Realistic fighters on a painted, cel-shaded street, all built in Blender. The models are in `app3d/models/`. |
| `blender/` | `fighters/`, the scripts that build the fighters; `build_assets.py`, which builds the street and props; and the `.blend` files for all of them. |
| `app-2d-dec26/` | The earlier 2D version of the game, kept for reference. |

## Run it locally

The game is plain HTML, CSS and JavaScript with no build step. Serve the folder with any static web server, then open it in a browser:

```
cd app3d
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from the file system won't work, because the browser blocks loading the 3D models that way.

## Controls

**Keyboard**
- Move: A / D (or the arrow keys)
- Jump: W, Up or Space
- Duck: S or Down
- Punch: J
- Kick: K
- Snowball: L (tap to throw, hold to lob)
- Special / finisher: U
- Block: Shift (or I)
- Pause: Esc or P

**Game controller** (PlayStation layout; Xbox in brackets)
- Move: left stick or D-pad
- Punch: Square (X)
- Kick: Triangle (Y)
- Snowball: Cross (A)
- Special / finisher: Circle (B)
- Block: L1 / R1 (LB / RB)
- Pause: Start

**Phone**
- Left stick to move, buttons on the right to fight.

The finisher is ready when the other fighter is under a fifth of their life: get close and press the special button.

## Rebuilding the 3D models

You need Blender 5.3.

**Street and props.** `blender/build_assets.py` builds `street.glb` and `props.glb` (and matching `.blend` files) in the folder you give it:

```
blender --background --python blender/build_assets.py -- app3d/models
```

The `.blend` files land in that folder too; move them to `blender/` if you want to keep them.

**Fighters.** The scripts in `blender/fighters/` start from MakeHuman's free body data, shape each fighter, dress them, paint their textures and join them to a skeleton:

| Script | What it does |
| --- | --- |
| `cast.py` | Each fighter's build, height and face. |
| `outfits.py` | Hair, clothes and accessories. |
| `paint.py` | Skin, cloth, leather, metal and snow textures. |
| `human.py` | Reads the MakeHuman body. |
| `build.py` | Builds one fighter. |
| `export.py` | Puts all three into `fighters.glb` and `fighters.blend`. |

1. Get the `src/mpfb/data` folder from [MPFB2](https://github.com/makehumancommunity/mpfb2) and set the `MH_DATA` environment variable to where it is.
2. Build each fighter into a work folder outside the project (about a minute each):

   ```
   blender -b --factory-startup -P blender/fighters/build.py -- kofi WORK
   blender -b --factory-startup -P blender/fighters/build.py -- pip WORK
   blender -b --factory-startup -P blender/fighters/build.py -- nana WORK
   ```
3. Join them into the game's files:

   ```
   blender -b --factory-startup -P blender/fighters/export.py -- WORK app3d/models/fighters.glb blender/fighters.blend
   ```

The poses for standing, walking, punching, kicking and so on are in `app3d/js/fighters3d.js`.

When any game file changes, bump `VERSION` in `app3d/sw.js` so phones fetch the new one.

## Credits

Three.js is included in `app3d/js/three/` under its MIT licence (see `LICENSE.txt` there).

The fighters' bodies are made from [MakeHuman](http://www.makehumancommunity.org/) base mesh and shape data, which is free to use under CC0. The characters, clothes and textures are original to this game.
