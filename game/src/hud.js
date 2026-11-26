// The head-up display drawn over the 3D view: heading tape, airspeed and altitude tapes, a pitch
// ladder with flight-path marker, the mission card, a heading-up minimap, the pointer to the next
// objective, warnings (stall, pull up, low fuel, gear) and short radio-style messages.
import { AIRCRAFT, COLORS, KMH } from './config.js';
import { drawInstrumentPanel } from './instruments.js';
import { AIRFIELDS, BEACONS } from './places.js';

const GREEN = COLORS.hudGreen;
const AMBER = COLORS.hudAmber;
const RED = COLORS.hudRed;

/** Paint the archipelago once into a small canvas for the minimap. */
function paintMinimap(field) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const x = -field.half + ((column + 0.5) / size) * field.size;
      const z = -field.half + ((row + 0.5) / size) * field.size;
      const h = field.heightAt(x, z);
      const offset = (row * size + column) * 4;
      let r;
      let g;
      let b;
      if (h <= 0) [r, g, b] = h > -6 ? [52, 150, 160] : [22, 70, 100];
      else if (h < 6) [r, g, b] = [214, 200, 140];
      else if (h > 600) [r, g, b] = [235, 238, 240];
      else {
        const t = Math.min(1, h / 600);
        [r, g, b] = [80 + t * 70, 140 - t * 20, 60 + t * 50];
      }
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function createHud(canvas, field) {
  const ctx = canvas.getContext('2d');
  const minimap = paintMinimap(field);
  const messages = [];

  /** Queue a short message in the middle of the screen (radio call, checkpoint, warning). */
  function say(text, colour = GREEN, seconds = 3) {
    messages.push({ text, colour, until: performance.now() / 1000 + seconds, born: performance.now() / 1000 });
    if (messages.length > 3) messages.shift();
  }

  function text(value, x, y, colour = GREEN, size = 14, align = 'left', weight = 600) {
    ctx.font = `${weight} ${size}px ui-monospace, "Cascadia Mono", Menlo, monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.fillText(value, x, y);
  }

  function headingTape(width, heading) {
    const cx = width / 2;
    const y = 34;
    const spread = 260;
    ctx.save();
    ctx.strokeStyle = GREEN;
    ctx.fillStyle = GREEN;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(cx - spread, y - 18, spread * 2, 34);
    ctx.clip();
    for (let degrees = Math.floor(heading / 5) * 5 - 60; degrees <= heading + 60; degrees += 5) {
      const x = cx + (degrees - heading) * (spread / 55);
      const major = degrees % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x, y + 14);
      ctx.lineTo(x, y + (major ? 4 : 9));
      ctx.stroke();
      if (degrees % 30 === 0) {
        const value = ((degrees % 360) + 360) % 360;
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[value] ?? String(value / 10).padStart(2, '0');
        text(label, x, y, GREEN, 13, 'center');
      }
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(0,20,8,0.75)';
    ctx.fillRect(cx - 30, y - 34, 60, 22);
    ctx.strokeStyle = GREEN;
    ctx.strokeRect(cx - 30, y - 34, 60, 22);
    text(`${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, y - 18, GREEN, 15, 'center', 700);
    ctx.restore();
  }

  /** A vertical moving tape with a boxed readout (airspeed on the left, altitude on the right). */
  function tape(x, y, height, value, step, labelEvery, unit, left, colour, bugs = []) {
    const pixelsPerUnit = height / (step * 12);
    ctx.save();
    ctx.fillStyle = 'rgba(0,18,8,0.35)';
    ctx.fillRect(x - 34, y - height / 2, 68, height);
    ctx.beginPath();
    ctx.rect(x - 34, y - height / 2, 68, height);
    ctx.clip();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5;
    const first = Math.floor((value - step * 7) / step) * step;
    for (let mark = first; mark <= value + step * 7; mark += step) {
      if (mark < 0 && unit !== 'M') continue;
      const py = y - (mark - value) * pixelsPerUnit;
      const edge = left ? x + 34 : x - 34;
      const dir = left ? -1 : 1;
      const major = Math.round(mark / step) % labelEvery === 0;
      ctx.beginPath();
      ctx.moveTo(edge, py);
      ctx.lineTo(edge + dir * (major ? 12 : 6), py);
      ctx.stroke();
      if (major) text(String(Math.round(mark)), x + (left ? -4 : 4), py + 5, colour, 12, 'center');
    }
    for (const bug of bugs) {
      const py = y - (bug.value - value) * pixelsPerUnit;
      ctx.fillStyle = bug.colour;
      ctx.fillRect(left ? x + 26 : x - 34, py - 2, 8, 4);
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(0,16,6,0.9)';
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5;
    ctx.fillRect(x - 40, y - 14, 80, 28);
    ctx.strokeRect(x - 40, y - 14, 80, 28);
    text(String(Math.round(value)), x + 8, y + 6, colour, 17, 'center', 700);
    text(unit, x + (left ? -36 : -36), y - 20, colour, 11, 'left');
    ctx.restore();
  }

  /** Pitch ladder and flight-path marker, centred on the screen's boresight. */
  function pitchLadder(width, height, state, focal) {
    const cx = width / 2;
    const cy = height * 0.45;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.bank);
    ctx.strokeStyle = 'rgba(157,255,176,0.75)';
    ctx.fillStyle = 'rgba(157,255,176,0.75)';
    ctx.lineWidth = 1.5;
    for (let degrees = -30; degrees <= 30; degrees += 10) {
      const py = (state.pitch - degrees / 57.3) * focal;
      if (Math.abs(py) > height * 0.3) continue;
      const half = degrees === 0 ? 160 : 70;
      ctx.setLineDash(degrees < 0 ? [8, 6] : []);
      ctx.beginPath();
      ctx.moveTo(-half, py);
      ctx.lineTo(-28, py);
      ctx.moveTo(28, py);
      ctx.lineTo(half, py);
      ctx.stroke();
      if (degrees !== 0) {
        text(String(degrees), -half - 6, py + 4, 'rgba(157,255,176,0.8)', 11, 'right');
        text(String(degrees), half + 6, py + 4, 'rgba(157,255,176,0.8)', 11, 'left');
      }
    }
    ctx.restore();
    // Flight-path marker: where the aircraft is actually going.
    const speed = Math.max(1, state.velocity.length());
    const pathPitch = Math.asin(Math.max(-1, Math.min(1, state.velocity.y / speed)));
    const offset = (state.pitch - pathPitch) * focal;
    ctx.save();
    ctx.translate(cx + Math.sin(state.bank) * offset, cy + Math.cos(state.bank) * offset);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.moveTo(-22, 0);
    ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0);
    ctx.lineTo(22, 0);
    ctx.moveTo(0, -8);
    ctx.lineTo(0, -16);
    ctx.stroke();
    ctx.restore();
  }

  /** Round heading-up map of the islands with airstrips, beacons, the objective and the aircraft. */
  function drawMinimap(width, state, mission) {
    const radius = 92;
    const cx = width - radius - 22;
    const cy = radius + 64;
    const range = 5200;
    const scale = radius / range;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f3550';
    ctx.fill();
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate((-state.heading * Math.PI) / 180);
    const mapScale = (field.size / minimap.width) * scale;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(
      minimap,
      (-field.half - state.position.x) * scale,
      (-field.half - state.position.z) * scale,
      minimap.width * mapScale,
      minimap.height * mapScale,
    );
    ctx.globalAlpha = 1;
    for (const airfield of AIRFIELDS) {
      const ax = (airfield.x - state.position.x) * scale;
      const az = (airfield.z - state.position.z) * scale;
      ctx.save();
      ctx.translate(ax, az);
      ctx.rotate((airfield.heading * Math.PI) / 180);
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(-2, (-airfield.length / 2) * scale, 4, airfield.length * scale);
      ctx.restore();
    }
    for (const beacon of BEACONS) {
      ctx.fillStyle = '#ff5a40';
      ctx.fillRect((beacon.x - state.position.x) * scale - 2.5, (beacon.z - state.position.z) * scale - 2.5, 5, 5);
    }
    if (mission && mission.target) {
      const tx = (mission.target.x - state.position.x) * scale;
      const tz = (mission.target.z - state.position.z) * scale;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, tz, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tx, tz);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(157,255,176,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.lineTo(cx + 6, cy + 7);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 6, cy + 7);
    ctx.closePath();
    ctx.fill();
    const north = (-state.heading * Math.PI) / 180;
    text('N', cx + Math.sin(north) * (radius - 12), cy - Math.cos(north) * (radius - 12) + 5, AMBER, 13, 'center', 800);
    ctx.restore();
  }

  /** The mission card: name, goal, progress and clock. */
  function missionCard(mission) {
    if (!mission) return;
    const lines = mission.status();
    const width = 330;
    const height = 34 + lines.length * 19;
    ctx.save();
    ctx.fillStyle = 'rgba(6,16,24,0.68)';
    ctx.strokeStyle = 'rgba(255,195,90,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 18, width, height, 8);
    ctx.fill();
    ctx.stroke();
    text(mission.title.toUpperCase(), 32, 42, AMBER, 15, 'left', 800);
    lines.forEach((line, index) => text(line, 32, 64 + index * 19, '#e8f4ea', 13, 'left', 500));
    ctx.restore();
  }

  /** Pointer to the objective: a bracket on it when on screen, an edge arrow when not. */
  function objectivePointer(width, height, state, mission, project) {
    if (!mission || !mission.target) return;
    const target = mission.target;
    const screen = project(target);
    const distance = Math.hypot(target.x - state.position.x, (target.y ?? state.position.y) - state.position.y, target.z - state.position.z);
    const label = distance > 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
    ctx.save();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2.5;
    if (screen.visible && screen.x > 40 && screen.x < width - 40 && screen.y > 40 && screen.y < height - 40) {
      const s = 18;
      ctx.beginPath();
      ctx.moveTo(screen.x - s, screen.y - s + 7);
      ctx.lineTo(screen.x - s, screen.y - s);
      ctx.lineTo(screen.x - s + 7, screen.y - s);
      ctx.moveTo(screen.x + s - 7, screen.y - s);
      ctx.lineTo(screen.x + s, screen.y - s);
      ctx.lineTo(screen.x + s, screen.y - s + 7);
      ctx.moveTo(screen.x + s, screen.y + s - 7);
      ctx.lineTo(screen.x + s, screen.y + s);
      ctx.lineTo(screen.x + s - 7, screen.y + s);
      ctx.moveTo(screen.x - s + 7, screen.y + s);
      ctx.lineTo(screen.x - s, screen.y + s);
      ctx.lineTo(screen.x - s, screen.y + s - 7);
      ctx.stroke();
      text(`${target.label ?? ''} ${label}`.trim(), screen.x, screen.y - s - 8, AMBER, 13, 'center', 700);
    } else {
      let dx = screen.x - width / 2;
      let dy = screen.y - height / 2;
      if (!screen.visible) {
        dx = -dx;
        dy = -dy;
      }
      const angle = Math.atan2(dy, dx);
      const ex = width / 2 + Math.cos(angle) * Math.min(width, height) * 0.36;
      const ey = height * 0.45 + Math.sin(angle) * Math.min(width, height) * 0.3;
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-8, -11);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 11);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(-angle);
      text(label, 0, 28, AMBER, 12, 'center', 700);
    }
    ctx.restore();
  }

  /** Flashing warnings in priority order. */
  function warnings(width, height, state, time) {
    const list = [];
    const sinkingLow = state.agl < 120 && state.verticalSpeed < -6 && !state.onGround;
    if (state.stalled) list.push(['STALL', RED]);
    if (sinkingLow) list.push(['PULL UP', RED]);
    if (state.fuel <= 0) list.push(['ENGINE OUT · NO FUEL', RED]);
    else if (state.fuel < AIRCRAFT.fuelCapacity * 0.15) list.push(['LOW FUEL', AMBER]);
    if (!state.gearDown && state.agl < 60 && state.airspeed < 45 && state.verticalSpeed < 0 && !state.onGround) list.push(['GEAR UP', AMBER]);
    if (state.damage > 0.5) list.push([`DAMAGE ${Math.round(state.damage * 100)}%`, RED]);
    if (state.airspeed > AIRCRAFT.neverExceed) list.push(['OVERSPEED', RED]);
    const on = Math.floor(time * 3) % 2 === 0;
    list.slice(0, 3).forEach(([label, colour], index) => {
      if (!on && colour === RED) return;
      ctx.save();
      ctx.font = '800 22px ui-monospace, monospace';
      const w = ctx.measureText(label).width + 28;
      const x = width / 2 - w / 2;
      const y = height * 0.2 + index * 38;
      ctx.fillStyle = 'rgba(30,0,0,0.6)';
      ctx.fillRect(x, y - 24, w, 32);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y - 24, w, 32);
      text(label, width / 2, y, colour, 22, 'center', 800);
      ctx.restore();
    });
  }

  /** Throttle, flaps, gear, fuel and damage readouts beside the speed tape. */
  function systemsStrip(height, state) {
    const x = 26;
    const y = height * 0.45 + 150;
    const rows = [
      ['THR', `${Math.round(state.throttle * 100)}%`, GREEN],
      ['FLAP', `${Math.round(state.flaps * 30)}°`, state.flaps > 0 ? AMBER : GREEN],
      ['GEAR', state.gearPosition > 0.98 ? 'DOWN' : state.gearPosition < 0.02 ? 'UP' : 'MOVING', state.gearDown ? GREEN : AMBER],
      ['FUEL', `${state.fuel.toFixed(0)} L`, state.fuel < AIRCRAFT.fuelCapacity * 0.15 ? RED : GREEN],
      ['DMG', `${Math.round(state.damage * 100)}%`, state.damage > 0.5 ? RED : state.damage > 0.2 ? AMBER : GREEN],
      ['G', state.gLoad.toFixed(1), Math.abs(state.gLoad) > 4.5 ? AMBER : GREEN],
    ];
    rows.forEach(([label, value, colour], index) => {
      text(label, x, y + index * 18, 'rgba(157,255,176,0.7)', 12);
      text(value, x + 50, y + index * 18, colour, 13, 'left', 700);
    });
  }

  return {
    say,
    /** Draw the whole overlay for one frame. `project(point)` maps a world point to the screen. */
    draw(state, mission, view, project, time, focal) {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      const cockpit = view === 'cockpit';
      const tapeHeight = Math.min(300, height * 0.42);
      const tapeY = height * 0.45;
      if (cockpit) pitchLadder(width, height, state, focal);
      headingTape(width, state.heading);
      tape(width / 2 - Math.min(380, width * 0.3), tapeY, tapeHeight, state.airspeed * KMH, 10, 2, 'KM/H', true, GREEN, [
        { value: 95, colour: AMBER },
      ]);
      tape(width / 2 + Math.min(380, width * 0.3), tapeY, tapeHeight, state.position.y, 20, 5, 'M', false, GREEN);
      const vsX = width / 2 + Math.min(380, width * 0.3);
      text(`VS ${state.verticalSpeed >= 0 ? '+' : ''}${state.verticalSpeed.toFixed(1)}`, vsX, tapeY + tapeHeight / 2 + 20, GREEN, 13, 'center', 700);
      text(`AGL ${Math.max(0, Math.round(state.agl))}`, vsX, tapeY + tapeHeight / 2 + 38, state.agl < 60 ? AMBER : GREEN, 13, 'center', 700);
      systemsStrip(height, state);
      missionCard(mission);
      drawMinimap(width, state, mission);
      objectivePointer(width, height, state, mission, project);
      warnings(width, height, state, time);
      drawInstrumentPanel(ctx, width, height, state, cockpit);
      const now = performance.now() / 1000;
      const live = messages.filter((message) => message.until > now);
      // Radio calls sit low in the chase view and high in the cockpit, clear of the runway ahead.
      const messageY = cockpit ? height * 0.31 : height * 0.62;
      live.forEach((message, index) => {
        const age = now - message.born;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (message.until - now) * 2, age * 6);
        ctx.font = '700 18px system-ui, sans-serif';
        const w = ctx.measureText(message.text).width + 36;
        ctx.fillStyle = 'rgba(5,14,22,0.7)';
        ctx.fillRect(width / 2 - w / 2, messageY + index * 34 - 23, w, 31);
        text(message.text, width / 2, messageY + index * 34, message.colour, 18, 'center', 700);
        ctx.restore();
      });
    },
    /** Show a fixed message regardless of the clock (used for staged screenshots). */
    pin(textValue, colour = GREEN) {
      messages.length = 0;
      messages.push({ text: textValue, colour, until: Infinity, born: -Infinity });
    },
  };
}
