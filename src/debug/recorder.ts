// Enregistrement d'une tentative : constantes + une entrée par image. Suffit à la rejouer à l'identique
// (replay, fantôme, et plus tard validation des scores côté serveur).
import type { SimParams } from '../sim/constants';
import type { Device } from '../input/input';

export interface Recording {
  params: SimParams;
  inputs: number[];
  device: Device;
  finished: boolean;
  time: number; // images chronométrées
  hash: string; // empreinte de l'état final
  tampered: boolean; // constantes modifiées pendant la tentative
}

const bestKey = (device: Device) => `flowparkour.best.v3.${device === 'tactile' ? 'tactile' : 'clavier'}`;

export function saveBest(r: Recording) {
  const bytes = new Uint8Array(r.inputs);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  localStorage.setItem(bestKey(r.device), JSON.stringify({ ...r, inputs: btoa(bin) }));
}

export function loadBest(device: Device): Recording | null {
  try {
    const raw = localStorage.getItem(bestKey(device));
    if (!raw) return null;
    const o = JSON.parse(raw);
    const bin = atob(o.inputs);
    const inputs = new Array(bin.length);
    for (let i = 0; i < bin.length; i++) inputs[i] = bin.charCodeAt(i);
    return { ...o, inputs };
  } catch { return null; }
}

export function formatTime(frames: number) {
  const ms = Math.round((frames * 1000) / 60);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), c = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}
