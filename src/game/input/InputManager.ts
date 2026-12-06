import type { InputState } from '../types/GameTypes.js';

export type InputAction = keyof InputState;
export type BindingSlot = 0 | 1;
export type KeyBindings = Record<InputAction, [string | null, string | null]>;
type KeyBindingMap = Partial<Record<InputAction, string | readonly (string | null)[]>>;

export const INPUT_ACTIONS: readonly InputAction[] = [
  'accelerate',
  'brake',
  'left',
  'right',
  'drift',
  'nitro',
];

const DEFAULT_KEY_BINDINGS = {
  accelerate: ['w', 'arrowup'],
  brake: ['s', 'arrowdown'],
  left: ['a', 'arrowleft'],
  right: ['d', 'arrowright'],
  drift: [' ', null],
  nitro: ['shift', null],
} as const;

const NAVIGATION_KEYS = new Set([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

export interface InputManagerCallbacks {
  readonly onEscape?: () => void;
  readonly onCameraChange?: () => void;
  readonly onResetVehicle?: () => void;
  readonly onTogglePerformance?: () => void;
  readonly onFocusLost?: () => void;
  readonly readBindings?: () => KeyBindingMap;
}

export function normalizeKey(key: unknown): string | null {
  if (typeof key !== 'string') return null;
  if (key === ' ' || /^(space|spacebar)$/i.test(key)) return ' ';
  return key.trim().toLowerCase() || null;
}

/** Upgrade a legacy string to slot one, and add free default alternates without stealing saved keys. */
export function normalizeKeyBindings(value: unknown): KeyBindings {
  const saved = value && typeof value === 'object' ? value as KeyBindingMap : {};
  const bindings = {} as KeyBindings;
  const occupied = new Set<string>();
  const claim = (key: unknown): string | null => {
    const token = normalizeKey(key);
    if (token === null || occupied.has(token)) return null;
    occupied.add(token);
    return token;
  };
  for (const action of INPUT_ACTIONS) {
    const entry = saved[action];
    bindings[action] = Array.isArray(entry)
      ? [claim(entry[0]), claim(entry[1])]
      : [claim(entry), null];
  }
  for (const action of INPUT_ACTIONS) {
    const entry = saved[action];
    if (Array.isArray(entry)) continue;
    if (!normalizeKey(entry)) bindings[action][0] = claim(DEFAULT_KEY_BINDINGS[action][0]);
    bindings[action][1] = claim(DEFAULT_KEY_BINDINGS[action][1]);
  }
  return bindings;
}

/** Moving a used key swaps the affected slots, including slots within the same action. */
export function setKeyBinding(bindings: KeyBindings, action: InputAction, slot: BindingSlot, key: string | null): void {
  if (key !== null && bindings[action][slot] !== key) {
    for (const other of INPUT_ACTIONS) {
      const otherSlot = bindings[other].indexOf(key);
      if (otherSlot === 0 || otherSlot === 1) bindings[other][otherSlot] = bindings[action][slot];
    }
  }
  bindings[action][slot] = key;
}

/** Converts KeyboardEvent.code into the same tokens used by saved key bindings. */
function normalizeCode(code: string): string | null {
  if (code === 'Space') return ' ';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'control';
  if (code === 'AltLeft' || code === 'AltRight') return 'alt';
  if (code === 'MetaLeft' || code === 'MetaRight') return 'meta';
  return normalizeKey(code);
}

function eventTokens(event: KeyboardEvent): readonly string[] {
  const key = normalizeKey(event.key);
  const code = event.code ? normalizeCode(event.code) : null;
  if (!key) return code ? [code] : [];
  return code && code !== key ? [key, code] : [key];
}

function physicalKeyId(event: KeyboardEvent, tokens: readonly string[]): string {
  return event.code || tokens[0] || '';
}

function isEditableTarget(target: EventTarget | null, key: string): boolean {
  if (target === null || typeof target !== 'object' || !('tagName' in target)) return false;
  const element = target as HTMLElement;
  const tagName = typeof element.tagName === 'string' ? element.tagName.toLowerCase() : '';
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || element.isContentEditable === true
    || (key !== 'escape' && tagName === 'button' && !!element.closest?.('#settingsScreen'));
}

/**
 * Tracks physical keys independently. Actions are derived from all currently
 * pressed keys, so releasing W cannot accidentally clear a still-held D key.
 */
export class InputManager {
  /** Stable object reference read by the fixed-step game loop. */
  public readonly state: InputState = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
  };

  private attached = false;
  private focusLost = false;
  private callbacks: InputManagerCallbacks = {};
  private readonly pressedPhysicalKeys = new Set<string>();
  private readonly tokensByPhysicalKey = new Map<string, readonly string[]>();
  private readonly pressedTokenCounts = new Map<string, number>();

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const tokens = eventTokens(event);
    if (tokens.length === 0) return;

    const bindings = this.readBindings();
    const boundTokens = new Set(Object.values(bindings).flat());
    const editable = isEditableTarget(event.target, tokens[0]);
    if (!editable && (tokens.some(token => boundTokens.has(token)) || tokens.some(token => NAVIGATION_KEYS.has(token)))) {
      event.preventDefault();
    }

    // UI controls retain their native keyboard behavior. The key-up path still
    // removes previously held keys if focus moves into an editable control.
    if (editable) return;

    const physicalId = physicalKeyId(event, tokens);
    const wasPressed = this.pressedPhysicalKeys.has(physicalId);
    if (!wasPressed) {
      this.pressedPhysicalKeys.add(physicalId);
      this.tokensByPhysicalKey.set(physicalId, tokens);
      for (const token of tokens) {
        this.pressedTokenCounts.set(token, (this.pressedTokenCounts.get(token) ?? 0) + 1);
      }
      this.syncActionState(bindings);
    }

    // Key repeat maintains the held state but must not repeat one-shot actions.
    if (wasPressed || event.repeat) return;

    const primaryKey = tokens[0];
    switch (primaryKey) {
      case 'escape': this.callbacks.onEscape?.(); break;
      case 'c': this.callbacks.onCameraChange?.(); break;
      case 'r': this.callbacks.onResetVehicle?.(); break;
      case 'f3': this.callbacks.onTogglePerformance?.(); break;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    const tokens = eventTokens(event);
    if (tokens.length === 0) return;

    const physicalId = physicalKeyId(event, tokens);
    const registeredTokens = this.tokensByPhysicalKey.get(physicalId) ?? tokens;
    if (this.pressedPhysicalKeys.delete(physicalId)) {
      this.tokensByPhysicalKey.delete(physicalId);
      for (const token of registeredTokens) {
        const remaining = (this.pressedTokenCounts.get(token) ?? 1) - 1;
        if (remaining > 0) this.pressedTokenCounts.set(token, remaining);
        else this.pressedTokenCounts.delete(token);
      }
    }
    this.syncActionState(this.readBindings());
  };

  private readonly handleFocusLost = (): void => {
    const shouldNotify = !this.focusLost;
    this.focusLost = true;
    this.clear();
    if (shouldNotify) this.callbacks.onFocusLost?.();
  };

  private readonly handleFocusGained = (): void => {
    this.focusLost = false;
    this.clear();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) this.handleFocusLost();
    else this.handleFocusGained();
  };

  private readBindings(): KeyBindings {
    try {
      return normalizeKeyBindings(this.callbacks.readBindings?.() ?? window.__UR_SETTINGS__?.read());
    } catch {
      return normalizeKeyBindings(undefined);
    }
  }

  private syncActionState(bindings: KeyBindings): void {
    for (const action of INPUT_ACTIONS) {
      this.state[action] = bindings[action].some(key => key !== null && this.pressedTokenCounts.has(key));
    }
  }

  public attach(callbacks: InputManagerCallbacks = {}): void {
    this.callbacks = callbacks;
    if (this.attached) {
      this.syncActionState(this.readBindings());
      return;
    }

    // Capture phase prevents unrelated bubbling handlers from swallowing a key.
    // SettingsBridge's earlier capture listener intentionally intercepts keys
    // only while the user is rebinding a control.
    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('keyup', this.handleKeyUp, true);
    window.addEventListener('blur', this.handleFocusLost);
    window.addEventListener('focus', this.handleFocusGained);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.attached = true;
    this.syncActionState(this.readBindings());
  }

  public clear(): void {
    this.pressedPhysicalKeys.clear();
    this.tokensByPhysicalKey.clear();
    this.pressedTokenCounts.clear();
    for (const action of INPUT_ACTIONS) this.state[action] = false;
  }

  public get pressedKeyCount(): number {
    return this.pressedPhysicalKeys.size;
  }

  public dispose(): void {
    if (this.attached) {
      window.removeEventListener('keydown', this.handleKeyDown, true);
      window.removeEventListener('keyup', this.handleKeyUp, true);
      window.removeEventListener('blur', this.handleFocusLost);
      window.removeEventListener('focus', this.handleFocusGained);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.clear();
    this.callbacks = {};
    this.attached = false;
    this.focusLost = false;
  }
}
