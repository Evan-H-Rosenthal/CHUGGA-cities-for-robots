# City generation baseline v1

The reference describes the default Road Corridor Conflicts checkpoint at 1,000 × 750 m.
The two full runs use seeds 2869955579 and 540810844. The other three end after
the street preview. Every case also runs the provisional road export once.
For full runs the export is requested after clearance, using the retained streets.
Keep this order for comparisons. The client can export roads at any later stage.

## Replay on Windows

Use a clean checkout with Node 22.14.0 and the checked-in dependency lock.
Install dependencies with `npm ci` in a new checkout. From the project root in PowerShell:

```powershell
$runName = 'review-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$pin = Get-Content docs/baseline-v1.json -Raw | ConvertFrom-Json
foreach ($seed in $pin.cases.PSObject.Properties.Name) {
    node scripts/baseline/pin-baseline.mjs $seed $runName
    if ($LASTEXITCODE) { throw "Generation failed for $seed" }
}
node scripts/baseline/check-baseline.mjs docs/baseline-v1.json "Workspace/baselines/$runName"
```

The runner starts a new process per city and uses the current application defaults
and explicit checkpoint options. The checker rejects settings drift. If defaults
change intentionally, use the recorded inputs to create a compatibility case
before interpreting the geometry difference. Use the original source revision
and matching engine hash to reconstruct the original run. The runner was added
after the generator revision and is identified separately by its hash.

The small JSON pin records shared provenance, resolved stage inputs and SHA-256
hashes of uncompressed JSON. The complete local files are in
`Workspace/baselines/{first,repeat}/<seed>/`. Each folder contains its own engine,
manifest, stage snapshots and road data. Existing seed folders are protected
against overwrite. A missing completion marker indicates an interrupted run.
Earlier exports remain historical examples with varying settings. [Local run policy](TASK-004.md#local-evidence)
keeps new bulk files out of Git. Existing tracked evidence, including the [TASK-002 replay](reports/TASK-002.md), stays in history.

The checker decompresses and hashes every snapshot. It requires identical
settings, platform, Node version, dependency lock and output hashes. A changed
source revision, runner or engine is reported separately when comparing to
the pin. A byte mismatch can include property ordering or diagnostic metadata.
Inspect the first differing stage before classifying a regression. The routing
snapshot describes provisional lane connectivity. The access snapshot includes
final robot components, entrances, buildings, crossings and validation.
Matching output preserves existing defects too.

Both recordings of seed 540810844 logged a segment with fewer than two nodes
while generating parcels. The native graph builder skips linking neighbors for
that segment. Preserve this case for investigation. The log alone does not
establish which generated parcel, if any, is affected.

Final validation recorded the following review cases. Counts describe flags,
and several flags can have the same underlying cause.

| Seed | Crossings with insufficient clearance | Disconnected park entrances | Park entrances with insufficient clearance | Parks without paths |
| --- | ---: | ---: | ---: | ---: |
| 2869955579 | 4 | 4 | 1 | 0 |
| 540810844 | 12 | 5 | 0 | 1 |

To verify the two local recording runs against each other:

```powershell
node scripts/baseline/check-baseline.mjs Workspace/baselines/first Workspace/baselines/repeat
```

Run times are stored separately. The original recordings ran concurrently.
Use sequential runs for speed comparisons. The Node runner invokes the stage
functions directly and omits browser painting, worker messages, persistent
diagnostic storage and rendering exported graphics.
