# Park export

The Export Parks command captures the completed city without regenerating it. It uses the same directory picker and ZIP fallback as Export Plazas. One PDF page and an individual SVG capture each park with identical metric crops and three panels for pre-furniture ground, final furniture and navigation diagnostics.

The JSON includes each park boundary, area and bounds, path surfaces, centerlines, entrances, facilities, destinations, nearby buildings, crossings, semantic surfaces, vegetation, furniture physical and occupied footprints, robot clearance footprints and actual robot center surfaces. Planner records retain their original schema, including Cells Voronoi seeds, original and contracted islands, native edges and gate candidates where available. Final clearance is taken directly from the existing authoritative city validator.

The diagnostics file includes recorded planner decisions, omissions, coverage, vegetation counts and rejection summaries, access results, path components and city validation. Candidate-level placement traces that were never recorded are explicitly unavailable. Exports do not synthesize rejection events or rerun generation.

The coordinate origin is the city upper-left, x increases right and y increases down. Geometry is in meters. The metadata contains seed, world dimensions, source revision, generation stage inputs (including park probabilities), robot configuration and schema version. Native park regions lacking a dedicated planner record are labeled Native warped tensor or Radial civic park where the civic reservation identifies them; derived metrics and geometry remain available.

Generation references: mini-park-algorithms.md and vegetation.md. Earlier standalone large-park export remains available in its original checkpoints.
