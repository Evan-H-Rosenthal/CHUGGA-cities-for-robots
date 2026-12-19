# MapGenerator engine notice

This separately delivered browser module uses MapGenerator by ProbableTrain and contributors, licensed LGPL-3.0-only. The imported source is pinned to [f487e4cee321d105d5b0e14258363fa8b4d004ef](https://github.com/ProbableTrain/MapGenerator/tree/f487e4cee321d105d5b0e14258363fa8b4d004ef). See [COPYING.LESSER](COPYING.LESSER) and [COPYING](COPYING).

The headless integration and the modified engine sources in this directory are distributed under the same license. The original TypeScript generation modules are in `src/impl`, and the UI-independent orchestration is in `src/headless.ts`. The integration routes the original random calls and the SimplexNoise constructor through a seeded generator, uses default imports for the CommonJS callable dependencies, and translates the upstream UI's generation settings and scheduler to a headless API. It also handles the upstream short-water-streamline failure case without inventing terrain. Original dependency code ships in its published distribution, with its own notices.

The 2026-12-07 robotics layout revision clips short terminal overshoots to the receiving streamline and polygonizes the final noded road network for overlay block outlines. Building footprints use MapGenerator's original graph, inset and subdivision. The headless adapter records which footprints came from the same lot so a seeded vacancy setting can omit an entire lot after subdivision. MapGenerator's existing skip-subdivision parameter controls single-building preference.

The linear checkpoint integration exposes terrain, street and building steps in the headless adapter. Checkpoints retain the generated tensor field and primary road grids and restore the seeded random state before regenerating dependent stages. The original subdivision order is retained, with optional batch progress reports in the polygon finder.

The optional Designed Plazas experiment reserves dry, sufficiently large radial field centers at the street checkpoint. It trims the generated street graph to a circular perimeter, adds a connected local ring road and reserves a smaller circular park with two pedestrian axes. The surrounding disk is excluded from building subdivision. This is an application-specific extension in `src/radial-centers.ts`. The original street and building pipeline remains available through the other experiment selections.

## Rebuild or replace

Unpack [source.tar.gz](source.tar.gz). In the extracted `mapgenerator-source` directory, run `npm install` and `npm run build`. Copy the resulting `engine.mjs` into the hosted `vendor/mapgenerator/` directory. The application worker imports that module by URL at runtime. Rebuilding the rest of the application is unnecessary. A replacement exposes `parameterGroups`, `defaults`, and asynchronous `generateMap(seed, settings)` with the same structured geometry contract. The application applies no integrity check or other technical restriction on replacement. Keep an unmodified copy if desired.

The corresponding-source archive contains MapGenerator source, modifications, build instructions, and the pinned engine dependency distributions. Dependency notices are in their original packages in the archive and in the `notices/` directory. JSTS is used under its EDL option. The standalone builder uses esbuild.
