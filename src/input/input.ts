// Entrées : clavier, manette (Gamepad API) et gestes tactiles → un entier de bits par image de simulation.
// Les appuis très courts (plus brefs qu'une image) sont mémorisés pour ne jamais être perdus.
import { BTN } from '../sim/input';
import type { ViewParams } from '../render/presentation';

export type Device = 'clavier' | 'manette' | 'tactile';

const KEYS: Record<string, number> = {
  ArrowLeft: BTN.LEFT, KeyA: BTN.LEFT, // KeyA = Q en AZERTY (position physique)
  ArrowRight: BTN.RIGHT, KeyD: BTN.RIGHT,
  ArrowUp: BTN.UP | BTN.JUMP, KeyW: BTN.UP | BTN.JUMP, // KeyW = Z en AZERTY
  ArrowDown: BTN.DOWN, KeyS: BTN.DOWN,
  Space: BTN.JUMP, KeyK: BTN.JUMP,
  ShiftLeft: BTN.SLIDE, ShiftRight: BTN.SLIDE, KeyJ: BTN.SLIDE,
  KeyX: BTN.DASH, KeyL: BTN.DASH,
  KeyC: BTN.GRAPPLE, KeyI: BTN.GRAPPLE,
};

interface TouchState {
  id: number; x0: number; y0: number; t0: number;
  kind: '' | 'jump' | 'slide';
}

export class Input {
  device: Device = 'clavier';
  private held = 0;
  private latched = 0;
  private padHeld = 0;
  private touch: TouchState | null = null;
  private touchHeld = 0;
  private touchLatched = 0;
  /** Entrée forcée (tests automatiques). */
  force: number | null = null;
  onAction: (a: 'restart' | 'panel' | 'replay' | 'ghost' | 'slowmo') => void = () => {};
  onFirstInput: () => void = () => {};
  private started = false;
  private padStartPrev = false;
  private padSelectPrev = false;

  constructor(el: HTMLElement, private view: ViewParams) {
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => this.keyUp(e));
    addEventListener('blur', () => { this.held = 0; });
    el.addEventListener('pointerdown', (e) => this.pDown(e));
    addEventListener('pointermove', (e) => this.pMove(e));
    addEventListener('pointerup', (e) => this.pUp(e));
    addEventListener('pointercancel', (e) => this.pUp(e));
  }

  private first() {
    if (!this.started) { this.started = true; this.onFirstInput(); }
  }

  private keyDown(e: KeyboardEvent) {
    if (e.code === 'F1' || e.code === 'Backquote') { e.preventDefault(); this.onAction('panel'); return; }
    if ((e.target as HTMLElement)?.closest?.('.lil-gui')) return; // saisie dans le panneau
    if (e.repeat) { if (KEYS[e.code] !== undefined) e.preventDefault(); return; }
    if (e.code === 'KeyR') { this.onAction('restart'); return; }
    if (e.code === 'KeyT') { this.onAction('replay'); return; }
    if (e.code === 'KeyG') { this.onAction('ghost'); return; }
    if (e.code === 'KeyM') { this.onAction('slowmo'); return; }
    const b = KEYS[e.code];
    if (b !== undefined) {
      e.preventDefault();
      this.held |= b; this.latched |= b;
      this.device = 'clavier';
      this.first();
    }
  }
  private keyUp(e: KeyboardEvent) {
    const b = KEYS[e.code];
    if (b !== undefined) this.held &= ~b;
  }

  // --- tactile : course automatique ; appui = saut (hauteur selon la durée) ; glisser vers le bas = glissade
  private pDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && !location.search.includes('touch')) return;
    e.preventDefault();
    this.device = 'tactile';
    this.first();
    if (this.touch) return; // un seul doigt pilote
    this.touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), kind: '' };
  }
  private pMove(e: PointerEvent) {
    const t = this.touch;
    if (!t || t.id !== e.pointerId || t.kind) return;
    const dx = e.clientX - t.x0, dy = e.clientY - t.y0;
    const d = this.view.swipeDist;
    if (dy > d && dy > Math.abs(dx) * 0.6) t.kind = 'slide';
    else if (-dy > d && -dy > Math.abs(dx) * 0.6) { t.kind = 'jump'; this.touchLatched |= BTN.JUMP; }
  }
  private pUp(e: PointerEvent) {
    const t = this.touch;
    if (!t || t.id !== e.pointerId) return;
    if (!t.kind) this.touchLatched |= BTN.JUMP; // tap : saut court
    this.touch = null;
  }
  private updateTouch() {
    const t = this.touch;
    this.touchHeld = 0;
    if (t) {
      if (!t.kind && performance.now() - t.t0 >= this.view.touchDelay) { t.kind = 'jump'; this.touchLatched |= BTN.JUMP; }
      if (t.kind === 'jump') this.touchHeld = BTN.JUMP;
      else if (t.kind === 'slide') this.touchHeld = BTN.SLIDE;
    }
  }

  // --- manette (disposition standard)
  private pollPad() {
    this.padHeld = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const b = (i: number) => !!gp.buttons[i]?.pressed;
      const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
      let h = 0;
      if (ax < -0.4 || b(14)) h |= BTN.LEFT;
      if (ax > 0.4 || b(15)) h |= BTN.RIGHT;
      if (ay < -0.5 || b(12)) h |= BTN.UP;
      if (ay > 0.5 || b(13)) h |= BTN.DOWN;
      if (b(0)) h |= BTN.JUMP;
      if (b(1) || b(6) || b(7)) h |= BTN.SLIDE;
      if (b(2)) h |= BTN.DASH;
      if (b(5) || b(4)) h |= BTN.GRAPPLE;
      if (b(9) && !this.padStartPrev) this.onAction('restart');
      if (b(8) && !this.padSelectPrev) this.onAction('panel');
      this.padStartPrev = b(9); this.padSelectPrev = b(8);
      if (h) { this.device = 'manette'; this.first(); }
      this.padHeld |= h;
      break;
    }
  }

  /** À appeler une fois par image affichée. */
  poll() {
    this.pollPad();
    this.updateTouch();
  }

  /** Boutons pour une image de simulation. */
  sample(): number {
    if (this.force !== null) return this.force;
    let b = this.held | this.latched | this.padHeld | this.touchHeld | this.touchLatched;
    this.latched = 0;
    this.touchLatched = 0;
    if (this.device === 'tactile') b |= BTN.RIGHT; // course automatique
    return b;
  }

  get touchActive() { return this.device === 'tactile'; }
}
