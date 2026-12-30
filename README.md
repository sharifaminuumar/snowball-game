# Chale, It's Snowing!

A one-on-one snowball fighting game for phones, PCs and game controllers. Pick a fighter and take on the computer on a snowy Accra street at dusk: walk, jump, punch, kick, block and throw snowballs, use each fighter's special move, and finish the fight with a snowy finisher. Blizzards roll in mid-fight and then clear.

It runs in the browser as a web app (it can be added to a phone's home screen once it is on its own site).

## What's in here

| Folder | What it is |
| --- | --- |
| `app3d/` | The current game, in 3D (Three.js). Cel-shaded fighters and street built in Blender, in `app3d/models/`. |
| `blender/` | `build_assets.py`, the script that builds the 3D models, and the `.blend` files for the fighters, street and props. |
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

`blender/build_assets.py` builds `fighters.glb`, `street.glb` and `props.glb` (and matching `.blend` files) with Blender 5.3. Run it with Blender's Python and give it the folder to write to:

```
blender --background --python blender/build_assets.py -- app3d/models
```

The `.blend` files land in that folder too; move them to `blender/` if you want to keep them.

Open the `.blend` files in Blender to edit the models by hand, then export them to `app3d/models/` as glTF binary (`.glb`).

## Credits

Three.js is included in `app3d/js/three/` under its MIT licence (see `LICENSE.txt` there).
