// The head-up display, in Kestrel Air Service's brass-and-navy livery: heading, airspeed and
// altitude tapes, a pitch ladder with flight-path marker, the contract card with its objective
// checklist and clock, radio calls from dispatch and clients, a heading-up minimap of the islands,
// the pointer to the next objective, the K-2 systems panel and warnings (stall, pull up, low fuel,
// gear, damage).
import { AIRCRAFT, KMH } from './config.js';
import { drawInstrumentPanel } from './instruments.js';
import { AIRFIELDS, BEACONS } from './places.js';

const CREAM = '#f4ead3';
const AMBER = '#ffb347';
const GOOD = '#8ff0c4';
const RED = '#ff5a4d';
const PANEL = 'rgba(9, 20, 32, 0.8)';
const EDGE = 'rgba(255, 179, 71, 0.65)';
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const SANS = 'system-ui, "Segoe UI", sans-serif';

export function createHud(canvas, field, islands) {
  const ctx = canvas.getContext('2d');
  const minimap = islands;
  const messages = [];

  /** Queue a short centre-screen message (gate cleared, touchdown grade, warnings). */
  function say(text, colour = GOOD, seconds = 3) {
    messages.push({ text, colour, until: performance.now() / 1000 + seconds, born: performance.now() / 1000 });
    if (messages.length > 3) messages.shift();
  }

  function text(value, x, y, colour = CREAM, size = 14, align = 'left', weight = 600, family = MONO) {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.fillText(value, x, y);
  }

  /** A navy panel with a brass edge and optional amber title strip. */
  function panel(x, y, w, h, title) {
    ctx.save();
    ctx.fillStyle = PANEL;
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 7);
    ctx.fill();
    ctx.stroke();
    if (title) {
      ctx.fillStyle = 'rgba(255,179,71,0.92)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, 26, [7, 7, 0, 0]);
      ctx.fill();
      text(title, x + 12, y + 18, '#1b1408', 12, 'left', 800, SANS);
    }
    ctx.restore();
  }

  function headingTape(width, heading) {
    const cx = width / 2;
    const y = 40;
    const spread = 250;
    ctx.save();
    ctx.fillStyle = 'rgba(9,20,32,0.55)';
    ctx.fillRect(cx - spread, y - 20, spread * 2, 34);
    ctx.beginPath();
    ctx.rect(cx - spread, y - 20, spread * 2, 34);
    ctx.clip();
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 1.5;
    for (let degrees = Math.floor(heading / 5) * 5 - 60; degrees <= heading + 60; degrees += 5) {
      const x = cx + (degrees - heading) * (spread / 55);
      const major = degrees % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(x, y + 14);
      ctx.lineTo(x, y + (major ? 3 : 8));
      ctx.stroke();
      if (degrees % 30 === 0) {
        const value = ((degrees % 360) + 360) % 360;
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[value] ?? String(value / 10).padStart(2, '0');
        text(label, x, y - 2, label.length === 1 ? AMBER : CREAM, 13, 'center', 700);
      }
    }
    ctx.restore();
    panel(cx - 44, y - 46, 88, 26);
    text(`HDG ${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, y - 28, AMBER, 15, 'center', 800);
  }

  /** A vertical moving tape with a boxed readout (airspeed on the left, altitude on the right). */
  function tape(x, y, height, value, step, labelEvery, title, left, bugs = []) {
    const pixelsPerUnit = height / (step * 12);
    ctx.save();
    ctx.fillStyle = 'rgba(9,20,32,0.45)';
    ctx.fillRect(x - 36, y - height / 2, 72, height);
    ctx.beginPath();
    ctx.rect(x - 36, y - height / 2, 72, height);
    ctx.clip();
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 1.5;
    const first = Math.floor((value - step * 7) / step) * step;
    for (let mark = first; mark <= value + step * 7; mark += step) {
      if (mark < 0) continue;
      const py = y - (mark - value) * pixelsPerUnit;
      const edge = left ? x + 36 : x - 36;
      const dir = left ? -1 : 1;
      const major = Math.round(mark / step) % labelEvery === 0;
      ctx.beginPath();
      ctx.moveTo(edge, py);
      ctx.lineTo(edge + dir * (major ? 12 : 6), py);
      ctx.stroke();
      if (major) text(String(Math.round(mark)), x + (left ? -6 : 6), py + 5, CREAM, 12, 'center');
    }
    for (const bug of bugs) {
      const py = y - (bug.value - value) * pixelsPerUnit;
      ctx.fillStyle = bug.colour;
      ctx.fillRect(left ? x + 28 : x - 36, py - 2, 8, 4);
    }
    ctx.restore();
    panel(x - 44, y - 17, 88, 34);
    text(String(Math.round(value)), x, y + 8, AMBER, 21, 'center', 800);
    panel(x - 36, y - height / 2 - 26, 72, 22);
    text(title, x, y - height / 2 - 10, CREAM, 11, 'center', 800, SANS);
  }

  /** Pitch ladder and flight-path marker, centred on the screen's boresight. */
  function pitchLadder(width, height, state, focal) {
    const cx = width / 2;
    const cy = height * 0.45;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-state.bank);
    ctx.strokeStyle = 'rgba(244,234,211,0.7)';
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
        text(String(degrees), -half - 6, py + 4, 'rgba(244,234,211,0.8)', 11, 'right');
        text(String(degrees), half + 6, py + 4, 'rgba(244,234,211,0.8)', 11, 'left');
      }
    }
    ctx.restore();
    const speed = Math.max(1, state.velocity.length());
    const pathPitch = Math.asin(Math.max(-1, Math.min(1, state.velocity.y / speed)));
    const offset = (state.pitch - pathPitch) * focal;
    ctx.save();
    ctx.translate(cx + Math.sin(state.bank) * offset, cy + Math.cos(state.bank) * offset);
    ctx.strokeStyle = GOOD;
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

  /** Round heading-up map of the islands with airstrips, masts, the objective and the aircraft. */
  function drawMinimap(width, state, mission) {
    const radius = 88;
    const cx = width - radius - 24;
    const cy = radius + 30;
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
    ctx.drawImage(minimap, (-field.half - state.position.x) * scale, (-field.half - state.position.z) * scale, minimap.width * mapScale, minimap.height * mapScale);
    for (const airfield of AIRFIELDS) {
      ctx.save();
      ctx.translate((airfield.x - state.position.x) * scale, (airfield.z - state.position.z) * scale);
      ctx.rotate((airfield.heading * Math.PI) / 180);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2, (-airfield.length / 2) * scale, 4, airfield.length * scale);
      ctx.restore();
    }
    for (const beacon of BEACONS) {
      ctx.fillStyle = '#ff5a40';
      ctx.fillRect((beacon.x - state.position.x) * scale - 2.5, (beacon.z - state.position.z) * scale - 2.5, 5, 5);
    }
    if (mission && mission.rings) {
      ctx.strokeStyle = 'rgba(255,179,71,0.7)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      mission.rings.forEach((ring, index) => {
        const rx = (ring.x - state.position.x) * scale;
        const rz = (ring.z - state.position.z) * scale;
        if (index === 0) ctx.moveTo(rx, rz);
        else ctx.lineTo(rx, rz);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (mission && mission.target) {
      const tx = (mission.target.x - state.position.x) * scale;
      const tz = (mission.target.z - state.position.z) * scale;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, tz, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2.5;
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

  /** The contract card: title and clock, client, the objective checklist. */
  function contractCard(mission) {
    if (!mission) return;
    const objectives = mission.objectives();
    const width = 340;
    const height = 74 + objectives.length * 21;
    panel(18, 16, width, height);
    ctx.save();
    ctx.fillStyle = 'rgba(255,179,71,0.92)';
    ctx.beginPath();
    ctx.roundRect(18, 16, width, 32, [7, 7, 0, 0]);
    ctx.fill();
    text(mission.title.toUpperCase(), 30, 39, '#1b1408', 19, 'left', 700, SERIF);
    text(mission.progress(), 18 + width - 12, 38, '#1b1408', 13, 'right', 800);
    text(mission.definition.client, 30, 66, 'rgba(244,234,211,0.8)', 13, 'left', 500, SERIF);
    objectives.forEach((objective, index) => {
      const y = 92 + index * 21;
      ctx.strokeStyle = objective.done ? GOOD : CREAM;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(30, y - 11, 12, 12);
      if (objective.done) {
        ctx.beginPath();
        ctx.moveTo(32, y - 5);
        ctx.lineTo(36, y - 1);
        ctx.lineTo(42, y - 11);
        ctx.stroke();
      }
      text(objective.text, 50, y, objective.done ? GOOD : CREAM, 13, 'left', 600, SANS);
    });
    ctx.restore();
  }

  /** The latest radio call: who is speaking and what they said. */
  function radioPanel(width, height, mission, cockpit) {
    if (!mission || !mission.radio) return;
    const call = mission.radio;
    ctx.font = `500 15px ${SERIF}`;
    const w = Math.min(560, Math.max(300, ctx.measureText(call.text).width + 40));
    const x = cockpit ? width / 2 - w / 2 : 18;
    const y = cockpit ? 86 : height - 210;
    panel(x, y, w, 58);
    ctx.save();
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.roundRect(x + 12, y - 10, ctx.measureText(call.from).width * 0.82 + 40, 20, 4);
    ctx.fill();
    text(`📻 ${call.from}`, x + 20, y + 5, '#1b1408', 11, 'left', 800, SANS);
    text(`“${call.text}”`, x + 16, y + 38, CREAM, 15, 'left', 500, SERIF);
    ctx.restore();
  }

  /** Pointer to the objective: brackets on it when on screen, an edge arrow when not. */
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
      const s = 16;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(screen.x + sx * s, screen.y + sy * (s - 7));
        ctx.lineTo(screen.x + sx * s, screen.y + sy * s);
        ctx.lineTo(screen.x + sx * (s - 7), screen.y + sy * s);
        ctx.stroke();
      }
      const caption = `${target.label ?? ''} · ${label}`;
      ctx.font = `800 13px ${MONO}`;
      const w = ctx.measureText(caption).width + 14;
      ctx.fillStyle = 'rgba(9,20,32,0.75)';
      ctx.fillRect(screen.x - w / 2, screen.y + s + 6, w, 20);
      text(caption, screen.x, screen.y + s + 21, AMBER, 13, 'center', 800);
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
      text(`${target.label ?? ''} ${label}`, 0, 28, AMBER, 12, 'center', 800);
    }
    ctx.restore();
  }

  /** Flashing warnings in priority order. */
  function warnings(width, height, state, time) {
    const list = [];
    if (state.stalled) list.push(['STALL', RED]);
    if (state.agl < 120 && state.verticalSpeed < -6 && !state.onGround) list.push(['PULL UP', RED]);
    if (state.fuel <= 0 && !state.onGround) list.push(['ENGINE OUT · GLIDE', RED]);
    else if (state.fuel > 0 && state.fuel < AIRCRAFT.fuelCapacity * 0.08) list.push(['LOW FUEL', AMBER]);
    if (!state.gearDown && state.agl < 60 && state.airspeed < 45 && state.verticalSpeed < 0 && !state.onGround) list.push(['GEAR UP', AMBER]);
    if (state.damage > 0.5) list.push([`DAMAGE ${Math.round(state.damage * 100)}%`, RED]);
    if (state.airspeed > AIRCRAFT.neverExceed) list.push(['OVERSPEED', RED]);
    const on = Math.floor(time * 3) % 2 === 0;
    list.slice(0, 3).forEach(([label, colour], index) => {
      if (!on && colour === RED) return;
      ctx.font = `800 22px ${MONO}`;
      const w = ctx.measureText(label).width + 28;
      const y = height * 0.2 + index * 38;
      ctx.save();
      ctx.fillStyle = 'rgba(30,0,0,0.6)';
      ctx.fillRect(width / 2 - w / 2, y - 24, w, 32);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.strokeRect(width / 2 - w / 2, y - 24, w, 32);
      ctx.restore();
      text(label, width / 2, y, colour, 22, 'center', 800);
    });
  }

  /** Throttle, fuel, damage bars plus flaps, gear and g, in a small panel. */
  function systemsPanel(height, state) {
    const x = 18;
    const y = height - 140;
    panel(x, y, 196, 122, 'K-2 SYSTEMS');
    const bar = (row, label, fraction, colour, value) => {
      const by = y + 44 + row * 19;
      text(label, x + 12, by, 'rgba(244,234,211,0.75)', 11, 'left', 700, SANS);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 56, by - 9, 90, 9);
      ctx.fillStyle = colour;
      ctx.fillRect(x + 56, by - 9, 90 * Math.max(0, Math.min(1, fraction)), 9);
      text(value, x + 184, by, CREAM, 11, 'right', 700);
    };
    bar(0, 'THR', state.throttle, AMBER, `${Math.round(state.throttle * 100)}%`);
    bar(1, 'FUEL', state.fuel / AIRCRAFT.fuelCapacity, state.fuel < AIRCRAFT.fuelCapacity * 0.15 ? RED : GOOD, `${state.fuel.toFixed(0)}L`);
    bar(2, 'DMG', state.damage, state.damage > 0.5 ? RED : AMBER, `${Math.round(state.damage * 100)}%`);
    const gear = state.gearPosition > 0.98 ? 'DOWN' : state.gearPosition < 0.02 ? 'UP' : 'MOVING';
    text(`GEAR ${gear}  FLAP ${Math.round(state.flaps * 30)}°  ${state.gLoad.toFixed(1)}g`, x + 12, y + 110, state.gearDown ? GOOD : AMBER, 11, 'left', 700);
  }

  return {
    say,
    /** Draw the whole overlay for one frame. `project(point)` maps a world point to the screen. */
    draw(state, mission, view, project, time, focal) {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      const cockpit = view === 'cockpit';
      const tapeHeight = Math.min(280, height * 0.38);
      const tapeY = height * 0.45;
      if (cockpit) pitchLadder(width, height, state, focal);
      headingTape(width, state.heading);
      const spread = Math.min(360, width * 0.28);
      tape(width / 2 - spread, tapeY, tapeHeight, state.airspeed * KMH, 10, 2, 'SPD KM/H', true, [{ value: 95, colour: AMBER }]);
      tape(width / 2 + spread, tapeY, tapeHeight, state.position.y, 20, 5, 'ALT M', false);
      text(`VS ${state.verticalSpeed >= 0 ? '+' : ''}${state.verticalSpeed.toFixed(1)}`, width / 2 + spread, tapeY + tapeHeight / 2 + 20, CREAM, 13, 'center', 700);
      text(`AGL ${Math.max(0, Math.round(state.agl))}`, width / 2 + spread, tapeY + tapeHeight / 2 + 38, state.agl < 60 ? AMBER : CREAM, 13, 'center', 700);
      contractCard(mission);
      drawMinimap(width, state, mission);
      objectivePointer(width, height, state, mission, project);
      warnings(width, height, state, time);
      if (!cockpit) systemsPanel(height, state);
      radioPanel(width, height, mission, cockpit);
      drawInstrumentPanel(ctx, width, height, state, cockpit);
      const now = performance.now() / 1000;
      const live = messages.filter((message) => message.until > now);
      const messageY = cockpit ? height * 0.31 : height * 0.62;
      live.forEach((message, index) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (message.until - now) * 2, (now - message.born) * 6);
        ctx.font = `700 18px ${SANS}`;
        const w = ctx.measureText(message.text).width + 36;
        ctx.fillStyle = 'rgba(9,20,32,0.75)';
        ctx.fillRect(width / 2 - w / 2, messageY + index * 34 - 23, w, 31);
        text(message.text, width / 2, messageY + index * 34, message.colour, 18, 'center', 700, SANS);
        ctx.restore();
      });
    },
    /** Show a fixed message regardless of the clock (used for staged screenshots). */
    pin(textValue, colour = GOOD) {
      messages.length = 0;
      messages.push({ text: textValue, colour, until: Infinity, born: -Infinity });
    },
  };
}
