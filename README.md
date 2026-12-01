# ApexFlyover 3D

A Strava-style **GPX → 3D Terrain Flyover Video Studio** built with React, TypeScript, Vite, MapLibre GL JS, and WebCodecs (`mp4-muxer`).

## Features
- **GPX Upload & Telemetry Parsing**: Drag-and-drop any `.gpx` file (`<trkpt>`, `<rtept>`, `<wpt>`) with elevation smoothing, Haversine distance, grade %, pace/speed, heart rate support, and 1 km splits.
- **Built-in Sample Routes**: Try *Chamonix Alpine Trail*, *Golden Gate & Hawk Hill*, or *Alpe d'Huez 21 Switchbacks* right away.
- **Real 3D Terrain & Map Styles**: 4 key-less styles (*3D Satellite*, *Strava Dark*, *Alpine Topo*, *Clean Light*) powered by MapLibre GL JS and AWS Terrarium 3D DEM tiles.
- **Cinematic 3D Camera Modes**: *Drone Chase*, *360° Orbit*, and *Eagle Eye* with customizable camera pitch, zoom, trail accent colors, and terrain exaggeration.
- **1080p Deterministic MP4 Video Export**: Frame-by-frame WebCodecs (`VideoEncoder`) + `mp4-muxer` export at constant 30 fps (`16:9` Wide, `9:16` Reels/Shorts, `1:1` Square) with live stats HUD, elevation profile graph, and intro/finish summary cards baked directly into the video.
- **Responsive Studio UI**: Adapts across Desktop, Tablet, and Mobile viewports.

## Run Locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```
