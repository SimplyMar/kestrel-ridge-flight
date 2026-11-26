// The menu screens: the mission board on the title screen, the pause dialog and the debrief with
// its medal and best score. Plain DOM; the game passes in what to do on each button.
import { MISSIONS } from './missions.js';

const PAR = { 'ridge-run': 4300, 'island-mail': 3600, 'ridge-patrol': 4200, deadstick: 4600, 'free-flight': Infinity };

const byId = (id) => document.getElementById(id);

/** Best score saved for a mission on this browser (0 when none, or storage is unavailable). */
function bestScore(id) {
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

/** Gold, silver, bronze or none for a score against the mission's par. */
export function medalFor(id, score, result) {
  if (result !== 'complete') return 'none';
  const par = PAR[id] ?? Infinity;
  if (score >= par) return 'gold';
  if (score >= par * 0.8) return 'silver';
  if (score >= par * 0.6) return 'bronze';
  return 'none';
}

export function createScreens(handlers) {
  const title = byId('title-screen');
  const pause = byId('pause-screen');
  const debrief = byId('debrief-screen');
  const board = byId('mission-board');
  const status = byId('status');

  function renderBoard() {
    board.textContent = '';
    for (const mission of MISSIONS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mission-card';
      card.dataset.mission = mission.id;
      const best = bestScore(mission.id);
      card.innerHTML = `
        <span class="tag"></span>
        <h3></h3>
        <span class="summary"></span>
        <span class="meta"><span class="stars"></span><span class="best"></span></span>`;
      card.querySelector('.tag').textContent = mission.tag;
      card.querySelector('h3').textContent = mission.title;
      card.querySelector('.summary').textContent = mission.summary;
      card.querySelector('.stars').textContent = '★'.repeat(mission.difficulty) + '☆'.repeat(3 - mission.difficulty);
      card.querySelector('.best').textContent = best > 0 ? `Best ${best}` : 'Not flown';
      card.addEventListener('click', () => handlers.start(mission.id));
      board.append(card);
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
    showTitle() {
      renderBoard();
      show('title');
      status.textContent = 'Kestrel Ridge: choose a mission.';
    },
    showPause(missionTitle) {
      byId('pause-mission').textContent = missionTitle;
      show('pause');
    },
    /** Fill and show the debrief for a finished sortie. */
    showDebrief(missionId, missionTitle, outcome) {
      const medal = medalFor(missionId, outcome.score, outcome.result);
      byId('debrief-mission').textContent = missionTitle;
      byId('debrief-title').textContent = outcome.title;
      const list = byId('debrief-lines');
      list.textContent = '';
      for (const line of outcome.lines) {
        const item = document.createElement('li');
        item.textContent = line;
        list.append(item);
      }
      const medalElement = byId('debrief-medal');
      medalElement.className = `medal ${medal}`;
      medalElement.textContent = medal === 'none' ? '—' : medal.toUpperCase();
      byId('debrief-points').textContent = String(outcome.score);
      const previous = bestScore(missionId);
      byId('debrief-best').textContent = outcome.score > previous && outcome.result === 'complete' ? 'New best!' : previous > 0 ? `Best ${previous}` : '';
      if (outcome.result === 'complete') saveBest(missionId, outcome.score);
      show('debrief');
      status.textContent = `${outcome.title}. Score ${outcome.score}.`;
    },
    hide() {
      show('none');
    },
    announce(text) {
      status.textContent = text;
    },
  };
}
