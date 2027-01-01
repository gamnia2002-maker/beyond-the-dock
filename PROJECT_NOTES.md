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

## Phase 2: core interaction, container-damage linkage, EIR, scoring and persistence

**Status.** Verified locally on `feat/v0.4-industrial`. Not pushed, no PR, not merged, not deployed. Phase 3 has not started.

* **Routing & Quota.** Codex (`gpt-6.3-astra medium`) frozen at **88,383** non-cached tokens for Phase 2 (**111,913 / 180,000** v0.4 cumulative). Under approved Option A (Gary 2027-01-01 15:38), production wiring, the three spec decisions, E2E walkthrough and 12 acceptance screenshots were implemented directly; Claude Code (`Opus 5.6 high`, session `4a581a0c-d5f7-4fe2-9660-897e402bf69d`) completed both the core logic review (+5% 5h) and the UI polish pass (+7% 5h across the 16:00 UTC+8 reset: 18% to 22% pre-reset, 0% to 3% post-reset), bringing Phase 2 Claude usage to **12%** (**12% / 30%** v0.4 cumulative; 7-day 2% to 3%, resets 2027-01-07 23:00 UTC+8).
* **Standard Rapier WASM & Physics.** Switched to standard `@dimforge/rapier3d` with `vite-plugin-wasm`, emitting `rapier_wasm3d_bg.wasm` as a separate 3,082.10 kB asset (1,176.71 kB gzip, under 2 MiB) with `base: './'` support and safe static fallback. `src/physics/cartonPhysics.ts` drives 60 Hz carton rigid bodies (16 to 32 cartons), heavy (>25 kg) and unstable-stack rejection, 65% carry speed via `FirstPerson.speedMultiplier`, placement preview, HOLD full-AABB stability & aisle clearance, and mid-carry snapshot/restore.
* **Production Wiring.**
  * `src/world/v04Cartons.ts`: pooled 3D interactive carton layer, HOLD/ACCEPTED zone markings, placement preview ghost, and crosshair raycast targeting (reuses shared geometries/materials so 20-swap pool tests stay green).
  * `src/gameplay/v04Session.ts`: wires `v04Generator`, `CartonPhysics`, `eirManager`, `v04Scoring`, pre-door exterior inspection, severe structural safety-stop, wide/close/label/indicator shot judging, suspected-damage marks, and `btdk.shift.2` persistence (clean migration from v0.3 saves).
  * `src/ui/eirPanel.ts`, `src/ui/hud.ts`, `src/ui/i18n.ts`, `src/styles.css`: 3-column collapsible EIR workbench (desktop up to 1020px; iPhone landscape 3-tab layout), 0.4s hold-to-grab SVG ring, place & suspected-mark controls, safety-stop banner, shot-judge feedback pill, and v0.4 100-point settlement breakdown with progress bars, recovery-consequence & coincidental-water explanations, and spatial disclaimer.
* **Three Spec Decisions Applied.** (1) Driver `unavailable` requires reason, recorded time, supervisor notification and valid substitute photos for zero deduction; (2) EIR timely 1 point depends only on pre-release notation, never double-deducting pending driver confirmation; (3) Coincidental water damage is preserved at low frequency with an explicit settlement explanation of why the water stain position does not align with the leak source.
* **Tests & Builds.** `npm test` passed **84/84** (existing 62 + 22 new in `tests/v04-phase2-core.test.ts`); `npm run test:e2e` passed **23/23** (existing 21 + 2 new in `tests/v04-phase2.e2e.spec.mjs` covering full truck walkthrough on iPhone 844x390 and desktop 1440x900); `npm run build` and `npm run build:lab` both passed.
* **FPS Note (Software GL).** Headless Chromium SwiftShader software GL measured ~1 FPS on the full PBR dock scene at both 844x390 and 1440x900 (versus 46 to 60 FPS on Phase 1's bare physics lab without PBR lights/shadows/postprocessing). Real iPhone Safari testing is still required to verify the 30+ FPS target on hardware GPU.
* **Acceptance Shots.** 12 unedited screenshots saved in `v04-p2-verify/shots/` (01-carry, 02-shot-judge, 03-hold-area, 04-eir-columns, 05-driver-refusal, 06-settlement at 844x390 and 1440x900).
* **Preview Artifact.** Full production game build at `/workspace/beyond-the-dock/dist/` (and standalone lab at `/workspace/beyond-the-dock/dist-lab/`), ready for 夥計 to publish to `gamnia2002-maker/beyond-the-dock-lab`.

## Phase 3: high-tech factory receiving dock, baked indirect lighting, event-driven dust and night variant

**Status.** Verified locally on `feat/v0.4-industrial`. Not pushed, no PR, not merged, not deployed.

* **Routing & Quota.**
  * Codex (`gpt-6.3-astra medium`): **23,146 / 45,000** non-cached tokens for Phase 3 (input 144,130; cached 127,861; output 6,877). v0.4 cumulative: **135,059 / 180,000**.
  * Claude Code (`Opus 5.6 high`, new session `0bc6a69b-f2d2-42ce-aa4b-a63f39d41ef7`): Slice 1 (factory campus) 5h 3% to 13% (+10%); Slice 2 (lighting mixer, dust, adaptive quality, settings) 5h 13% to 16% (+3%). Phase 3 total: **13% / 18%** (7-day 3% to 4%, resets 2027-01-07 23:00 UTC+8; 5h resets 2027-01-01 21:00 UTC+8). v0.4 cumulative: **25% / 30%**.
* **Factory Receiving Dock (`src/world/models/factory-campus.ts`, `src/world/models/dock-world.ts`).** Replaced the outdoor container yard and cranes with a clean, orderly high-tech manufacturing campus receiving hall: steel portal columns, insulated metal wall panels, ceiling MEP ducts and LED high-bay fixtures, glossy epoxy floor with subtle tire-scuff wear, recessed steel diamond-plate dock leveler, rubber dock bumpers, slatted overhead roller shutter door, yellow/black safety bollards, separated pedestrian walkway with guardrails and vehicle lane markings, inspection workbench, controlled cleanroom exterior buffer vestibule with access status light, and six bilingual zh-TW/EN signboards (no real company names or logos). All existing entity IDs, pallet positions, collision proxies and 20-swap pool invariants remain intact.
* **Baked Indirect Light & Runtime Mixer (`scripts/bake-lightmaps.mjs`, `src/world/lighting/bakedLightData.ts`, `src/world/lighting/indirectMixer.ts`, `src/world/lighting/dock-lighting.ts`).** ThreeRT-inspired build-time bake splitting indirect irradiance across five light groups (`sky`, `sun`, `bayLights`, `inspectionLights`, `bufferLights`, 11.6 KB baked data) mixed in-place at runtime onto reusable 16x16 lightmap DataTextures (`channel = 1`) and vertex colors. Supports instant `day`, `overcast` and `night` presets in Settings and `window.__dockDebug.setLightingPreset`.
* **Adaptive Quality & Exposure (`src/rendering/adaptiveQuality.ts`, `src/rendering/renderer.ts`).** Tunes only `dpr`, `shadowMapSize` and `particleRatio` on slow frames (never sacrificing physics, shadows or core atmosphere); restrained clamped auto-exposure stays within [0.82, 1.18].
* **Event-Driven Dust (`src/world/effects/factoryDust.ts`).** Bounded pool (360 particles max, zero per-frame allocations) driving ambient light-beam motes, door-opening bursts and forklift-passing bursts.
* **EIR Map Live Edit Fix (`src/ui/eirPanel.ts`).** Clicking a container face on the position map while an existing notation is selected now updates that notation's location live, bumps `documentVersion` and invalidates prior confirmation.
* **Tests & Builds.** `npm test` passed **90/90** (existing 84 + 6 new in `tests/v04-phase3.test.ts`); `npm run test:e2e` passed **25/25** (existing 23 + 2 new in `tests/v04-phase3.e2e.spec.mjs`); `npm run build` and `npm run build:lab` both passed. Main JS chunk delta from Phase 2: 239.49 kB (91.38 kB gzip) to 279.02 kB (105.37 kB gzip), +13.99 kB gzip; Rapier WASM unchanged at 1,176.71 kB gzip.
* **FPS & Screenshots.** Headless Chromium SwiftShader software GL measured 1 to 2 FPS on iPhone 844x390 and 1 FPS on desktop 1440x900 (software GL limitation; physical iPhone Safari test still required for 30+ FPS validation). All 24 unedited acceptance screenshots saved in `v04-p3-verify/shots/`.
* **Preview Artifact.** `/workspace/beyond-the-dock/dist/` rebuilt and ready for 夥計 to publish to `gamnia2002-maker/beyond-the-dock-lab`.

## Phase 3 follow-up: mobile joystick stuck / out of control (urgent, requested by 夥計 ask-sp5be6)

**Status.** Fixed locally on `feat/v0.4-industrial`. Not pushed, no PR, not merged, not deployed.

* **Symptom.** On Gary's iPhone the virtual joystick went out of control and stayed stuck, so the player kept walking after the finger was gone.
* **Root cause.** `joystick()` in `src/controls/freeMovement.ts` only released ownership on `pointerup`, `pointercancel` or `lostpointercapture` delivered to `#stick` with the owning `pointerId`. While `owner` was set, every new `pointerdown` on the stick was ignored. If iOS Safari dropped or redirected the release (system gesture, touch handed to another element, capture lost without an event), the axis stayed non-zero forever and later presses could not take over. Headless Chromium delivers these events reliably, so the existing suite did not catch it. The fixed-step loop clamps its time and reads the axis fresh every tick, so low FPS does not accumulate movement. Nothing covers `#stick` at 844x390 (`touch-action: none` already set).
* **Fix.** Only the owning pointer steers. Window capture-phase `pointerup` / `pointercancel` reset the stick when the owning pointer ends anywhere. The owning finger's `Touch.identifier` is tracked from touch events: `touchend` / `touchcancel` of that finger resets even while other fingers stay down. A later `touchstart` proves the owner is gone when the owner identifier is absent, or when a new touch reuses that identifier (identifiers are never reused while active); then a waiting press on the stick takes over, or a touch elsewhere just releases. `blur`, `pagehide` and `visibilitychange` hidden reset the stick directly. Touch `preventDefault` on the stick blocks Safari gestures. Mouse moving with no button held also resets.
* **Tests.** New `tests/joystick-mobile.e2e.spec.mjs` (8 tests, hasTouch, isMobile, 844x390, CDP touch sequences): nothing covers the stick, joystick plus camera button released in either order, look finger independence, touchcancel, sliding onto the top-right UI, second finger on the stick, hide/blur/pagehide, and a swallowed release recovered by the next touch. New `tests/joystick-reset.test.ts` (5 unit tests).
* **Results.** Vitest 95/95. Playwright 33/33 (previous 25 plus 8 joystick). `npm run build` and `npm run build:lab` pass.
* **Usage.** Claude Code Opus 5.6 high, resumed session `0bc6a69b-f2d2-42ce-aa4b-a63f39d41ef7`, 17:30 to 17:32 UTC+8: 5h 16% to 18%, stopped at the 18% Phase 3 hard stop mid-implementation after writing the E2E file and starting the rewrite. The remaining joystick wiring, the reused identifier recovery and the unit tests were finished by hand. Codex not used (0).
* **Deferred at that point.** Night readability, container wall streaks (shot 07) and the cropped ACCEPTED GOODS sign (shot 02) were addressed in the next round. Before shots are saved in `v04-p3-verify/shots/before/`.

## Phase 3 follow-up: night, container walls, accepted goods sign and opening cartons

All code and test changes in this round were hand-written, as permitted by 夥計. Codex was not used this round (0 tokens); Claude Code was not used (0).

* **Night.** Night sky, fog and ambient light are darker blue, while high-bay and local lights remain active. Base night exposure is 0.62. Auto exposure can only dim the night scene. Day and overcast presets are unchanged.
* **Container wall streaks (07).** Exterior steel corrugation and exterior container stencils leaked into the interior at grazing angles along thin corrugation edges. The stencil material's negative polygon offset increased the white leakage. Dedicated exterior materials discard these exterior shell fragments when the camera is inside the container, while retaining the exterior view and other printed labels.
* **ACCEPTED GOODS (02).** Lowered the hanging sign in `src/world/models/factory-campus.ts` from y 3.5 to y 2.72 so the panorama camera shows the whole sign.
* **Opening cartons.** `buildCartonSpecs` in `src/gameplay/v04Session.ts` placed interactive cartons on the dock at initialization, and the carton layer showed them immediately. Interactive cartons still on a pallet now remain hidden, with their physics bodies disabled and no raycast targeting, until that pallet is unloaded. Carried, staged and isolated cartons remain visible. Changing trucks disposes the previous physics world and reconfigures the pooled meshes for the new truck.
* **Status.** Verified locally on `feat/v0.4-industrial`. Not pushed, no PR, not merged, not deployed.
* **Results.** Vitest 97/97. Playwright 34/34, including new `tests/v04-opening-cartons.e2e.spec.mjs` for a fresh game and the next truck. `npm run build` passed. Not tested on a physical iPhone. Hidden cartons still reserve their logical positions in manual placement checks.

## Phase 3 follow-up: loose cartons after unloading

All code and test changes in this round were hand-written. Codex and Claude Code were not used (usage 0).

* **Cause.** The previous opening fix hid interactive cartons only until their pallet was unloaded. After unloading, `v04Cartons` revealed every carton still `on_pallet` as a separate mesh at the fixed dock layout from `buildCartonSpecs` (about x ±1.55 to 2.07, z 3.2 to 4.76), beside the pallet models that already draw their stacked cartons. Reproduced on `3d6c760`: 27 visible loose cartons after a full unload, all still `on_pallet`.
* **Fix.** A carton stays hidden, with its body disabled, for as long as it is `on_pallet`, including after unloading. Aiming at an unloaded pallet targets a carton still stacked on it (preferring an abnormal hand-carryable carton). Grabbing moves that carton to the top of its pallet before carrying it. Carried, staged and isolated cartons stay visible where the player left them.
* **Save.** Grab, place and mark did not write `btdk.shift.2`, so a reload lost the hand-moved carton. Those actions, plus hiding the page, now save. A saved v0.4 session is restored only when its log shift and truck match the saved truck.
* **Cache.** The live lab `index.html` referenced the same asset hashes as a local build of `3d6c760`, so iOS cache was not the cause. GitHub Pages serves `index.html` with `max-age=600`. Ineffective cache meta tags from the interrupted work were dropped. The build writes `version.json` and reloads once if the loaded page's build id differs.
* **Tests.** New `tests/v04-unload-loose-cartons.e2e.spec.mjs` covers iPhone 844x390 and desktop 1440x900: full unload, one hand-moved carton in HOLD, no other loose carton, reload restore.
