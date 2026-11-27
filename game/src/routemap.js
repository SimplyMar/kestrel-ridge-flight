// The archipelago as a chart: painted once from the height field, then drawn on the dispatch
// board with the airstrips, villages, lighthouse, survey masts and the selected contract's route
// (rally gates, a delivery leg or the deadstick glide), with a compass rose and a scale bar.
import { AIRFIELDS, BEACONS, LIGHTHOUSE, VILLAGES } from './places.js';

/** Paint the islands into a square canvas: sea depth, beaches, lowland to peaks, snow. */
export function paintIslands(field, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const x = -field.half + ((column + 0.5) / size) * field.size;
      const z = -field.half + ((row + 0.5) / size) * field.size;
      const h = field.heightAt(x, z);
      let rgb;
      if (h <= 0) rgb = h > -6 ? [70, 160, 165] : h > -40 ? [36, 98, 128] : [22, 66, 98];
      else if (h < 6) rgb = [222, 206, 148];
      else if (h > 620) rgb = [238, 240, 242];
      else {
        const t = Math.min(1, h / 620);
        const band = Math.floor(h / 100) % 2 === 0 ? 0 : 8; // faint contour bands
        rgb = [94 + t * 86 + band, 146 - t * 30 + band, 70 + t * 46 + band];
      }
      image.data.set([...rgb, 255], (row * size + column) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Draw the chart into `canvas` showing `route`: 'rings' (with the gate list), 'beacons', an
 * [from, to] pair of airfield ids (or 'sea' for the deadstick start) or null.
 */
export function drawRouteMap(canvas, islands, field, route, extras = {}) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  // Fit the main island group: x -6800..6800, z -5400..5400.
  const view = { x0: -7000, z0: -5600, x1: 7000, z1: 5600 };
  const scale = Math.min(width / (view.x1 - view.x0), height / (view.z1 - view.z0));
  const ox = (width - (view.x1 - view.x0) * scale) / 2;
  const oz = (height - (view.z1 - view.z0) * scale) / 2;
  const px = (x) => ox + (x - view.x0) * scale;
  const pz = (z) => oz + (z - view.z0) * scale;
  ctx.fillStyle = '#163f5c';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(islands, px(-field.half), pz(-field.half), field.size * scale, field.size * scale);
  // Chart grid.
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let x = -6000; x <= 6000; x += 2000) {
    ctx.beginPath();
    ctx.moveTo(px(x), 0);
    ctx.lineTo(px(x), height);
    ctx.stroke();
  }
  for (let z = -4000; z <= 4000; z += 2000) {
    ctx.beginPath();
    ctx.moveTo(0, pz(z));
    ctx.lineTo(width, pz(z));
    ctx.stroke();
  }
  const label = (value, x, y, colour = '#f4ead3', size = 11, align = 'left', italic = false) => {
    ctx.font = `${italic ? 'italic ' : ''}700 ${size}px Georgia, serif`;
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(8,18,28,0.85)';
    ctx.strokeText(value, x, y);
    ctx.fillStyle = colour;
    ctx.fillText(value, x, y);
  };
  for (const village of VILLAGES) {
    ctx.fillStyle = '#f1ece0';
    ctx.beginPath();
    ctx.arc(px(village.x), pz(village.z), 2.5, 0, Math.PI * 2);
    ctx.fill();
    label(village.name, px(village.x) + 5, pz(village.z) + 4, 'rgba(244,234,211,0.75)', 10, 'left', true);
  }
  ctx.fillStyle = '#ffe28a';
  ctx.beginPath();
  ctx.arc(px(LIGHTHOUSE.x), pz(LIGHTHOUSE.z), 3.5, 0, Math.PI * 2);
  ctx.fill();
  label('Lighthouse', px(LIGHTHOUSE.x) + 6, pz(LIGHTHOUSE.z) + 12, '#ffe28a', 10, 'left', true);
  for (const beacon of BEACONS) {
    ctx.fillStyle = '#ff5a40';
    ctx.beginPath();
    ctx.moveTo(px(beacon.x), pz(beacon.z) - 6);
    ctx.lineTo(px(beacon.x) + 5, pz(beacon.z) + 4);
    ctx.lineTo(px(beacon.x) - 5, pz(beacon.z) + 4);
    ctx.closePath();
    ctx.fill();
    if (route === 'beacons') label(beacon.name, px(beacon.x) + 7, pz(beacon.z) - 4, '#ffb3a6', 10);
  }

  ctx.save();
  ctx.strokeStyle = '#ffb347';
  ctx.fillStyle = '#ffb347';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  const strip = (id) => AIRFIELDS.find((a) => a.id === id);
  if (route === 'rings' && extras.rings) {
    const home = strip('kestrel');
    ctx.beginPath();
    ctx.moveTo(px(home.x), pz(home.z));
    for (const ring of extras.rings) ctx.lineTo(px(ring.x), pz(ring.z));
    ctx.lineTo(px(home.x), pz(home.z));
    ctx.stroke();
    ctx.setLineDash([]);
    extras.rings.forEach((ring, index) => {
      ctx.beginPath();
      ctx.arc(px(ring.x), pz(ring.z), 7, 0, Math.PI * 2);
      ctx.fillStyle = '#1b1408';
      ctx.fill();
      ctx.stroke();
      ctx.font = '800 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb347';
      ctx.fillText(String(index + 1), px(ring.x), pz(ring.z) + 3);
    });
  } else if (route === 'beacons') {
    const home = strip('kestrel');
    const pine = strip('pine');
    ctx.beginPath();
    ctx.moveTo(px(home.x), pz(home.z));
    for (const beacon of [BEACONS[0], BEACONS[2], BEACONS[1], BEACONS[3]]) ctx.lineTo(px(beacon.x), pz(beacon.z));
    ctx.lineTo(px(pine.x), pz(pine.z));
    ctx.stroke();
  } else if (Array.isArray(route)) {
    const from = route[0] === 'sea' ? extras.seaStart : strip(route[0]);
    const to = strip(route[1]);
    ctx.beginPath();
    ctx.moveTo(px(from.x), pz(from.z));
    const mx = (from.x + to.x) / 2;
    const mz = (from.z + to.z) / 2 - 600;
    ctx.quadraticCurveTo(px(mx), pz(mz), px(to.x), pz(to.z));
    ctx.stroke();
    if (route[0] === 'sea') {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(px(from.x), pz(from.z), 8, 0, Math.PI * 2);
      ctx.stroke();
      label('Engine fails here', px(from.x) - 4, pz(from.z) - 12, '#ffb347', 10, 'left');
    }
  }
  ctx.restore();

  for (const airfield of AIRFIELDS) {
    ctx.save();
    ctx.translate(px(airfield.x), pz(airfield.z));
    ctx.rotate((airfield.heading * Math.PI) / 180);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2.5, (-airfield.length / 2) * scale, 5, airfield.length * scale);
    ctx.restore();
    label(`${airfield.name} ${airfield.code}`, px(airfield.x) + 10, pz(airfield.z) + 16, '#ffffff', 11);
  }

  // Compass rose and scale bar.
  const rx = width - 34;
  const ry = height - 40;
  ctx.strokeStyle = 'rgba(244,234,211,0.8)';
  ctx.fillStyle = '#ffb347';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(rx, ry, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rx, ry - 24);
  ctx.lineTo(rx + 6, ry);
  ctx.lineTo(rx - 6, ry);
  ctx.closePath();
  ctx.fill();
  label('N', rx, ry + 14, '#f4ead3', 10, 'center');
  const bar = 2000 * scale;
  ctx.fillStyle = '#f4ead3';
  ctx.fillRect(14, height - 18, bar, 3);
  label('2 km', 14 + bar + 6, height - 13, '#f4ead3', 10);
}
