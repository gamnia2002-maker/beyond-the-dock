# BEYOND THE DOCK v0.1

Gary Chen

This first-person exercise teaches receiving staff when to document cargo and how to preserve a claim on the proof of delivery (POD). It runs in one browser tab. All geometry, maps and labels are generated locally. Only structured inspection records and preferences enter browser storage. No images are uploaded.

## Playing the exercise

1. Photograph the container from Overview. Select Inspect seal and photograph SL-884210 before cutting. Drag the canvas or use WASD or arrow keys to look. A tap on the shutter records the current view and opens the framing guides.
2. Cut the seal, release the rods, then open both doors. Each action locks until its completion callback.
3. Photograph the undisturbed load from Doors. In G02 use Rear bay to frame the hole and water. The flashlight is available in both scenarios.
4. Start unloading. The operator moves to a safe viewpoint until all 12 setdowns complete.
5. Select each pallet ID to count and view it. Photograph P01 in G01 or P09, P10 and P11 in G02. The board lists required evidence, photograph metadata and irreversible events.
6. Review the POD. For G01 select clean. For G02 select qualified and record wet damage. The water damage checkbox supplies an editable reservation. Signing freezes the report. Restart to try again.

The default language is Taiwan Traditional Chinese. Changing language or quality preserves the inspection. Reload resumes an interrupted movement from the start of that action or the current pallet, preserving completed work. A schema version protects saved records.

## Scenarios and scoring

Both cases use BTDK 409281 7, a 40 ft high cube measuring 12.192 × 2.438 × 2.896 m. The deck is at y = 0. The doors face positive z. The rear is toward negative z. Each P01 through P12 footprint is 1.200 × 1.000 m. Two columns of six rows map to opposite staging lanes.

* G01 / 平安到貨 / Normal Arrival has 12 intact, dry pallets and an intact roof.
* G02 / 看不見的破洞：穿孔漏光與水濕 / Invisible Pinhole & Water Ingress has a segmented roof opening over the rear left floor, water and crushed wet cartons on P09, P10 and P11.

| Category | Points | Basis |
| --- | ---: | --- |
| Exterior and seal | 25 | Exterior 10, intact seal 15 |
| Interior and anomalies | 30 | G01 stowage 20 and P01 10. G02 stowage 8, opening 5, water 5 and 4 per affected pallet |
| Tally | 15 | Rounded proportion of unique expected IDs |
| POD | 20 | Decision and written exception match observed conditions |
| Discipline | 10 | Five each for preserving the seal and loaded condition before handling |

The shutter uses camera frustum, distance, angle and the first visible intersection toward each target center. Windows close on the irreversible request. Repeated hits retain an audit record but earn zero additional credit. Reservation validation recognizes common English and Traditional Chinese wet damage phrases. It is a training heuristic.

## Section 07 / Ownership

Stage 1 (Codex) owns contracts, core, scenarios, controls, evidence, gameplay, storage, HUD, entry point and tests. The state machine authorizes requests, deduplicates irreversible events and consumes completion messages. The controller coordinates saves, views and subscribers. The accumulator advances at 60 Hz with a maximum of 12 steps per display frame.

Stage 1 supplies playable implementations in src/world and src/rendering. Stage 2 (Claude Code) owns visual, lighting, rendering and motion upgrades there. Keep src/core and src/gameplay unchanged for presentation work.

* WorldAdapter synchronizes poses from state and exposes the scene, camera, stable entity roots, world bounds, ray blockers, collision proxies, quality and flashlight controls, fixed views and disposal. Keep one world unit equal to one metre. Put visible target meshes under their entity root. Exclude translucent effects from blockers.
* MotionController receives cut, unlock, open or unload. Each fixed step may emit a completion, including the zero-based pallet index after retraction. Motion code never signs, tallies, awards points or edits game state.
* Motion uses kinematic phases, gravity, a damped door hinge and pooled drops. The forklift aligns, inserts, lifts, transports, sets down and retracts. The renderer handles context recovery and viewport changes.

## Stage 2 presentation layer

**Materials.** src/world/materials/procedural-materials.ts paints colour, height and an occlusion, roughness and metalness sheet for each surface, then derives normals. One singleton library serves every world. Call acquire once per world and release once on disposal. The library is freed when no world borrows it again in the same tick. All stencils, seal text, pallet tags and lane numbers share one decal sheet. Parts painted with coat or machine take their pigment from vertex colour.

**Geometry.** src/world/models/geometry.ts provides chamfered slabs, corrugated sheets, ribbed tyres and the Kit, which merges parts by material or repeats an assembly with InstancedMesh. Corrugation phase follows absolute distance, so stencils and the four G02 roof panels line up with their neighbours. The roof opening is a real gap through both skins. The jagged rim and the invisible hole marker stay outside the blockers.

**Lighting.** The renderer builds a procedural PMREM environment on first draw and again after context loss. The enclose shader hook reduces sky and environment light with depth inside the container. Direct lights are unaffected. The central canopy bays cast no panel shadow, so sunlight reaches the open doors.

**G02 effects.** The shaft, dust, drops, glare and film never intercept evidence rays. A spotlight and a bounce light follow the shaft. The puddle traces its reflection analytically against the walls, ceiling, opening and carton faces, with no second scene pass. Its first plane is the water evidence target and must stay centred below the opening.

**Motion.** The doors use a critically damped hinge that ends at exactly 135 degrees within 1.7 seconds. The seal bounces once and lies flat. Lift, back tilt, oil cushion and sway move the forks and load together. Tyres turn by distance travelled. The flashlight follows the view through a damped wrist spring on simulation time and snaps on viewpoint cuts and fixed views. Forklift phase durations are unchanged.

## Gary's Three Permanent 3D Rules

1. Preserve dimensioned geometry, collision and fixed-step simulation at every quality.
2. Keep shadows, the flashlight and all critical G02 cues visible at every quality, including the aperture, beam, water, drips and ripples.
3. Scale only pixel ratio cap, shadow texture resolution and secondary particle ratio. Never change rules or scoring.

| Profile | DPR cap | Shadow edge | Secondary ratio |
| --- | ---: | ---: | ---: |
| low | 1.0 | 1024 | 0.4 |
| medium | 1.5 | 2048 | 0.6 |
| high | 2.0 | 2048 | 1.0 |

## Fixed views and automation

Use window.__dockDebug.setPreset with an ID below. It creates an isolated, paused view, renders immediately and returns pose metadata. Reload to recover the saved run or use loadScenario to start a new one.

| ID | Scene |
| --- | --- |
| S01 | G01 three-quarter dock overview on arrival |
| S02 | G01 intact seal, rods and door hardware |
| S03 | G01 both leaves held at 45 degrees |
| S04 | G02 rear opening, light shaft and floor patch |
| S05 | G01 raised pallet at the threshold during transport |
| S06 | G02 wet cartons and water with flashlight and viewfinder |

The hook also provides getState, loadScenario, setLanguage, setQuality, navigate, stepSim (seconds), performAction, triggerCapture, signPod and resetGame. Ordered actions are inspect, cut, unlock, open, unload, individual pallet IDs and pod. Additional actions are camera and flashlight. Use signPod({type:'clean'}) or signPod({type:'qualified',note:'Wet cartons P09, P10, P11'}).

## Verification and Stage 2 handoff

* Run npm run dev to play locally. Run npx vitest run and npm run build for unit checks and the production build.
* External acceptance runs npm run test:e2e after building. It checks both cases at 1440 × 900 and 390 × 844 and writes each fixed view to the test output directory.
* Preserve the six camera compositions, stable evidence IDs, aperture clearance and contact heights when replacing meshes. Keep labels readable and align the lamp, mast, piston and fork pivots.
* Verify all quality levels and context restoration on target devices. Review screenshots for shadows, sightlines, wet reflections, wrap sheen, wheel contact and HUD clearance.
* Recheck insertion before lift, slot contact before release, door sweep bounds and saved progress during unloading. Run both suites again after presentation changes.
