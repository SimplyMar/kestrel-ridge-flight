// The K-2's backlit panel instruments, drawn on the 2D overlay: airspeed, attitude, altimeter,
// heading, vertical speed, tachometer and fuel, plus gear/flap/brake annunciators. The cockpit
// view shows the full panel; the chase view shows a compact cluster of the four primaries.
import { AIRCRAFT, KMH } from './config.js';

const GLOW = '#ffb347';
const FACE = '#14171c';
const MARK = '#f4e9d2';

/** Bezel, dark face and the warm backlight ring every gauge shares. */
function gaugeFace(ctx, x, y, r, label) {
  ctx.save();
  const bezel = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r * 1.12);
  bezel.addColorStop(0, '#5a5f66');
  bezel.addColorStop(1, '#1b1d21');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = FACE;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const light = ctx.createRadialGradient(x, y, r * 0.55, x, y, r);
  light.addColorStop(0, 'rgba(255,170,70,0)');
  light.addColorStop(1, 'rgba(255,170,70,0.16)');
  ctx.fillStyle = light;
  ctx.fill();
  if (label) {
    ctx.fillStyle = 'rgba(255,200,130,0.75)';
    ctx.font = `600 ${Math.max(8, r * 0.16)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + r * 0.42);
  }
  ctx.restore();
}

/** Tick marks and numbers around a dial from angle a0 to a1 (radians, clockwise from up). */
function dialTicks(ctx, x, y, r, a0, a1, count, labels, every = 1) {
  ctx.save();
  ctx.strokeStyle = MARK;
  ctx.fillStyle = MARK;
  ctx.shadowColor = GLOW;
  ctx.shadowBlur = 4;
  ctx.font = `600 ${Math.max(8, r * 0.17)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let index = 0; index <= count; index += 1) {
    const angle = a0 + ((a1 - a0) * index) / count;
    const major = index % every === 0;
    const sx = Math.sin(angle);
    const sy = -Math.cos(angle);
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + sx * r * (major ? 0.78 : 0.86), y + sy * r * (major ? 0.78 : 0.86));
    ctx.lineTo(x + sx * r * 0.95, y + sy * r * 0.95);
    ctx.stroke();
    if (major && labels) {
      const text = labels[index / every];
      if (text !== undefined) ctx.fillText(text, x + sx * r * 0.62, y + sy * r * 0.62);
    }
  }
  ctx.restore();
}

/** A tapered glowing needle at an angle (radians, clockwise from up). */
function needle(ctx, x, y, r, angle, length = 0.82, colour = '#fff4dc', width = 3) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.shadowColor = GLOW;
  ctx.shadowBlur = 6;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-width, r * 0.12);
  ctx.lineTo(0, -r * length);
  ctx.lineTo(width, r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a2d33';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Coloured band on a dial between two values. */
function arcBand(ctx, x, y, r, from, to, colour) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.9, from - Math.PI / 2, to - Math.PI / 2);
  ctx.stroke();
  ctx.restore();
}

const SPEED_MAX = 400;
const speedAngle = (kmh) => -2.6 + (Math.min(SPEED_MAX, Math.max(0, kmh)) / SPEED_MAX) * 5.2;

export function drawAirspeed(ctx, x, y, r, airspeed) {
  const kmh = airspeed * KMH;
  gaugeFace(ctx, x, y, r, 'KM/H');
  arcBand(ctx, x, y, r, speedAngle(80), speedAngle(150), '#f2f2f2');
  arcBand(ctx, x, y, r * 0.96, speedAngle(95), speedAngle(260), '#3fcf5a');
  arcBand(ctx, x, y, r, speedAngle(260), speedAngle(AIRCRAFT.neverExceed * KMH), '#f0c23a');
  arcBand(ctx, x, y, r, speedAngle(AIRCRAFT.neverExceed * KMH) - 0.02, speedAngle(AIRCRAFT.neverExceed * KMH) + 0.04, '#ff3b2f');
  dialTicks(ctx, x, y, r, speedAngle(0), speedAngle(SPEED_MAX), 16, ['0', '100', '200', '300', '400'], 4);
  needle(ctx, x, y, r, speedAngle(kmh));
}

export function drawAttitude(ctx, x, y, r, pitch, bank) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-bank);
  const pixelsPerRadian = r * 2.2;
  const offset = pitch * pixelsPerRadian;
  ctx.fillStyle = '#2f7fd1';
  ctx.fillRect(-r * 2, -r * 3 + offset, r * 4, r * 3);
  ctx.fillStyle = '#8a5a2b';
  ctx.fillRect(-r * 2, offset, r * 4, r * 3);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 2, offset);
  ctx.lineTo(r * 2, offset);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.font = `${Math.max(7, r * 0.14)}px system-ui, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  for (const degrees of [-20, -10, 10, 20]) {
    const py = offset - (degrees / 57.3) * pixelsPerRadian;
    const half = r * (Math.abs(degrees) === 10 ? 0.28 : 0.4);
    ctx.beginPath();
    ctx.moveTo(-half, py);
    ctx.lineTo(half, py);
    ctx.stroke();
    ctx.fillText(String(Math.abs(degrees)), half + 3, py + 3);
  }
  ctx.restore();
  ctx.save();
  // Bank scale and pointer.
  ctx.translate(x, y);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (const degrees of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const angle = (degrees / 57.3) - Math.PI / 2;
    const inner = Math.abs(degrees) % 30 === 0 ? 0.78 : 0.85;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * r * inner, Math.sin(angle) * r * inner);
    ctx.lineTo(Math.cos(angle) * r * 0.95, Math.sin(angle) * r * 0.95);
    ctx.stroke();
  }
  ctx.rotate(-bank);
  ctx.fillStyle = '#ffd25a';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.76);
  ctx.lineTo(-r * 0.07, -r * 0.64);
  ctx.lineTo(r * 0.07, -r * 0.64);
  ctx.fill();
  ctx.restore();
  // Fixed aircraft symbol, lit amber.
  ctx.save();
  ctx.strokeStyle = '#ffb347';
  ctx.shadowColor = GLOW;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y);
  ctx.lineTo(x - r * 0.18, y);
  ctx.lineTo(x - r * 0.08, y + r * 0.1);
  ctx.moveTo(x + r * 0.55, y);
  ctx.lineTo(x + r * 0.18, y);
  ctx.lineTo(x + r * 0.08, y + r * 0.1);
  ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ringBezel(ctx, x, y, r);
}

/** Just the bezel ring, for instruments that paint their own face. */
function ringBezel(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = '#2a2d31';
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.04, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.99, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawAltimeter(ctx, x, y, r, metres) {
  gaugeFace(ctx, x, y, r, 'ALT M');
  dialTicks(ctx, x, y, r, 0, Math.PI * 2 - (Math.PI * 2) / 50, 49, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], 5);
  const hundreds = ((metres % 1000) / 1000) * Math.PI * 2;
  const thousands = (metres / 10000) * Math.PI * 2;
  needle(ctx, x, y, r, thousands, 0.5, '#ffd9a0', 4);
  needle(ctx, x, y, r, hundreds, 0.84, '#fff4dc', 2.5);
  ctx.save();
  ctx.fillStyle = '#0b0c0e';
  ctx.fillRect(x - r * 0.36, y + r * 0.08, r * 0.72, r * 0.24);
  ctx.fillStyle = '#ffcf7a';
  ctx.font = `700 ${Math.max(8, r * 0.19)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(metres)).padStart(4, '0'), x, y + r * 0.2);
  ctx.restore();
}

export function drawHeading(ctx, x, y, r, heading) {
  gaugeFace(ctx, x, y, r, '');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((-heading * Math.PI) / 180);
  ctx.strokeStyle = MARK;
  ctx.fillStyle = MARK;
  ctx.shadowColor = GLOW;
  ctx.shadowBlur = 4;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let degrees = 0; degrees < 360; degrees += 10) {
    const angle = (degrees * Math.PI) / 180;
    const major = degrees % 30 === 0;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(angle) * r * (major ? 0.78 : 0.86), -Math.cos(angle) * r * (major ? 0.78 : 0.86));
    ctx.lineTo(Math.sin(angle) * r * 0.95, -Math.cos(angle) * r * 0.95);
    ctx.stroke();
    if (major) {
      ctx.save();
      ctx.translate(Math.sin(angle) * r * 0.62, -Math.cos(angle) * r * 0.62);
      ctx.rotate(angle);
      ctx.fillStyle = names[degrees] ? '#ffcf7a' : MARK;
      ctx.font = `700 ${Math.max(8, r * (names[degrees] ? 0.2 : 0.15))}px system-ui, sans-serif`;
      ctx.fillText(names[degrees] ?? String(degrees / 10), 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.fillStyle = '#ffb347';
  ctx.shadowColor = GLOW;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.38);
  ctx.lineTo(x + r * 0.07, y - r * 0.05);
  ctx.lineTo(x + r * 0.32, y + r * 0.05);
  ctx.lineTo(x + r * 0.32, y + r * 0.11);
  ctx.lineTo(x + r * 0.06, y + r * 0.08);
  ctx.lineTo(x + r * 0.04, y + r * 0.28);
  ctx.lineTo(x + r * 0.13, y + r * 0.34);
  ctx.lineTo(x - r * 0.13, y + r * 0.34);
  ctx.lineTo(x - r * 0.04, y + r * 0.28);
  ctx.lineTo(x - r * 0.06, y + r * 0.08);
  ctx.lineTo(x - r * 0.32, y + r * 0.11);
  ctx.lineTo(x - r * 0.32, y + r * 0.05);
  ctx.lineTo(x - r * 0.07, y - r * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(x - 1.5, y - r * 0.98, 3, r * 0.16);
  ctx.restore();
}

export function drawVerticalSpeed(ctx, x, y, r, verticalSpeed) {
  gaugeFace(ctx, x, y, r, 'V/S M/S');
  const angleFor = (value) => -Math.PI / 2 + (Math.max(-15, Math.min(15, value)) / 15) * Math.PI * 0.85;
  dialTicks(ctx, x, y, r, angleFor(-15), angleFor(15), 12, ['15', '10', '5', '0', '5', '10', '15'], 2);
  needle(ctx, x, y, r, angleFor(verticalSpeed));
}

export function drawTachometer(ctx, x, y, r, rpm) {
  gaugeFace(ctx, x, y, r, 'RPM x100');
  const angleFor = (value) => -2.4 + (Math.min(3000, Math.max(0, value)) / 3000) * 4.8;
  arcBand(ctx, x, y, r, angleFor(2100), angleFor(2650), '#3fcf5a');
  arcBand(ctx, x, y, r, angleFor(2700), angleFor(2760), '#ff3b2f');
  dialTicks(ctx, x, y, r, angleFor(0), angleFor(3000), 15, ['0', '10', '20', '30'], 5);
  needle(ctx, x, y, r, angleFor(rpm));
}

export function drawFuel(ctx, x, y, r, fuel) {
  gaugeFace(ctx, x, y, r, 'FUEL L');
  const fraction = fuel / AIRCRAFT.fuelCapacity;
  const angleFor = (value) => -1.9 + value * 3.8;
  arcBand(ctx, x, y, r, angleFor(0), angleFor(0.15), '#ff3b2f');
  dialTicks(ctx, x, y, r, angleFor(0), angleFor(1), 8, ['E', '½', 'F'], 4);
  needle(ctx, x, y, r, angleFor(fraction), 0.8, fraction < 0.15 ? '#ff7a6a' : '#fff4dc');
}

/** A small square annunciator: lit in its colour when `on`, dark otherwise. */
function annunciator(ctx, x, y, w, h, text, on, colour) {
  ctx.save();
  ctx.fillStyle = on ? colour : '#1c1f24';
  if (on) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = 10;
  }
  ctx.fillRect(x, y, w, h);
  ctx.shadowBlur = 0;
  ctx.fillStyle = on ? '#101010' : '#5d6168';
  ctx.font = `700 ${Math.max(8, h * 0.45)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

/** Brushed dark panel with screws, the backdrop of the cockpit instruments. */
function panelBackground(ctx, x, y, w, h) {
  ctx.save();
  const gradient = ctx.createLinearGradient(0, y, 0, y + h);
  gradient.addColorStop(0, '#2b2f35');
  gradient.addColorStop(1, '#181a1e');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.18);
  ctx.quadraticCurveTo(x + w / 2, y - h * 0.12, x + w, y + h * 0.18);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw the instruments for the current view: the full panel across the bottom in the cockpit,
 * a compact four-gauge cluster in the chase view.
 */
export function drawInstrumentPanel(ctx, width, height, state, cockpit) {
  if (cockpit) {
    const panelHeight = Math.min(height * 0.34, width * 0.2);
    const top = height - panelHeight;
    panelBackground(ctx, 0, top, width, panelHeight);
    const r = panelHeight * 0.27;
    const row1 = top + panelHeight * 0.38;
    const row2 = top + panelHeight * 0.78;
    const gap = r * 2.45;
    const cx = width / 2 - gap * 0.2;
    drawAirspeed(ctx, cx - gap, row1, r, state.airspeed);
    drawAttitude(ctx, cx, row1, r, state.pitch, state.bank);
    drawAltimeter(ctx, cx + gap, row1, r, state.position.y);
    drawTachometer(ctx, cx - gap, row2, r * 0.8, state.engineRpm);
    drawHeading(ctx, cx, row2, r * 0.85, state.heading);
    drawVerticalSpeed(ctx, cx + gap, row2, r * 0.8, state.verticalSpeed);
    drawFuel(ctx, cx + gap * 2.05, row1 + r * 0.25, r * 0.72, state.fuel);
    const ax = cx - gap * 2.55;
    const aw = r * 1.35;
    const ah = r * 0.42;
    annunciator(ctx, ax, row1 - r * 0.8, aw, ah, 'GEAR', state.gearDown && state.gearPosition > 0.98, '#59e36b');
    annunciator(ctx, ax, row1 - r * 0.25, aw, ah, 'GEAR TRANSIT', state.gearPosition > 0.02 && state.gearPosition < 0.98, '#ffcc33');
    annunciator(ctx, ax, row1 + r * 0.3, aw, ah, `FLAPS ${Math.round(state.flaps * 30)}°`, state.flaps > 0, '#59b7ff');
    annunciator(ctx, ax, row1 + r * 0.85, aw, ah, 'BRAKE', state.brakes, '#ff8c3a');
    annunciator(ctx, ax, row1 + r * 1.4, aw, ah, 'STALL', state.stalled, '#ff4b3a');
    annunciator(ctx, cx + gap * 2.05 - aw / 2, row2 - ah / 2 + r * 0.15, aw, ah, 'LOW FUEL', state.fuel < AIRCRAFT.fuelCapacity * 0.15, '#ff4b3a');
    // Throttle quadrant.
    const tx = cx + gap * 2.6 + r * 0.6;
    const trackTop = top + panelHeight * 0.2;
    const trackHeight = panelHeight * 0.65;
    ctx.save();
    ctx.fillStyle = '#0d0f12';
    ctx.fillRect(tx, trackTop, r * 0.22, trackHeight);
    const leverY = trackTop + trackHeight * (1 - state.throttle);
    ctx.fillStyle = '#b9b2a6';
    ctx.fillRect(tx - r * 0.25, leverY - r * 0.12, r * 0.72, r * 0.26);
    ctx.fillStyle = '#1b1b1b';
    ctx.fillRect(tx - r * 0.25, leverY - r * 0.02, r * 0.72, r * 0.05);
    ctx.fillStyle = '#ffb347';
    ctx.font = `700 ${Math.max(8, r * 0.17)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('THR', tx + r * 0.11, trackTop - 6);
    ctx.fillText(`${Math.round(state.throttle * 100)}%`, tx + r * 0.11, trackTop + trackHeight + r * 0.3);
    ctx.restore();
    return;
  }
  const r = Math.min(46, height * 0.068);
  const y = height - r * 1.45;
  const gap = r * 2.4;
  const cx = width / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(14,16,20,0.72)';
  ctx.strokeStyle = 'rgba(255,179,71,0.4)';
  ctx.lineWidth = 1.5;
  const boxWidth = gap * 4.2;
  const boxHeight = r * 2.55;
  ctx.beginPath();
  ctx.roundRect(cx - boxWidth / 2, y - boxHeight / 2, boxWidth, boxHeight, r * 0.35);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawAirspeed(ctx, cx - gap * 1.5, y, r, state.airspeed);
  drawAttitude(ctx, cx - gap * 0.5, y, r, state.pitch, state.bank);
  drawAltimeter(ctx, cx + gap * 0.5, y, r, state.position.y);
  drawHeading(ctx, cx + gap * 1.5, y, r, state.heading);
}
