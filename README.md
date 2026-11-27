# kestrel-ridge-flight

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/SimplyMar/kestrel-ridge-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/SimplyMar/kestrel-ridge-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Kestrel Ridge** is an original browser flight game. You fly the Kestrel K-2, a two-seat sport
monoplane, for a small island air service in a low-poly archipelago with mountains, farmland,
villages, a lighthouse and three airstrips. It runs offline from static files: three.js is
vendored, and every sound is synthesised in Web Audio.

![Ridge Run, chase view](screenshots/1-ridge-run.jpg)

## Contracts

You pick work from the Kestrel Air Service dispatch board. Each contract has a client, a fee, a
par time and its own time of day.

| Contract | Client | Goal | Pressure | Sky |
| --- | --- | --- | --- | --- |
| Ridge Run | Marshal Teo Varga, Kestrel Air Rally | 13 gates over the northern saddle and through the twin-peak valley, then a full stop at Kestrel Field | Par 6:30, +10 s for each missed gate | Golden hour |
| Island Mail | Postmistress Ada Lund, Gull Point Post | Carry the mail from Gull Point across the strait to Kestrel Field | 20 L of fuel into a 9 m/s headwind | Sunset |
| Ridge Patrol | Ranger Tomas Brell, Fire Watch | Low passes over four survey masts, then the dirt strip at Pine Hollow, 330 m up | Short unpaved strip, gusts near the slopes | Morning haze |
| Deadstick | Captain Ines Kell, check ride | The engine quits at 560 m over the open sea, nose away from land | No power: glide to any runway | Storm dusk |
| Free Flight | Day off | Explore the islands | None | Clear noon |

In flight, the HUD carries the contract card with a live objective checklist and the clock
against par. Dispatch, the clients and the tower make radio calls as the sortie unfolds.

Every landing is graded on sink rate, centreline offset and touchdown point (Butter, Smooth,
Firm or Hard). Crashes say what happened: wingtip strike, gear collapse, belly landing, flying
into a hillside, ditching, or structural failure from over-g.

The **flight log** closes each sortie with:
- a grade stamp (S to D) and its medal
- stat tiles
- a chart of the approach you actually flew against the 3° glide path
- a ledger of the fee, grade bonus, under-par bonus and repair costs

## Hangar

Credits buy refits, and each refit changes the real flight numbers:

| Refit | Effect |
| --- | --- |
| Long-range tank | +30% fuel |
| Fine-pitch prop | +12% thrust |
| Slotted flaps | More flap lift, so slower approaches |
| Tundra tyres | No damage on grass and dirt |
| Reinforced spar | g limit raised from 6.5 to 8 |
| Airshow smoke | Smoke trail, toggle with T |

## Flying

- Lift follows angle of attack and stalls past about 15°. Drag grows with lift, gear and flaps.
  Propeller thrust fades with speed, and control authority grows with airspeed.
- Auto-trim holds wings-level cruise. In a bank you have to hold the nose up with back pressure.
- Fuel burns with throttle. Damage from hard landings, overspeed and over-g weakens the controls
  and the engine, and trails smoke.
- On final, PAPI lights show the 3° glide path. Runway 09 at Kestrel Field also has approach
  and edge lights.

| Keys | Action |
| --- | --- |
| W / S or ↑ / ↓ | Pitch (S pulls the nose up) |
| A / D or ← / → | Roll |
| Q / E | Rudder (and nose-wheel steering) |
| R / F, Shift / Ctrl, mouse wheel | Throttle |
| X / Z | Flaps down / up |
| G | Gear |
| B or Space | Brakes |
| C | Chase or cockpit view |
| Click the view | Mouse yoke (Esc releases it) |
| P or Esc | Pause |
| M | Sound on / off |
| T | Airshow smoke (after the refit) |

## Run it

```sh
node serve.ts            # then open http://localhost:8080
```

Any static file server works. Open `game/index.html` from its server root. The game makes no
network requests.

## Code layout

- `game/src/main.js`: the game loop that wires everything together.
- `game/src/flight-model.js`: aerodynamics, ground roll, touchdown grading and crash causes.
- `game/src/heightfield.js`, `terrain-mesh.js`, `noise.js`: the archipelago and how it is drawn.
- `game/src/scenery.js`, `sky.js`: runways, PAPI, buildings, trees, villages, lighthouse,
  beacons, sky and clouds.
- `game/src/aircraft-model.js`: the K-2 model with moving controls, gear and propeller.
- `game/src/missions.js`, `rings.js`: the contracts, rally gates and markers.
- `game/src/hangar.js`: credits and refits. `routemap.js`: the dispatch chart.
- `game/src/autopilot.js`, `recorder.js`: an autopilot that flies the real model (for screenshots
  and tests) and the flight recorder behind the approach chart.
- `game/src/hud.js`, `instruments.js`: the HUD, minimap and the backlit panel gauges.
- `game/src/camera-rig.js`, `input.js`, `audio.js`, `effects.js`, `screens.js`: cameras,
  controls, synthesised sound, particles and menus.
- `game/src/shots.js`: the screenshot scenes behind `?shot=ring|approach|title|debrief`. Each
  one lets the autopilot fly the real simulation to the moment shown.
- `main.ts`: the make.fun hand-in program. It copies `game/` and `screenshots/` and writes the
  dossier.
- `tools/`: development aids (headless capture, smoke test, flight-model test, map preview).

## Licence

MIT. See [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
