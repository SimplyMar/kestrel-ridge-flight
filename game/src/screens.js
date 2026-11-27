// The menu screens: the Kestrel Air Service dispatch board (wallet, route chart, contracts and
// hangar refits), the pause dialog, and the flight log that closes each sortie (grade stamp,
// stats, the approach actually flown against the 3° glide path, and the credits ledger).
import { BEACONS } from './places.js';
import { MISSIONS, DEADSTICK_START, clock, gradeScore } from './missions.js';
import { REFITS, buyRefit, hasRefit } from './hangar.js';
import { drawRouteMap } from './routemap.js';
import { SKIES } from './sky.js';

const byId = (id) => document.getElementById(id);

/** Best score saved for a contract on this browser (0 when none, or storage is unavailable). */
export function bestScore(id) {
  try {
    return Number(window.localStorage.getItem(`kestrel-best-${id}`) ?? 0);
  } catch {
    return 0;
  }
}

function saveBest(id, score) {
  try {
    if (score > bestScore(id)) window.localStorage.setItem(`kestrel-best-${id}`, String(score));
  } catch {
    // Private mode or no storage: scores just are not kept.
  }
}

const medalOf = (mission) => {
  const best = bestScore(mission.id);
  return best > 0 && Number.isFinite(mission.parScore) ? gradeScore(best, mission.parScore, true).medal : 'none';
};

/** Draw the approach actually flown (amber) against the ideal 3.1° path (dashed) to the runway. */
function drawApproachChart(canvas, profile, touchdown) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const range = 3000;
  const top = 200;
  const left = 34;
  const bottom = height - 18;
  const right = width - 10;
  const px = (before) => left + ((range - before) / (range + 300)) * (right - left);
  const py = (h) => bottom - (Math.min(top, h) / top) * (bottom - 8);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = '#7b6650';
  ctx.strokeStyle = 'rgba(60,40,20,0.18)';
  ctx.lineWidth = 1;
  for (const h of [0, 50, 100, 150, 200]) {
    ctx.beginPath();
    ctx.moveTo(left, py(h));
    ctx.lineTo(right, py(h));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`${h}`, left - 4, py(h) + 3);
  }
  ctx.textAlign = 'center';
  for (const d of [3000, 2000, 1000]) ctx.fillText(`${d / 1000} km`, px(d), height - 4);
  ctx.fillText('THR', px(0), height - 4);
  // Runway.
  ctx.fillStyle = '#3d4044';
  ctx.fillRect(px(0), bottom - 3, px(-300) - px(0), 6);
  // Ideal path: 3.1° to a touchdown point 150 m past the threshold.
  const glide = Math.tan((3.1 * Math.PI) / 180);
  ctx.strokeStyle = '#2f7d5b';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px(range), py((range + 150) * glide));
  ctx.lineTo(px(-150), py(0));
  ctx.stroke();
  ctx.setLineDash([]);
  if (profile.length > 1) {
    ctx.strokeStyle = '#d9821c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    profile.forEach(([before, h], index) => {
      const x = px(Math.min(range, before));
      if (index === 0) ctx.moveTo(x, py(h));
      else ctx.lineTo(x, py(h));
    });
    ctx.stroke();
    if (touchdown && touchdown.along !== null) {
      ctx.fillStyle = '#b8321f';
      ctx.beginPath();
      ctx.arc(px(-touchdown.along), py(0), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'italic 700 12px Georgia, serif';
      ctx.textAlign = 'right';
      ctx.fillText(`touchdown ${touchdown.sink.toFixed(1)} m/s, ${Math.round(touchdown.along)} m in`, px(-touchdown.along) - 4, py(0) - 12);
    }
  } else {
    ctx.font = 'italic 13px Georgia, serif';
    ctx.fillStyle = '#7b6650';
    ctx.fillText('No final approach recorded on this sortie.', width / 2, height / 2);
  }
  ctx.fillStyle = '#2f7d5b';
  ctx.font = 'italic 700 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('3° glide path', px(2900), py((2900 + 150) * glide) - 6);
}

export function createScreens(handlers, context) {
  const title = byId('title-screen');
  const pause = byId('pause-screen');
  const debrief = byId('debrief-screen');
  const status = byId('status');
  const routeCanvas = byId('route-map');
  let selected = MISSIONS[0].id;

  function renderWallet() {
    const hangar = context.hangar;
    byId('wallet-credits').textContent = hangar.credits.toLocaleString('en-GB');
    const medals = MISSIONS.filter((m) => medalOf(m) !== 'none').length;
    byId('wallet-medals').textContent = `${medals}/${MISSIONS.length - 1}`;
    byId('wallet-flights').textContent = String(hangar.flights);
    byId('content-counts').textContent = `${MISSIONS.length} contracts · 3 airstrips · ${context.rings.length} rally gates · ${BEACONS.length} survey masts · ${REFITS.length} refits · ${Object.keys(SKIES).length} skies`;
  }

  function renderMap() {
    const mission = MISSIONS.find((m) => m.id === selected);
    drawRouteMap(routeCanvas, context.islands, context.field, mission.route, { rings: context.rings, seaStart: DEADSTICK_START });
    byId('route-caption').textContent = `${mission.title} · ${SKIES[mission.sky].name}`;
  }

  function renderContracts() {
    const list = byId('contract-list');
    list.textContent = '';
    for (const mission of MISSIONS) {
      const row = document.createElement('div');
      row.className = `contract${mission.id === selected ? ' selected' : ''}`;
      row.dataset.mission = mission.id;
      row.tabIndex = 0;
      row.innerHTML = '<div><span class="tag"></span><h3><span class="name"></span><span class="client"></span></h3></div><div class="terms"><b></b><span class="par"></span></div><p class="summary"></p><button class="fly" type="button">Fly contract ▸</button>';
      row.querySelector('.tag').textContent = `${mission.tag}  ${'★'.repeat(mission.difficulty)}${'☆'.repeat(3 - mission.difficulty)}`;
      const name = row.querySelector('.name');
      name.textContent = mission.title;
      const medal = medalOf(mission);
      if (medal !== 'none') {
        const dot = document.createElement('span');
        dot.className = `medal-dot ${medal}`;
        name.append(dot);
      }
      row.querySelector('.client').textContent = mission.client;
      row.querySelector('.terms b').textContent = mission.pay ? `${mission.pay} cr` : '—';
      row.querySelector('.par').textContent = mission.par ? `par ${clock(mission.par)}` : mission.id === 'deadstick' ? 'no power' : 'no clock';
      row.querySelector('.summary').textContent = mission.summary;
      row.addEventListener('click', () => {
        if (selected === mission.id) return;
        selected = mission.id;
        renderContracts();
        renderMap();
      });
      row.addEventListener('dblclick', () => handlers.start(mission.id));
      row.querySelector('.fly').addEventListener('click', (event) => {
        event.stopPropagation();
        handlers.start(mission.id);
      });
      list.append(row);
    }
  }

  function renderRefits() {
    const list = byId('refit-list');
    list.textContent = '';
    for (const refit of REFITS) {
      const owned = hasRefit(context.hangar, refit.id);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `refit${owned ? ' owned' : context.hangar.credits < refit.cost ? ' locked' : ''}`;
      tile.innerHTML = '<span class="glyph"></span><strong></strong><small></small><em></em>';
      tile.querySelector('.glyph').textContent = refit.glyph;
      tile.querySelector('strong').textContent = refit.name;
      tile.querySelector('small').textContent = refit.effect;
      tile.querySelector('em').textContent = owned ? 'FITTED ✓' : `${refit.cost} cr`;
      tile.addEventListener('click', () => {
        if (buyRefit(context.hangar, refit.id)) {
          handlers.refitsChanged();
          renderWallet();
          renderRefits();
        }
      });
      list.append(tile);
    }
  }

  function show(which) {
    title.hidden = which !== 'title';
    pause.hidden = which !== 'pause';
    debrief.hidden = which !== 'debrief';
  }

  byId('resume-button').addEventListener('click', () => handlers.resume());
  byId('restart-button').addEventListener('click', () => handlers.restart());
  byId('board-button').addEventListener('click', () => handlers.board());
  byId('retry-button').addEventListener('click', () => handlers.restart());
  byId('debrief-board-button').addEventListener('click', () => handlers.board());

  return {
    get selected() {
      return selected;
    },
    select(id) {
      selected = id;
    },
    showTitle() {
      renderWallet();
      renderContracts();
      renderRefits();
      renderMap();
      show('title');
      status.textContent = 'Kestrel Ridge dispatch board: choose a contract.';
    },
    showPause(missionTitle) {
      byId('pause-mission').textContent = missionTitle;
      show('pause');
    },
    /** Fill and show the flight log for a finished sortie. */
    showDebrief(definition, outcome, profile) {
      byId('debrief-mission').textContent = `${definition.title} · ${definition.client}`;
      byId('debrief-title').textContent = outcome.title;
      const stamp = byId('debrief-stamp');
      stamp.className = `stamp ${outcome.medal}`;
      stamp.innerHTML = '';
      stamp.append(outcome.grade);
      const caption = document.createElement('small');
      caption.textContent = outcome.medal === 'none' ? (outcome.result === 'complete' ? 'NO MEDAL' : 'FAILED') : `${outcome.medal.toUpperCase()} MEDAL`;
      stamp.append(caption);

      const stats = byId('debrief-stats');
      stats.textContent = '';
      const tiles = [...outcome.stats, { label: 'Score', value: outcome.score.toLocaleString('en-GB'), note: bestScore(definition.id) < outcome.score && outcome.result === 'complete' ? 'new best!' : `best ${bestScore(definition.id)}` }];
      for (const item of tiles.slice(0, 6)) {
        const tile = document.createElement('div');
        tile.className = 'stat';
        tile.innerHTML = '<span></span><b></b><i></i>';
        tile.querySelector('span').textContent = item.label;
        tile.querySelector('b').textContent = item.value;
        tile.querySelector('i').textContent = item.note ?? '';
        stats.append(tile);
      }
      drawApproachChart(byId('debrief-chart'), profile, outcome.touchdown);

      const ledger = byId('debrief-ledger');
      ledger.textContent = '';
      for (const reason of outcome.reasons) {
        const item = document.createElement('li');
        item.className = 'reason';
        item.textContent = reason;
        ledger.append(item);
      }
      for (const line of outcome.ledger) {
        const item = document.createElement('li');
        item.innerHTML = '<span></span><span></span>';
        item.firstChild.textContent = line.label;
        item.lastChild.textContent = `${line.amount >= 0 ? '+' : '−'}${Math.abs(line.amount)} cr`;
        if (line.amount < 0) item.lastChild.className = 'minus';
        ledger.append(item);
      }
      const total = document.createElement('li');
      total.className = 'total';
      total.innerHTML = '<span>Credits this sortie</span><span></span>';
      total.lastChild.textContent = `${outcome.credits >= 0 ? '+' : '−'}${Math.abs(outcome.credits)} cr`;
      ledger.append(total);
      if (outcome.result === 'complete') saveBest(definition.id, outcome.score);
      show('debrief');
      status.textContent = `${outcome.title}. Grade ${outcome.grade}. Score ${outcome.score}.`;
    },
    hide() {
      show('none');
    },
    announce(text) {
      status.textContent = text;
    },
  };
}
