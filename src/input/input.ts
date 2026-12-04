// Entrées : clavier, manette (Gamepad API) et tactile → un entier de bits par image de simulation.
// Les appuis très courts (plus brefs qu'une image) sont mémorisés pour ne jamais être perdus.
// Tactile, deux schémas à comparer :
//  0 = pad à deux pouces : moitié gauche = stick (glisser), moitié droite = saut (maintenir = plus haut)
//  1 = course automatique à une main : toucher = saut, glisser = dash dans cette direction, glisser vers le bas = glissade
import { BTN } from '../sim/input';
import type { ViewParams } from '../render/presentation';

export type Device = 'clavier' | 'manette' | 'tactile';

const KEYS: Record<string, number> = {
  ArrowLeft: BTN.LEFT, KeyA: BTN.LEFT, // KeyA = Q en AZERTY (position physique)
  ArrowRight: BTN.RIGHT, KeyD: BTN.RIGHT,
  ArrowUp: BTN.UP, KeyW: BTN.UP, // KeyW = Z en AZERTY
  ArrowDown: BTN.DOWN, KeyS: BTN.DOWN,
  Space: BTN.JUMP, KeyC: BTN.JUMP, KeyK: BTN.JUMP,
  ShiftLeft: BTN.SLIDE, ShiftRight: BTN.SLIDE, KeyJ: BTN.SLIDE,
  KeyX: BTN.DASH, KeyL: BTN.DASH,
  KeyV: BTN.GRAPPLE, KeyI: BTN.GRAPPLE,
};

interface TouchPtr { id: number; x0: number; y0: number; x: number; y: number; t0: number; role: 'stick' | 'jump' | 'dash' | 'hook' | 'auto'; kind: '' | 'jump' | 'slide' | 'dash' }

export interface TouchUi { stick: { x0: number; y0: number; x: number; y: number } | null; jump: boolean; dash: boolean; hook: boolean; scheme: number }

/** Boutons du pad (px CSS depuis le coin bas-droit) : une touche sur la moitié droite va au plus proche. */
export const PAD_JUMP = { dx: 75, dy: 75, r: 44 }, PAD_DASH = { dx: 190, dy: 120, r: 38 }, PAD_HOOK = { dx: 95, dy: 200, r: 36 };

export class Input {
  device: Device = 'clavier';
  /** Sens de la course automatique (tactile, schéma 1) : s'inverse après un rebond mural. */
  autoDir = 1;
  /** Course auto : un anneau est à portée (mis à jour par la boucle) → toucher = grappin. */
  canGrapple = false;
  private held = 0;
  private latched = 0;
  private padHeld = 0;
  private touches = new Map<number, TouchPtr>();
  private touchHeld = 0;
  private touchLatched = 0;
  private dashDirBits = 0; // direction d'un dash tactile par glissement, tenue quelques images
  private dashHold = 0;
  onAction: (a: 'restart' | 'panel' | 'replay' | 'ghost' | 'slowmo') => void = () => {};
  onFirstInput: () => void = () => {};
  private started = false;
  private padStartPrev = false;
  private padSelectPrev = false;

  constructor(el: HTMLElement, private view: ViewParams) {
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => this.keyUp(e));
    addEventListener('blur', () => { this.held = 0; this.touches.clear(); });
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
    if ((e.target as HTMLElement)?.closest?.('.lil-gui')) return;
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

  // --- tactile
  private pDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && !location.search.includes('touch')) return;
    e.preventDefault();
    this.device = 'tactile';
    this.first();
    const auto = this.view.touchScheme === 1;
    let role: TouchPtr['role'] = auto ? 'auto' : e.clientX < innerWidth / 2 ? 'stick' : 'jump';
    if (role === 'jump') {
      const d = (b: { dx: number; dy: number }) => Math.hypot(e.clientX - (innerWidth - b.dx), e.clientY - (innerHeight - b.dy));
      const dj = d(PAD_JUMP), dd = d(PAD_DASH), dh = d(PAD_HOOK);
      if (dd < dj && dd <= dh) role = 'dash';
      else if (dh < dj && dh < dd) role = 'hook';
    }
    if (role === 'auto' && this.canGrapple) role = 'hook';
    for (const t of this.touches.values()) if (t.role === role && role === 'stick') return; // un seul stick
    if (role === 'jump') this.touchLatched |= BTN.JUMP;
    if (role === 'dash') this.touchLatched |= BTN.DASH;
    this.touches.set(e.pointerId, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), role, kind: '' });
  }
  private pMove(e: PointerEvent) {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    t.x = e.clientX; t.y = e.clientY;
    if (t.role === 'auto' && !t.kind) {
      const dx = t.x - t.x0, dy = t.y - t.y0, d = this.view.swipeDist;
      if (Math.hypot(dx, dy) > d) {
        // direction du glissement arrondie à 8 directions ; tout droit vers le bas = glissade
        const sx = Math.abs(dx) > Math.abs(dy) * 0.414 ? Math.sign(dx) : 0;
        const sy = Math.abs(dy) > Math.abs(dx) * 0.414 ? Math.sign(dy) : 0;
        if (sx === 0 && sy > 0) t.kind = 'slide';
        else {
          t.kind = 'dash';
          this.dashDirBits = (sx > 0 ? BTN.RIGHT : sx < 0 ? BTN.LEFT : 0) | (sy > 0 ? BTN.DOWN : sy < 0 ? BTN.UP : 0);
          this.dashHold = 6;
          this.touchLatched |= BTN.DASH;
        }
      }
    }
  }
  private pUp(e: PointerEvent) {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    if (t.role === 'auto' && !t.kind) this.touchLatched |= BTN.JUMP; // tap : petit saut
    this.touches.delete(e.pointerId);
  }
  private updateTouch() {
    let b = 0;
    for (const t of this.touches.values()) {
      if (t.role === 'jump') b |= BTN.JUMP;
      else if (t.role === 'dash') continue; // appui ponctuel, déjà mémorisé
      else if (t.role === 'hook') b |= BTN.GRAPPLE;
      else if (t.role === 'stick') {
        const dx = t.x - t.x0, dy = t.y - t.y0, dz = this.view.padDeadzone;
        if (dx > dz) b |= BTN.RIGHT; else if (dx < -dz) b |= BTN.LEFT;
        if (dy > this.view.padDown) b |= BTN.DOWN; else if (dy < -this.view.padDown) b |= BTN.UP;
        // le stick suit le doigt s'il s'éloigne trop (pas besoin de revenir au centre)
        const max = dz * 3, len = Math.hypot(dx, dy);
        if (len > max) { t.x0 = t.x - (dx / len) * max; t.y0 = t.y - (dy / len) * max; }
      } else {
        if (!t.kind && performance.now() - t.t0 >= this.view.touchDelay) { t.kind = 'jump'; this.touchLatched |= BTN.JUMP; }
        if (t.kind === 'jump') b |= BTN.JUMP;
        else if (t.kind === 'slide') b |= BTN.SLIDE;
      }
    }
    this.touchHeld = b;
  }

  touchUi(): TouchUi {
    let stick: TouchUi['stick'] = null, jump = false, dash = false, hook = false;
    for (const t of this.touches.values()) {
      if (t.role === 'stick') stick = { x0: t.x0, y0: t.y0, x: t.x, y: t.y };
      if (t.role === 'jump') jump = true;
      if (t.role === 'dash') dash = true;
      if (t.role === 'hook') hook = true;
    }
    return { stick, jump, dash, hook, scheme: this.view.touchScheme };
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
      // stick : 8 secteurs égaux de 45° (une poussée « à droite » un peu inclinée reste à droite)
      if (Math.hypot(ax, ay) > 0.45) {
        const s = ((Math.round(Math.atan2(ay, ax) / (Math.PI / 4)) % 8) + 8) % 8; // 0 = droite, 2 = bas, 4 = gauche, 6 = haut
        if (s === 7 || s === 0 || s === 1) h |= BTN.RIGHT;
        if (s >= 3 && s <= 5) h |= BTN.LEFT;
        if (s >= 1 && s <= 3) h |= BTN.DOWN;
        if (s >= 5 && s <= 7) h |= BTN.UP;
      }
      if (b(14)) h |= BTN.LEFT;
      if (b(15)) h |= BTN.RIGHT;
      if (b(12)) h |= BTN.UP;
      if (b(13)) h |= BTN.DOWN;
      if (b(0) || b(3)) h |= BTN.JUMP;
      if (b(6) || b(7)) h |= BTN.SLIDE;
      if (b(2) || b(1)) h |= BTN.DASH;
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
    let b = this.held | this.latched | this.padHeld | this.touchHeld | this.touchLatched;
    this.latched = 0;
    this.touchLatched = 0;
    if (this.dashHold > 0) { this.dashHold--; b |= this.dashDirBits; } // pendant l'arrêt sur image, la direction compte
    else if (this.device === 'tactile' && this.view.touchScheme === 1 && !(b & (BTN.LEFT | BTN.RIGHT))) b |= this.autoDir > 0 ? BTN.RIGHT : BTN.LEFT; // course automatique
    return b;
  }
}
