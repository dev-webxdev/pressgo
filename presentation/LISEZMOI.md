# Vidéo de présentation de PressGo
1. `python compose_music.py` : crée `musique-pressgo.wav` (musique originale, toujours la même).
2. `node render.mjs` : rend `trailer.html` image par image avec Chrome, puis assemble `PressGo.mp4` avec ffmpeg.
   Plus rapide : 4 morceaux en parallèle (`--from=0 --to=450`, `--from=450 --to=900`…), puis `node render.mjs --assemble`.
