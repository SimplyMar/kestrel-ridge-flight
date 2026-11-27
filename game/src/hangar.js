// The Kestrel Air Service hangar: the credits the pilot has earned and the refits bought with
// them. Refits change the K-2's real flight numbers (fuel, thrust, flap lift, g limit, rough-field
// tyres) or add airshow smoke, so a refit is a decision about which contracts to fly next.
// Saved in the browser's local storage when it is available.
import { AIRCRAFT } from './config.js';

export const REFITS = [
  { id: 'long-tank', name: 'Long-range tank', glyph: '⛽', cost: 300, effect: '+30% fuel on every contract' },
  { id: 'fine-prop', name: 'Fine-pitch prop', glyph: '✣', cost: 400, effect: '+12% thrust, faster climb' },
  { id: 'slot-flaps', name: 'Slotted flaps', glyph: '◢', cost: 250, effect: 'Flaps lift more: slower, safer landings' },
  { id: 'tundra', name: 'Tundra tyres', glyph: '◉', cost: 200, effect: 'Grass and dirt strips cause no damage' },
  { id: 'spar', name: 'Reinforced spar', glyph: '▥', cost: 350, effect: 'g limit 6.5 → 8.0' },
  { id: 'smoke', name: 'Airshow smoke', glyph: '☁', cost: 150, effect: 'White smoke trail (T to toggle)' },
];

const STORAGE_KEY = 'kestrel-hangar';
const BASE = { ...AIRCRAFT };

/** Load the hangar (credits, owned refits) from storage, or a fresh one. */
export function loadHangar() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved && Array.isArray(saved.owned)) return { credits: Number(saved.credits) || 0, owned: saved.owned, flights: Number(saved.flights) || 0 };
  } catch {
    // No storage (private mode) or a broken save: start fresh.
  }
  return { credits: 250, owned: [], flights: 0 };
}

export function saveHangar(hangar) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(hangar));
  } catch {
    // Not kept between visits; the session still works.
  }
}

/** Buy a refit if it is affordable and not owned yet; returns true when bought. */
export function buyRefit(hangar, id) {
  const refit = REFITS.find((item) => item.id === id);
  if (!refit || hangar.owned.includes(id) || hangar.credits < refit.cost) return false;
  hangar.credits -= refit.cost;
  hangar.owned.push(id);
  saveHangar(hangar);
  return true;
}

export const hasRefit = (hangar, id) => hangar.owned.includes(id);

/** Set the K-2's flight numbers from the base aircraft plus the owned refits. */
export function applyRefits(hangar) {
  Object.assign(AIRCRAFT, BASE);
  if (hasRefit(hangar, 'long-tank')) AIRCRAFT.fuelCapacity = BASE.fuelCapacity * 1.3;
  if (hasRefit(hangar, 'fine-prop')) AIRCRAFT.maxThrust = BASE.maxThrust * 1.12;
  if (hasRefit(hangar, 'slot-flaps')) AIRCRAFT.flapLift = BASE.flapLift + 0.18;
  if (hasRefit(hangar, 'spar')) AIRCRAFT.maxG = 8;
  AIRCRAFT.roughFieldSafe = hasRefit(hangar, 'tundra');
  return AIRCRAFT;
}

/** Fuel to start a contract with: its own load, stretched by the long-range tank. */
export const contractFuel = (hangar, litres) => (hasRefit(hangar, 'long-tank') ? litres * 1.3 : litres);
