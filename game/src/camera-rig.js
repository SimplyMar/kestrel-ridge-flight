// The cameras: a chase camera that trails the aircraft on a soft spring and only half-follows its
// bank (so the horizon stays readable and the camera never fights the pilot), a cockpit camera at
// the pilot's eye, a slow orbit for the title screen, and a crash camera that holds on the wreck.
import * as THREE from '../vendor/three.module.min.js';

const BACK = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const EYE_OFFSET = new THREE.Vector3(0, 1.25, -0.1);

const forward = new THREE.Vector3();
const planeUp = new THREE.Vector3();
const desired = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const blendedUp = new THREE.Vector3();
const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.1);

export const CAMERA_MODES = ['chase', 'cockpit'];

export function createCameraRig(camera) {
  const rig = {
    mode: 'chase',
    position: camera.position.clone(),
    look: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    orbitAngle: 0,
    lookYaw: 0,
    lookPitch: 0,
    frame: { x: 0, y: 0 },
    distanceScale: 1,
    sideOffset: 0,
  };

  /** Jump straight to the resting chase position (no spring lag), e.g. at the start of a sortie. */
  rig.snap = function snap(state) {
    chaseTarget(state, desired, lookTarget);
    rig.position.copy(desired);
    rig.look.copy(lookTarget);
    rig.up.set(0, 1, 0);
  };

  /** Where the chase camera wants to be: behind and above, swung toward the flight path. */
  function chaseTarget(state, outPosition, outLook) {
    forward.copy(BACK).applyQuaternion(state.quaternion).negate();
    const speed = state.velocity.length();
    if (speed > 8) forward.lerp(desired.copy(state.velocity).normalize(), 0.35).normalize();
    const distance = (15 + Math.min(6, speed * 0.05)) * rig.distanceScale;
    outPosition.copy(state.position).addScaledVector(forward, -distance);
    outPosition.y += 3.6 * rig.distanceScale;
    if (rig.sideOffset) {
      // A rear-quarter view: step the camera out to one side of the flight path.
      planeUp.set(-forward.z, 0, forward.x).normalize();
      outPosition.addScaledVector(planeUp, rig.sideOffset);
    }
    outLook.copy(state.position).addScaledVector(forward, 18);
    outLook.y += 1.2;
  }

  /** Move the camera for this frame. */
  rig.update = function update(state, dt, field, time) {
    if (rig.mode === 'orbit') {
      // A slow turn around the aircraft. The aim point is shifted so the aircraft sits where the
      // menu leaves room for it (rig.frame: metres right and up of centre).
      rig.orbitAngle += dt * 0.12;
      camera.position.set(
        state.position.x + Math.sin(rig.orbitAngle) * 21,
        state.position.y + 3.5 + Math.sin(rig.orbitAngle * 0.7) * 1.5,
        state.position.z + Math.cos(rig.orbitAngle) * 21,
      );
      const ground = Math.max(0, field.heightAt(camera.position.x, camera.position.z)) + 1.5;
      if (camera.position.y < ground) camera.position.y = ground;
      forward.copy(state.position).sub(camera.position).normalize();
      desired.crossVectors(forward, UP).normalize();
      lookTarget.copy(state.position).addScaledVector(desired, -rig.frame.x).addScaledVector(UP, -rig.frame.y);
      camera.up.set(0, 1, 0);
      camera.lookAt(lookTarget);
      return;
    }
    if (rig.mode === 'crash') {
      camera.up.set(0, 1, 0);
      camera.lookAt(state.position);
      return;
    }
    if (rig.mode === 'cockpit') {
      camera.position.copy(EYE_OFFSET).applyQuaternion(state.quaternion).add(state.position);
      camera.quaternion.copy(state.quaternion).multiply(tilt);
      if (rig.lookYaw || rig.lookPitch) {
        camera.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rig.lookPitch, rig.lookYaw, 0, 'YXZ')));
      }
      return;
    }
    chaseTarget(state, desired, lookTarget);
    const follow = 1 - Math.exp(-dt * 5.5);
    rig.position.lerp(desired, follow);
    rig.look.lerp(lookTarget, 1 - Math.exp(-dt * 9));
    const ground = Math.max(0, field.heightAt(rig.position.x, rig.position.z)) + 2.5;
    if (rig.position.y < ground) rig.position.y = ground;
    planeUp.copy(UP).applyQuaternion(state.quaternion);
    blendedUp.copy(UP).lerp(planeUp, 0.35).normalize();
    rig.up.lerp(blendedUp, 1 - Math.exp(-dt * 4)).normalize();
    camera.position.copy(rig.position);
    camera.up.copy(rig.up);
    camera.lookAt(rig.look);
    void time;
  };

  /** Freeze on a crash: step back from the wreck and keep looking at it. */
  rig.crashView = function crashView(state) {
    rig.mode = 'crash';
    camera.position.copy(state.position).add(new THREE.Vector3(30, 22, 30));
    const ground = 0;
    camera.position.y = Math.max(camera.position.y, ground + 20);
  };

  rig.toggle = function toggle() {
    rig.mode = rig.mode === 'chase' ? 'cockpit' : 'chase';
    rig.lookYaw = 0;
    rig.lookPitch = 0;
    return rig.mode;
  };

  return rig;
}
