# BEYOND THE DOCK v0.3 / Immersive Experience Edition

## Stage A handoff

The first shift starts with a single light water damage case on P09. Its tutorial-only identifier is water_wet. The original nine incident types and weights are unchanged. Skipping hides the guide for this truck. The truck still counts toward processed when signed. Official averages and streaks exclude tutorial cases. Restarting the tutorial from an official shift saves the current truck and restores it after the replay is skipped, ended or released.

The archive still uses dock-shifts. Each new JPEG uses shift ID / truck index / photo / photo ID. Existing photos keep their numeric storage keys. The album reads the original captures. The score card uses the official average or a labelled tutorial result before the first official settlement. Valid evidence counts photos earning new points. Older v0.2 snapshots have no historical peak streak, so the initial best is the saved current streak.

* Loading logic is in src/core/loadingTracker.ts and src/main.ts. The single scene renderer owns shader compilation and the pooled warm-up. The local loading background comes from the v0.2 S02 canvas.
* Presentation lives in src/ui/loadingScreen.ts, src/ui/hud.ts, src/ui/photoAlbum.ts and src/styles.css. The audio mix is in src/audio/siteAudio.ts. The PNG layout and local sharing are in src/export/scoreCard.ts.
* The preferences use btdk.tutorial.1, btdk.audio.1 and btdk.home.1. The active snapshot keeps btdk.shift.2.
* Build with npm run build, run npm test and run npx playwright test. The v0.3 browser suite writes the 19 acceptance files under v03-verify/shots. Preview progress is isolated from real startup. Use window.__dockDebug.setLoadingPreview({progress:35,elapsedMs:0,language:'zh-TW'}) and dismissLoading() for inspection.
* Browser emulation covers layout and lifecycle. Measure sustained frame rate, safe areas, transitions and the sound mix on a physical iPhone before release.

## Stage B presentation

**Status.** Verified locally after Stage B. npm run build passed. Vitest passed 51/51 (existing 34, Stage A 13, Stage B polish 4). Playwright passed 21/21 (existing 14, Stage A v0.3 suite 4, Stage B polish 3). The existing 48 remain green. The 19 acceptance PNGs in v03-verify/shots were retaken after the polish, including a fresh 1600x1000 score-card.png. The portrait dismiss check now waits until the rotate overlay is visible before measuring the control. Physical iPhone frame rate, safe areas and the sound mix still need a device check. Released 2026-12-29 via PR #3 (merge e0a392f), live at https://gamnia2002-maker.github.io/beyond-the-dock/. Usage: Codex 218,408 non-cached tokens (over the 150k stop-loss, reported to Gary, who then approved Claude Code polish only), Claude Code +7% of the 5-hour quota.

* **Loading.** The photo is shifted 21 percent to the right in CSS so its stencilled weights clear the title. The left edge stays in solid #101923, which hides the seam. A full width scale carries the progress. Its ticks come from the real stage weights in loadingTracker, so a tick turns orange only when that work is finished. Fill and marker move by transform for 200 ms because startup work can hold the main thread. The chosen language leads and the other follows in a smaller line. Recovery opens above the scale and does not move it.
* **Tutorial.** The card has a step count, a short title, the instruction and six segments. Only the skip control takes input. The spotlight is a pseudo element ring on the one relevant control. It breathes three times and then holds.
* **Portrait.** The dismiss icon is 14 px with a line of about 1.1 px in muted grey. Its tap area stays 44 px. The old rule #rotate svg also styled this icon, which made it large and orange. The rule now applies only to the phone illustration.
* **Score card.** The canvas uses only fillRect and fillText, which matches the unit test context. The position of / 100 comes from Arial digit widths, so a different font needs new values. Orange marks the series line, the score and any category with a recorded miss.
* **Audio.** Cues are mostly filtered noise with small pitch movement. Distance uses an inverse model with a reference radius for the cab, tail alarm, forklift and drips. The diesel passes through a filter that closes with distance. The volume slider is tapered, while the stored value is unchanged. The bank still has eight oscillators and one noise loop. Levels were set by calculation and need a listening pass on a phone speaker and headphones.

Pitfalls: #loading b must stay unique because the browser suite selects it. The wait control must stay the first button in the recovery block. ID selectors on #loading and #rotate outrank class rules. Loading previews disable motion, so check transitions during a real start.

New checks are in tests/v03-polish.test.ts and tests/v03-polish.e2e.spec.mjs. They cover layout overlap in both languages, the dismiss control, distance attenuation and score card bounds.

The v0.4 investigation letter was not built. Only the stable shift, truck, event and photo IDs are in place for it.

# BEYOND THE DOCK v0.2 / Continuous Shift Edition

Gary Chen

## Round 1 and 2

The default session starts with an unknown load. Walk using WASD or the left stick. Drag on the right to aim. C saves the current camera image, F switches the light, Tab opens the clipboard and Esc pauses. The right apron steps lead outside. In portrait or while the tab is hidden the fixed clock stops and input ownership clears.

Photograph the exterior, approach the seal, compare its number with the manifest and record it before cutting. Use E for the available action. After unlocking, stand two metres back and face the doors. Record the original load before unloading. Photograph defects in context and close up. Return to the door approach to start the forklift. Walk along the staging lanes and aim at each label to tally. Record P01 and any affected labels. For shortages photograph the empty container and enter the actual count.

Open the board to complete POD and any applicable EIR. Enter affected IDs separated by commas. A signed receipt settles once. Review the report, confirm clearance and release, or end the shift. An eight second exit precedes an eight second reverse approach. The clipboard retains access to the preceding record. Settings allow a shift to end early.

The current session and counters share one local snapshot under btdk.shift.2. The dock-shifts IndexedDB archive stores truck snapshots and JPEGs under shift / truck / photo keys. A storage warning means that some evidence may only be in memory. Keep the tab open. No automatic pruning or upload occurs.

## Contracts for Round 3

* src/core/incidentGenerator.ts owns deterministic cases. Version 1 uses a permutation per block of 100 seeds for 18 / 45 / 27 / 10. The supplied weights are training weights. Generated loads use 0.78 m wide pallets centred at ±0.715 m for a 0.65 m aisle. G01 and G02 retain the earlier layout.
* src/core/incidentRules.ts maps evidence and structured exceptions. Scoring allocates 25 exterior, 30 interior, 15 tally, 10 procedure and 20 receipts. For an equipment handover the last 20 split into 12 POD and 8 EIR. Equipment observations on POD are optional. Count, seal and affected IDs must match. The streak requires at least 90 and no critical miss.
* src/world/resourcePool.ts owns both skins, dry and wet variants, decal refresh and the rig. ResourcePool.reset changes active slots and entity bindings. Keep inactive parts attached for disposal. The renderer warms the variants on its first draw.
* src/world/damageVariants.ts exposes damageVariants(...).configure, side, gasket, tear and beam. Keep evidence markers and ray exclusions aligned with any new details. src/world/effects/g02-effects.ts independently enables the roof shaft and water.
* src/world/truckMotion.ts exports truckPose, wheelRadius and tractor(...).apply. The fifth wheel is the cab pivot. Signed arc length drives roll. Tail, reverse, brake, settle and vibration values are independent of the workflow. DockWorld.travel applies these poses. TruckAudio supplies local gesture-armed sound.
* src/ui/hud.ts binds actions. src/styles.css owns presentation. The original scenarios and setPreset compositions remain available for comparison.

## Round 3 presentation

* **Anomalies.** src/world/damageVariants.ts builds every defect once and keeps it attached to the scene. configure only toggles visibility, moves pooled parts between loads and rewrites existing vertex buffers, so an exchange allocates nothing. Openings have a closed torn section with real thickness. The crushed corner replaces one merged carton with a subdivided shell, board liner, flaps, contents and film. The shift strains and snaps banding. The damaged bolt and split barrel swap with the intact parts inside the same seal groups. The side rust mesh must stay the first child because it is the evidence target.
* **Rays.** Beams, dust, glare, stains, puddles, film shreds and lamp bloom have an empty raycast. New translucent parts need the same treatment.
* **Materials.** The weather hook adds stains and grime in object space, continuous across parts. Each hook must stay a separate named function because the renderer keys its program cache on the hook source. Wet board uses capillary and the cab uses roadwear.
* **Tractor.** Origin is the fifth wheel. The cab group yaws, its inner group pitches and shakes on springs, and the front knuckles steer. Both drive axles moved from the trailer to the tractor. Steer and articulation stay below the angle where the drive guards would meet the trailer rails.
* **Motion.** truckPose still covers 22 m in each eight second phase with the same signed roll. Departure has a 0.6 s engine start, a 2.2 s launch and a cruise. Arrival launches, cruises, brakes from 5 s and stops at 7.8 s. One shadowless point light follows the rear lamps and stays in the light count at zero intensity, which avoids shader recompiles.
* **Exchange.** Container identity changes at 22 m while the yard is visible. A bidirectional terminal carrier crosses at z = -6.5 and is centred at that instant, so its load covers the change from the permitted standing area.
* **HUD.** Selectors, data-id values and handlers are unchanged. The header gained a streak pill and the shutter is the only round key. Backdrop blur is used only on the dialog, where play is paused.

## Acceptance hooks

Use window.__dockDebug.setFixedView with S01 overview, S02 hardware, S03 interior, S04 aperture, S05 water, S06 shifted and crushed cartons, S07 forklift, S08 departure, S09 reverse docking or S10 debrief. setEvidenceView provides seal_mismatch, shortage and side_perforation. loadSeed opens a reproducible debug load. getPlayer, getShiftState, triggerTruckSwap, getResourcePoolStats and getRendererMemory support inspection. Debug fixtures do not replace the saved procedural shift.

Vitest covers 10,000 seeds, physical evidence, motion, storage, reload and pooled object identity. The browser suite targets 844 × 390 and 1440 × 900. ## Round 4 acceptance

* Status: v0.2 released 2026-12-28 via PR #2 (main 63d7648).
* Vitest: 34/34 passed across 5 files. npm run build: 0 errors. Bundles: index HTML 0.67 kB, index CSS 8.98 kB, index JS 153.69 kB, scene JS 520.29 kB.
* Playwright: 14/14 passed, 0 failed, in one uninterrupted pass of 15.5 minutes with 1 worker, covering desktop 1440 × 900 and iPhone landscape 844 × 390.
* Screenshots: 20 unedited acceptance captures, S01 to S10 on desktop 1440 × 900 at 1x and iPhone landscape 844 × 390 at 2x (1688 × 780 pixels), kept outside git in v02-verify/shots.
* Still external: GPU memory readings on real hardware, device frame rate and the 30 minute Safari run.

## Archived v0.1 reference

The following describes the original exercise and its regression fixtures. The v0.2 instructions above supersede its default controls, persistence and layout.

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

## v0.4 Phase 1: physics feasibility and data contract

**Status.** Local only on `feat/v0.4-industrial`, branched from `main` `e2fc7ad`. Not pushed, no PR, not deployed. Phase 2 has not started.

* **Standalone lab.** `physics-lab.html` and `src/physics-lab/` (`simulation.ts` has no DOM and is unit tested; `scene.ts` renders; `main.ts` wires input). Built with `npm run build:lab` (config `vite.physics-lab.config.ts`, output `dist-lab/`, gitignored). The production entry never imports the lab or Rapier, and `npm run build` output is byte-identical to `main` `e2fc7ad`.
* **Engine.** `@dimforge/rapier3d-compat` 0.21.0 (devDependency, WASM inlined as base64), loaded by dynamic import only from the lab. Fixed 60 Hz step through the existing `FixedStep`. Dynamic cuboid cartons, rotation locked, sleeping on. 16 to 32 cartons via `?cartons=N` or the selector.
* **Carry.** Grab turns the carton into a kinematic position-based body. It lifts above the stack (carry height 1.95 m) and follows a point 0.75 m in front of the player, moved by axis-separated shape casts so it cannot pass through cartons, the pallet or walls. Walking 2.35 m/s, carrying 65 percent (1.5275 m/s). Placement preview raycasts down to the support and turns red when blocked or out of reach; placing is refused while the preview is invalid. Yellow HOLD area on the right.
* **Fallback.** `?physics=fail`, a real init error or a 10 s timeout leaves the lab rendered with static cartons and a bilingual notice. No crash, carrying disabled.
* **Debug API.** `window.__physicsLab`: ready, mode, cartonCount, stepCount, fixedDt, getCartons, setCartonCount, setPlayer, setInput, targetCarton, grab, drop, getHeld, getPreview, impulse, sleepingCount, runSteps, memory.
* **Data contract.** `src/contracts/v04EventLog.ts`: `RecordLink` (shiftId, truckIndex, truckId TRUCK-00N, seed, generatorVersion, recordedAt, simTime, sequence), `ContainerDamageRecord`, `CartonRecord`, `EvidenceRecord`, `IncidentLink`, `PlayerLinkAssessment`, `EirNotation`, `EirDocument`, `V04EventLog`, `validateEventLog`, `reviseEirNotation`. IDs follow v0.3: photoId `shiftId-truckIndex-pN`, eventId `shiftId-truckIndex-eN`, storage key `shiftId/truckIndex/photo/photoId`; new `cd`, `i`, `eir` suffixes and carton keys `shiftId-truckIndex-CTN-NNN`. Container local axes: origin floor centre, +x right side, +y up, +z toward doors. Reserved for v0.5.
* **Tests.** `tests/v04-phase1.test.ts` adds 11 Vitest cases (5 contract, 6 physics). Vitest 62/62, Playwright 21/21.
* **Measured (headless Chromium, SwiftShader software GL, not a real device).** Lab chunk 507,151 B (gzip 129,039 B); Rapier chunk 4,336,685 B (gzip 1,652,395 B), above the 2 MiB compressed target in the spec. JS heap about 16 to 18 MB. Desktop 1440x900 about 15 to 20 FPS because of software GL at that resolution; iPhone 844x390 emulation about 46 to 60 FPS. Real iPhone testing is still required before choosing the engine.
* **Preview.** Not published. See the Phase 1 report for the prepared preview commands.

## Phase 2: core physics, generation, EIR and scoring (checkpoint pause before stop-loss)

**Status.** Local only on `feat/v0.4-industrial`. Paused cleanly before crossing the Phase 2 budget caps (Codex at 88,383 / 105,000 non-cached tokens; Claude Code at +5% / 6% of the 5-hour window). Not pushed, no PR, not merged, not deployed.

* **Standard Rapier WASM swap.** Switched to standard `@dimforge/rapier3d` with `vite-plugin-wasm` (native ES2022 top-level await in production builds; `vite-plugin-top-level-await` in dev) preserving `base: './'`. Both `npm run build` and `npm run build:lab` emit `rapier_wasm3d_bg.wasm` as a separate 3,082.10 kB asset (1,176.71 kB gzip, under the 2 MiB budget) with dynamic import and safe static fallback.
* **Production physics module.** `src/physics/cartonPhysics.ts`: DOM-free 60 Hz carton physics manager supporting 16 to 32 dynamic cartons, heavy (>25 kg) and unstable-stack grab rejection, 65 percent carry speed, axis-separated placement preview, HOLD full-AABB stability and aisle-clearance validation, mid-carry snapshot/restore, and clean dispose.
* **Two-layer generator.** `src/core/v04Generator.ts`: deterministic seeded generator preserving the exact 18/45/27/10 arrival distribution, implementing all seven conditional container-to-cargo linkage rates (65/50/45/40/75/65/70 percent), generating all three non-obvious categories (damaged container + intact cargo, normal container + damaged cargo, unrelated coincident), severe structural safety-stop flags, 12 pallet positions, 16 to 32 individual cartons, and valid `V04EventLog` initialization.
* **EIR manager.** `src/core/eirManager.ts`: multi-notation CRUD, current-truck photo validation, version bump and confirmation invalidation on any edit/add/remove, driver confirmation / refusal / unavailable handling with substitute evidence validation, incomplete-EIR warning, and hard release block on unsafe conditions.
* **v0.4 100-point scoring.** `src/gameplay/v04Scoring.ts`: 15/25/10/10/15/10/10/5 rubric with addendum C2/C3 sub-items, normal-arrival normalization to 100, zero deduction for driver refusal when substitute actions are completed, no double-deduction, `scoringVersion: 'v0.4'`, cautious recovery-consequence debrief cards, and explicit position-match disclaimer.
* **Claude Code second-opinion review (Opus 5.6 high, +5% 5h / +1% 7d).** Found and fixed six bugs across `cartonPhysics.ts` (false drop detection on normal placement; floating carton after fallback mid-carry restore), `eirManager.ts` (version bump on add; substitute photo validation on refusal), and `v04Scoring.ts` (false EIR warning on undamaged container; POD equipment notation compatibility), and added 17 unit tests in `tests/v04-phase2-core.test.ts` (including a 10,000-seed distribution check and 500-seed perfect-playthrough checks).
* **Tests & builds.** `npm test` passed 79/79 (existing 62 + 17 new); `npm run test:e2e` passed 21/21; `npm run build` and `npm run build:lab` both passed.
* **Remaining for Phase 2 completion (paused awaiting budget/routing decision).** Wiring `cartonPhysics`, `v04Generator`, `eirManager`, and `v04Scoring` into `shiftGame.ts`, `dock-world.ts`, `world-adapter-impl.ts`, `hud.ts`, `eirPanel.ts`, `i18n.ts`, `styles.css`, `scoreCard.ts`; full E2E truck walkthrough; 12 acceptance screenshots at 844x390 and 1440x900; iPhone emulation FPS comparison; and Claude Code visual polish of EIR and carry UI.

## Phase 2 scoring clarification (2027-01-01)

Following the decisions communicated to Gary while Phase 2 awaited his budget choice:

* An unavailable driver, like a driver who refuses to sign, requires a reason, supervisor notification and substitute evidence. This was already implemented.
* The EIR point for recording before release depends on when the notation was recorded. Driver confirmation is scored separately, so missing confirmation no longer deducts 3 points.
* Coincidental independent cargo damage remains. The settlement debrief explains these cases.
* Unit tests: 81/81 passed; production build passed. These changes are local only. Integration into the game remains paused pending Gary's budget decision on Phase 2.
