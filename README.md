# kestrel-ridge-flight

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/SimplyMar/kestrel-ridge-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/SimplyMar/kestrel-ridge-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Kestrel Ridge** is an original browser flight game. You fly the Kestrel K-2, a two-seat sport
monoplane, for a small island air service in a low-poly archipelago with mountains, farmland,
villages, a lighthouse and three airstrips. It runs offline from static files: three.js is
vendored, and every sound is synthesised in Web Audio.

![Ridge Run, chase view](screenshots/1-ridge-run.jpg)

## Missions

| Mission | Goal | Pressure |
| --- | --- | --- |
| Ridge Run | 13 rings over the northern saddle and through the twin-peak valley, then land back at Kestrel Field | Clock, plus 10 s for each missed ring |
| Island Mail | Carry the mail from Gull Point across the strait to Kestrel Field | 20 L of fuel into a 9 m/s headwind |
| Ridge Patrol | Overfly four survey beacons, then land on the dirt strip at Pine Hollow, 330 m up in the hills | Short unpaved strip, gusts near the slopes |
| Deadstick | The engine quits at 560 m over the open sea | No power: glide to any runway |
| Free Flight | Explore | None |

Every landing is graded on sink rate, centreline offset and touchdown point (Butter, Smooth,
Firm or Hard). Crashes say what happened: wingtip strike, gear collapse, belly landing, flying
into a hillside, ditching, or structural failure from over-g. Scores earn gold, silver or bronze,
and your best score for each mission is kept.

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
- `game/src/missions.js`, `rings.js`: the missions, ring courses and markers.
- `game/src/hud.js`, `instruments.js`: the HUD, minimap and the backlit panel gauges.
- `game/src/camera-rig.js`, `input.js`, `audio.js`, `effects.js`, `screens.js`: cameras,
  controls, synthesised sound, particles and menus.
- `game/src/shots.js`: the screenshot scenes behind `?shot=ring|approach|title|debrief`.
- `main.ts`: the make.fun hand-in program. It copies `game/` and `screenshots/` and writes the
  dossier.
- `tools/`: development aids (headless capture, smoke test, flight-model test, map preview).

## Licence

MIT. See [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
