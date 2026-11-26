// The Kestrel K-2 as a 3D model: a lathed fuselage, tapered low wings with working ailerons and
// flaps, a tail with moving elevator and rudder, a spinning propeller, a glass canopy with its
// pilot, retracting gear, navigation lights and a ground shadow. `update` poses it from the
// flight state every frame. Forward is -Z, up is +Y, the right wing is +X.
import * as THREE from '../vendor/three.module.min.js';

const LIVERY = {
  body: 0xf3ead6,
  stripe: 0xee6a26,
  trim: 0x22385c,
  metal: 0x9aa3ab,
  tyre: 0x222222,
};

const material = (colour, extra = {}) => new THREE.MeshLambertMaterial({ color: colour, flatShading: true, ...extra });

/**
 * A tapered, swept, dihedral panel (wing half, stabiliser or fin) as an eight-corner box.
 * It starts at the origin and extends `span` along +X (or +Y when `vertical`).
 */
function taperedPanel(span, rootChord, tipChord, thickness, sweep = 0, dihedral = 0, vertical = false) {
  const t = thickness / 2;
  const tipThickness = t * 0.6;
  const rise = Math.tan(dihedral) * span;
  const corners = [
    [0, -t, -rootChord / 2], [0, -t, rootChord / 2], [0, t, rootChord / 2], [0, t, -rootChord / 2],
    [span, rise - tipThickness, sweep - tipChord / 2], [span, rise - tipThickness, sweep + tipChord / 2],
    [span, rise + tipThickness, sweep + tipChord / 2], [span, rise + tipThickness, sweep - tipChord / 2],
  ];
  const faces = [
    [0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2],
  ];
  const positions = [];
  for (const [a, b, c, d] of faces) {
    for (const index of [a, b, c, a, c, d]) positions.push(...corners[index]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (vertical) geometry.rotateZ(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** A thin control surface hinged on its leading edge (the group's origin), extending aft. */
function controlSurface(width, chord, colour) {
  const hinge = new THREE.Group();
  const geometry = new THREE.BoxGeometry(width, 0.07, chord);
  geometry.translate(0, 0, chord / 2);
  hinge.add(new THREE.Mesh(geometry, material(colour)));
  return hinge;
}

/** A wheel on a strut, hanging from the group's origin. */
function gearLeg(length, wheelRadius) {
  const leg = new THREE.Group();
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, length, 6), material(LIVERY.metal));
  strut.position.y = -length / 2;
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.16, 12), material(LIVERY.tyre));
  wheel.rotation.z = Math.PI / 2;
  wheel.position.y = -length;
  const fairing = new THREE.Mesh(new THREE.SphereGeometry(wheelRadius * 1.15, 8, 6), material(LIVERY.body));
  fairing.scale.set(0.45, 0.8, 1.5);
  fairing.position.y = -length + 0.05;
  leg.add(strut, wheel, fairing);
  return leg;
}

/** Build the aircraft. Returns the root group and the moving parts `poseAircraft` drives. */
export function createAircraftModel() {
  const root = new THREE.Group();
  root.name = 'kestrel-k2';
  const airframe = new THREE.Group();
  root.add(airframe);

  // Fuselage: a lathe from tail cone to firewall, laid along -Z.
  const profile = [
    [0.04, -4.1], [0.2, -3.9], [0.32, -3], [0.46, -1.6], [0.6, -0.2], [0.66, 0.9], [0.62, 1.9], [0.55, 2.6], [0.5, 2.9],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const fuselageGeometry = new THREE.LatheGeometry(profile, 10);
  fuselageGeometry.rotateX(-Math.PI / 2);
  fuselageGeometry.scale(1, 0.92, 1);
  const fuselage = new THREE.Mesh(fuselageGeometry, material(LIVERY.body));
  airframe.add(fuselage);

  const stripeGeometry = new THREE.LatheGeometry([[0.47, -1.5], [0.62, 0.2], [0.67, 0.9], [0.63, 1.8]].map(([r, y]) => new THREE.Vector2(r + 0.012, y)), 10);
  stripeGeometry.rotateX(-Math.PI / 2);
  stripeGeometry.scale(1, 0.25, 1);
  const stripe = new THREE.Mesh(stripeGeometry, material(LIVERY.stripe));
  stripe.position.y = -0.05;
  airframe.add(stripe);

  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.53, 0.95, 10), material(LIVERY.trim));
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = -3.35;
  airframe.add(cowl);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 10), material(LIVERY.stripe));
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -4.05;
  airframe.add(spinner);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), material(0x444444));
  exhaust.rotation.x = Math.PI / 2.4;
  exhaust.position.set(0.32, -0.42, -2.95);
  airframe.add(exhaust);

  // Propeller: two blades and a faint disc that shows at speed.
  const propeller = new THREE.Group();
  propeller.position.z = -3.98;
  for (const sign of [1, -1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.05), material(0x2b2b2b));
    blade.position.y = sign * 0.55;
    blade.rotation.y = sign * 0.35;
    propeller.add(blade);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.08, 24), new THREE.MeshBasicMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  disc.position.z = -4.0;
  airframe.add(propeller, disc);

  // Canopy and pilot.
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.42, shininess: 120, specular: 0xffffff, depthWrite: false }),
  );
  canopy.scale.set(0.95, 0.85, 2.3);
  canopy.position.set(0, 0.42, -0.35);
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), material(0xd0d6dc));
  pilot.position.set(0, 0.7, -0.15);
  airframe.add(canopy, pilot);

  // Wings: tapered, with a little dihedral, navy tips and moving surfaces.
  const wingMaterial = material(LIVERY.body);
  const wings = new THREE.Group();
  wings.position.set(0, -0.38, -0.7);
  const ailerons = [];
  const flaps = [];
  for (const side of [1, -1]) {
    const panel = new THREE.Mesh(taperedPanel(4.6, 1.7, 1.0, 0.2, 0.18, 0.06), wingMaterial);
    panel.scale.x = side;
    const tip = new THREE.Mesh(taperedPanel(0.35, 1.0, 0.8, 0.12, 0.08, 0.06), material(LIVERY.trim));
    tip.position.set(side * 4.6, Math.tan(0.06) * 4.6, 0.18);
    tip.scale.x = side;
    const aileron = controlSurface(1.7, 0.32, LIVERY.trim);
    aileron.position.set(side * 3.5, Math.tan(0.06) * 3.5, 0.55);
    const flap = controlSurface(1.9, 0.36, LIVERY.body);
    flap.position.set(side * 1.6, Math.tan(0.06) * 1.6, 0.68);
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: side > 0 ? 0x30ff60 : 0xff3030 }));
    navLight.position.set(side * 4.95, Math.tan(0.06) * 4.95, 0.1);
    wings.add(panel, tip, aileron, flap, navLight);
    ailerons.push({ hinge: aileron, side });
    flaps.push(flap);
  }
  airframe.add(wings);

  // Tail: stabiliser with elevator, fin with rudder.
  const tail = new THREE.Group();
  tail.position.set(0, 0.05, 3.45);
  for (const side of [1, -1]) {
    const stabiliser = new THREE.Mesh(taperedPanel(1.6, 0.9, 0.55, 0.1, 0.15, 0), material(LIVERY.body));
    stabiliser.scale.x = side;
    tail.add(stabiliser);
  }
  const elevator = controlSurface(3.0, 0.32, LIVERY.trim);
  elevator.position.set(0, 0, 0.42);
  const fin = new THREE.Mesh(taperedPanel(1.35, 1.25, 0.65, 0.1, 0.35, 0, true), material(LIVERY.stripe));
  fin.rotation.y = 0;
  fin.position.set(0, 0.05, -0.1);
  const rudder = new THREE.Group();
  const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.2, 0.36), material(LIVERY.trim));
  rudderBlade.position.set(0, 0.62, 0.18);
  rudder.add(rudderBlade);
  rudder.position.set(0, 0.05, 0.5);
  const tailLight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  tailLight.position.set(0, 0.1, 0.62);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  strobe.position.set(0, 1.45, 0.62);
  tail.add(elevator, fin, rudder, tailLight, strobe);
  airframe.add(tail);

  // Retractable tricycle gear.
  const gear = [];
  for (const side of [1, -1]) {
    const leg = gearLeg(0.95, 0.3);
    leg.position.set(side * 1.25, -0.42, -0.6);
    gear.push({ leg, side, axis: 'z' });
    airframe.add(leg);
  }
  const noseLeg = gearLeg(0.9, 0.24);
  noseLeg.position.set(0, -0.5, -2.7);
  gear.push({ leg: noseLeg, side: 0, axis: 'x' });
  airframe.add(noseLeg);

  // Soft ground shadow: a dark blurred disc kept under the aircraft.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 64;
  const shadowCtx = shadowCanvas.getContext('2d');
  const gradient = shadowCtx.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  shadowCtx.fillStyle = gradient;
  shadowCtx.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.name = 'aircraft-shadow';

  const parts = { root, airframe, fuselage, stripe, canopy, pilot, propeller, disc, ailerons, flaps, elevator, rudder, gear, strobe, shadow, propAngle: 0 };
  return parts;
}

/**
 * Pose the model from the flight state: position and attitude, control deflections, propeller,
 * gear, strobe and shadow. In the cockpit view the fuselage, canopy and pilot are hidden so the
 * camera sees out over the cowl and wings.
 */
export function poseAircraft(parts, state, controls, field, time, dt, cockpitView) {
  parts.root.position.copy(state.position);
  parts.root.quaternion.copy(state.quaternion);
  parts.root.visible = !state.crashed;
  for (const { hinge, side } of parts.ailerons) hinge.rotation.x = controls.roll * side * 0.35;
  for (const flap of parts.flaps) flap.rotation.x = state.flaps * 0.6;
  parts.elevator.rotation.x = -controls.pitch * 0.35;
  parts.rudder.rotation.y = controls.yaw * 0.4;
  parts.propAngle += (state.engineRpm / 60) * Math.PI * 2 * dt;
  parts.propeller.rotation.z = parts.propAngle;
  const spinning = state.engineRpm > 500;
  parts.disc.visible = spinning;
  parts.propeller.visible = !spinning || cockpitView === false && state.engineRpm < 1400;
  for (const { leg, side, axis } of parts.gear) {
    const stowed = 1 - state.gearPosition;
    if (axis === 'z') leg.rotation.z = side * stowed * 1.45;
    else leg.rotation.x = -stowed * 1.5;
    leg.visible = state.gearPosition > 0.02;
  }
  parts.strobe.visible = Math.sin(time * 7) > 0.85;
  parts.fuselage.visible = !cockpitView;
  parts.stripe.visible = !cockpitView;
  parts.canopy.visible = !cockpitView;
  parts.pilot.visible = !cockpitView;

  const ground = Math.max(0.05, field.heightAt(state.position.x, state.position.z));
  const height = state.position.y - ground;
  parts.shadow.visible = !state.crashed && height < 250;
  parts.shadow.position.set(state.position.x, ground + 0.15, state.position.z);
  const size = 9 + height * 0.05;
  parts.shadow.scale.set(size, size, 1);
  parts.shadow.material.opacity = Math.max(0, 1 - height / 250);
}
