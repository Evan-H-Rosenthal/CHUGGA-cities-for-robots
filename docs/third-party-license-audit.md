# Third-party dependency and distribution audit

Scope: the repository's checked-in code, package-lock.json, installed package license files, build scripts and browser distribution as inspected in December 2026. This is a technical inventory and compliance assessment rather than legal advice.

## Project licensing

The root package.json marks CHUGGA private but declares no license and the repository has no root LICENSE. A public GitHub repository alone does not grant a general open-source license for original CHUGGA code. No overall license was added or changed.

## Browser and engine dependency inventory

| Package | Version | License identified | Use |
|---|---|---|---|
| ProbableTrain MapGenerator | f487e4cee321d105d5b0e14258363fa8b4d004ef | LGPL-3.0-only | Separately replaceable procedural engine |
| React / React DOM | 19.2.0 | MIT | App UI |
| scheduler | 0.27.0 | MIT | React runtime |
| jsts | 2.1.2 | EDL-1.0 or EPL-1.0 | Geometry; project uses EDL option |
| polygon-clipping | 0.15.7 | MIT | Polygon boolean operations |
| splaytree (polygon-clipping nested) | 3.2.4 | MIT | Boolean operation dependency |
| robust-predicates | 3.0.3 | Unlicense | Boolean operation dependency |
| d3-quadtree | 1.0.7 | BSD-3-Clause | Engine spatial indexing |
| isect | 3.0.0 | MIT (installed LICENSE; package lock omits license field) | Engine intersections |
| splaytree | 2.0.3 | MIT | isect dependency |
| loglevel | 1.6.7 | MIT | Engine logging |
| polyk | 0.24.0 | MIT | Engine polygons |
| simplex-noise | 2.4.0 | MIT | Tensor noise |
| simplify-js | 1.2.4 | BSD-2-Clause | Streamline simplification |

Build-only tooling includes Vite 6.4.1, esbuild 0.25.12, Rollup 4.70.0, PostCSS 8.5.34, fdir, nanoid, picomatch, tinyglobby, @types/estree (MIT); picocolors (ISC); source-map-js (BSD-3-Clause). Platform-specific optional esbuild/Rollup binaries are build tooling and not included in the shipped browser application. Installed license files govern any actual redistribution of tooling. The lockfile should be rechecked after dependency upgrades.

MIT, BSD, ISC and EDL components generally require preserving applicable copyright, license and disclaimer notices. The existing public semantic geometry notices include polygon-clipping, nested splaytree and robust-predicates; the React, React DOM and scheduler license texts are now included there as well. JSTS EDL/EPL and bundled ES6 collection notices ship under the vendor notices directory. The build script copies the installed engine dependency license files, including isect's MIT license, into the published notices and source archive. Existing binary output and package notices should be included with any hosted or packaged distribution.

## LGPL-3.0-only engine

The pinned original source, copyright and license notices, and the engine modification history are documented in vendor/mapgenerator/NOTICE.md. It describes headless conversion, seeded randomness, checkpoint orchestration, geometry fixes, radial/civic infrastructure and the new isolated park adapter. All engine-side modifications remain under LGPL-3.0-only.

The engine is bundled as its own ES module, public/vendor/mapgenerator/engine.mjs. Existing workers and the laboratory worker dynamically import that module by runtime URL. The build publishes COPYING, COPYING.LESSER, NOTICE.md, dependency notices and source.tar.gz (engine sources, modifications, build script, package manifest and installed engine dependency distributions). The app links to notices and downloadable source, and the new laboratory does likewise. A user may rebuild or replace the module with a compatible modified version without rebuilding the React application.

Relevant provisions are LGPLv3 sections 4 and 5, particularly notice and license copies, restrictions on reverse engineering for debugging library modifications, and the option of a suitable shared-library mechanism or alternative relinking provisions. Preserve the replaceable module boundary and matching corresponding source for each published version; avoid signing/integrity enforcement, restrictive license terms or packaging that prevents use of a compatible modified library. Retain contributor attribution and modification notices. If distributing a combined binary or a packaged desktop version, verify that the replacement/relinking mechanism and applicable installation information remain available. The license text is in vendor/mapgenerator/COPYING.LESSER and the accompanying GPLv3 text in COPYING. This design is intended to support LGPL compliance; its legal sufficiency for a particular distribution has not been independently certified.

## External 2026 research

3DScenePlatform declares GPL-3.0, distinct from the LGPL engine. The external-source benchmark remains a separate proposed research run, with no copied, translated, vendored or integrated GPL implementation here. Review dataset/model terms independently of source licensing. Any future direct incorporation or distribution of GPL-derived code requires a separate licensing decision and compatibility review. The current project license was not changed.

## Remaining review points

Before a public release, choose an explicit license for original CHUGGA code if desired, confirm rights to any future assets and datasets, inspect the exact distribution for notices and the matching engine source, and verify the documented replacement steps on the distribution platform. This inventory does not assert that all usage scenarios or future dependencies have been legally cleared.

## Local park lab update

The user authorized testing GPL engines as-is locally and deferred licensing decisions until before publishing. The rebuilt lab launches the original Green Spaces, PlaceMaker and ParkManager separately from temporary checkouts at pinned revisions, with independently written input/output adapters. This supersedes the earlier proposed-only external benchmark status. No upstream GPL source is committed in CHUGGA and no overall license has changed. Review GPL obligations, third-party model and asset terms, and distribution strategy before any push or release containing the integration.
