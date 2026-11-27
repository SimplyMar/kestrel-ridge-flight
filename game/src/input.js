// Keyboard and mouse controls. Keys ramp the stick smoothly so keyboard flying is fine-grained;
// with the mouse captured (click the view), the mouse works as a yoke that eases back to centre.
// Discrete actions (gear, flaps, camera, pause) are queued and read once.

const PITCH_DOWN = ['KeyW', 'ArrowUp'];
const PITCH_UP = ['KeyS', 'ArrowDown'];
const ROLL_LEFT = ['KeyA', 'ArrowLeft'];
const ROLL_RIGHT = ['KeyD', 'ArrowRight'];
const YAW_LEFT = ['KeyQ'];
const YAW_RIGHT = ['KeyE'];
const THROTTLE_UP = ['KeyR', 'ShiftLeft', 'ShiftRight'];
const THROTTLE_DOWN = ['KeyF', 'ControlLeft', 'ControlRight'];
const BRAKES = ['KeyB', 'Space'];
const ACTIONS = {
  KeyG: 'gear',
  KeyX: 'flapsDown',
  KeyZ: 'flapsUp',
  KeyC: 'camera',
  KeyP: 'pause',
  Escape: 'pause',
  KeyM: 'mute',
  KeyT: 'smoke',
  Enter: 'confirm',
};

export function createInput(target) {
  const held = new Set();
  const actions = [];
  const stick = { pitch: 0, roll: 0, yaw: 0 };
  const mouse = { active: false, x: 0, y: 0 };
  let throttleNudge = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    held.add(event.code);
    if (ACTIONS[event.code]) actions.push(ACTIONS[event.code]);
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());
  target.addEventListener('wheel', (event) => {
    throttleNudge += event.deltaY < 0 ? 0.05 : -0.05;
    event.preventDefault();
  }, { passive: false });
  target.addEventListener('click', () => {
    if (!mouse.active && target.requestPointerLock) target.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    mouse.active = document.pointerLockElement === target;
    mouse.x = 0;
    mouse.y = 0;
  });
  document.addEventListener('mousemove', (event) => {
    if (!mouse.active) return;
    mouse.x = Math.max(-1, Math.min(1, mouse.x + event.movementX / 260));
    mouse.y = Math.max(-1, Math.min(1, mouse.y + event.movementY / 260));
  });

  const anyHeld = (codes) => codes.some((code) => held.has(code));
  const axis = (negative, positive) => (anyHeld(positive) ? 1 : 0) - (anyHeld(negative) ? 1 : 0);
  /** Move a stick axis toward the wanted value: quick to deflect, a little quicker to centre. */
  const ease = (current, wanted, dt) => current + (wanted - current) * Math.min(1, dt * (wanted === 0 ? 7 : 4.5));

  return {
    /** The stick for this frame: pitch (+ nose up), roll (+ right), yaw (+ right), each in [-1, 1]. */
    controls(dt) {
      stick.pitch = ease(stick.pitch, axis(PITCH_DOWN, PITCH_UP), dt);
      stick.roll = ease(stick.roll, axis(ROLL_LEFT, ROLL_RIGHT), dt);
      stick.yaw = ease(stick.yaw, axis(YAW_LEFT, YAW_RIGHT), dt);
      if (mouse.active) {
        mouse.x *= Math.exp(-dt * 0.8);
        mouse.y *= Math.exp(-dt * 0.8);
      }
      return {
        pitch: Math.max(-1, Math.min(1, stick.pitch - (mouse.active ? mouse.y : 0))),
        roll: Math.max(-1, Math.min(1, stick.roll + (mouse.active ? mouse.x : 0))),
        yaw: stick.yaw,
      };
    },
    /** Throttle change this frame, in throttle units (keys hold, the wheel nudges). */
    throttleChange(dt) {
      const change = axis(THROTTLE_DOWN, THROTTLE_UP) * dt * 0.55 + throttleNudge;
      throttleNudge = 0;
      return change;
    },
    brakes() {
      return anyHeld(BRAKES);
    },
    /** Take the queued one-shot actions. */
    takeActions() {
      return actions.splice(0, actions.length);
    },
    releaseMouse() {
      if (document.pointerLockElement) document.exitPointerLock();
    },
    get mouseActive() {
      return mouse.active;
    },
  };
}
