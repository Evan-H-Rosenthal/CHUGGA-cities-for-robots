# Stage 2 road network export

Export Roads is available once Streets/Big Park Paths completes. It uses the existing street-stage centerlines, physical pavement, road classifications, width profiles, lane geometry and intersection machinery. The JSON uses meters and the city coordinate system and links road routes to the junction route indices.

The export derives a provisional dry roadside strip from the pavement. The existing crossing planner and signal-pole placement rules run against this strip, without generating buildings, parks or ordinary furniture. Lane markings and permitted turns are finalized against these provisional crossings. The export is explicitly marked provisional because final crosswalk landings, property access, bridge approaches and traffic poles can change when downstream pedestrian geometry is generated. Exporting does not advance or replace a generation checkpoint.

The export includes roads.json and a resolution-independent 4096-pixel-wide SVG, plus a 4096-pixel-scale PNG where the browser supports worker canvas rendering. The same folder-picker and ZIP fallback used for park and plaza exports are available.
