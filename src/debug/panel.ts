// Panneau de réglage en jeu (F1 ou bouton ⚙) : toutes les constantes, réglables en direct,
// sauvegardées localement, copiables en JSON.
import GUI from 'lil-gui';
import { SIM_PARAM_DEFS, defaultSimParams, type ParamDef, type SimParams } from '../sim/constants';
import { VIEW_PARAM_DEFS, defaultViewParams, type ViewParams } from '../render/presentation';

const SIM_KEY = 'flowparkour.sim.v1';
const VIEW_KEY = 'flowparkour.view.v1';

function load<T extends Record<string, number>>(key: string, defaults: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    const out: Record<string, number> = { ...defaults };
    for (const k of Object.keys(defaults)) if (typeof saved[k] === 'number') out[k] = saved[k];
    return out as T;
  } catch { return defaults; }
}

export function loadSimParams(): SimParams { return load(SIM_KEY, defaultSimParams()); }
export function loadViewParams(): ViewParams { return load(VIEW_KEY, defaultViewParams()); }

export interface PanelActions {
  restart(): void;
  replay(): void;
  toggleGhost(): boolean;
  setSlowmo(on: boolean): void;
  simChanged(): void;
}

export class Panel {
  gui: GUI;
  private state = { slowmo: false, ghost: true, info: '' };
  private infoCtrl: any;

  constructor(private sim: SimParams, private view: ViewParams, actions: PanelActions) {
    this.gui = new GUI({ title: 'Réglages — F1 pour fermer', width: 340 });
    this.gui.domElement.style.maxHeight = '100vh';
    this.gui.domElement.style.overflowY = 'auto';

    const tools = this.gui.addFolder('Outils');
    tools.add({ copy: () => this.copy() }, 'copy').name('📋 Copier les valeurs');
    tools.add({ restart: () => actions.restart() }, 'restart').name('↻ Recommencer (R)');
    tools.add({ replay: () => actions.replay() }, 'replay').name('▶ Revoir la dernière tentative (T)');
    tools.add(this.state, 'slowmo').name('Ralenti ×0,25 (M)').onChange((v: boolean) => actions.setSlowmo(v)).listen();
    tools.add(this.state, 'ghost').name('Fantôme du record (G)').onChange(() => { this.state.ghost = actions.toggleGhost(); }).listen();
    this.infoCtrl = tools.add(this.state, 'info').name('État').disable().listen();
    tools.add({ r: () => this.resetAll(actions) }, 'r').name('⟲ Valeurs par défaut (tout)');

    this.build(SIM_PARAM_DEFS, sim, SIM_KEY, () => actions.simChanged());
    this.build(VIEW_PARAM_DEFS, view, VIEW_KEY, () => {});
    this.gui.hide();
  }

  private build(defs: Record<string, ParamDef>, target: Record<string, number>, key: string, onChange: () => void) {
    const folders = new Map<string, GUI>();
    for (const [k, d] of Object.entries(defs)) {
      let f = folders.get(d.group);
      if (!f) { f = this.gui.addFolder(d.group); f.close(); folders.set(d.group, f); }
      f.add(target, k, d.min, d.max, d.step).name(d.label).listen().onChange(() => {
        localStorage.setItem(key, JSON.stringify(target));
        onChange();
      });
    }
  }

  private resetAll(actions: PanelActions) {
    Object.assign(this.sim, defaultSimParams());
    Object.assign(this.view, defaultViewParams());
    localStorage.removeItem(SIM_KEY);
    localStorage.removeItem(VIEW_KEY);
    actions.simChanged();
  }

  setSlowmo(v: boolean) { this.state.slowmo = v; }
  setGhost(v: boolean) { this.state.ghost = v; }
  setInfo(s: string) { if (this.visible) this.state.info = s; void this.infoCtrl; }

  get visible() { return !this.gui._hidden; }
  toggle() { if (this.visible) this.gui.hide(); else this.gui.show(); }

  private async copy() {
    const changedSim: Record<string, number> = {}, changedView: Record<string, number> = {};
    for (const [k, d] of Object.entries(SIM_PARAM_DEFS)) if ((this.sim as any)[k] !== d.v) changedSim[k] = (this.sim as any)[k];
    for (const [k, d] of Object.entries(VIEW_PARAM_DEFS)) if ((this.view as any)[k] !== d.v) changedView[k] = (this.view as any)[k];
    const text = JSON.stringify({ modifiees: { sim: changedSim, vue: changedView }, toutes: { sim: this.sim, vue: this.view } }, null, 2);
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* repli ci-dessous */ }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    toast(ok ? 'Valeurs copiées dans le presse-papiers' : 'Copie impossible : valeurs affichées dans la console');
    if (!ok) console.log(text);
  }
}

export function toast(msg: string, ms = 1800) {
  const el = document.getElementById('toast')!;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => el.classList.remove('show'), ms);
}
