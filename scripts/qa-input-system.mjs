import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');

class FakeEventTarget {
  listeners = new Map();

  addEventListener(type, callback, options = false) {
    const current = this.listeners.get(type) ?? [];
    if (!current.some(item => item.callback === callback && Boolean(item.capture) === Boolean(options === true || options?.capture))) {
      current.push({ callback, capture: options === true || Boolean(options?.capture) });
      this.listeners.set(type, current);
    }
  }

  removeEventListener(type, callback, options = false) {
    const capture = options === true || Boolean(options?.capture);
    const current = this.listeners.get(type) ?? [];
    this.listeners.set(type, current.filter(item => item.callback !== callback || item.capture !== capture));
  }

  dispatch(type, event = {}) {
    event.type = type;
    event.target ??= this;
    event.defaultPrevented ??= false;
    event.preventDefault ??= () => { event.defaultPrevented = true; };
    for (const item of [...(this.listeners.get(type) ?? [])]) item.callback(event);
    return event;
  }

  listenerCount(type) { return (this.listeners.get(type) ?? []).length; }
}

function loadTypeScriptModule(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      strict: true,
      esModuleInterop: true,
    },
    reportDiagnostics: true,
  });
  const errors = (result.diagnostics ?? []).filter(item => item.category === ts.DiagnosticCategory.Error);
  assert.deepEqual(errors, [], `TypeScript transpile errors in ${relativePath}`);
  const module = { exports: {} };
  const execute = new Function('exports', 'require', 'module', '__filename', '__dirname', result.outputText);
  execute(module.exports, require, module, filename, path.dirname(filename));
  return module.exports;
}

const fakeWindow = new FakeEventTarget();
const fakeDocument = new FakeEventTarget();
fakeDocument.hidden = false;
fakeWindow.__UR_SETTINGS__ = {
  read: () => ({ accelerate: 'w', brake: 's', left: 'a', right: 'd', drift: ' ', nitro: 'shift' }),
};
globalThis.window = fakeWindow;
globalThis.document = fakeDocument;

const { InputManager, normalizeKeyBindings, setKeyBinding } = loadTypeScriptModule('src/game/input/InputManager.ts');
const { resolveVehicleInput } = loadTypeScriptModule('src/game/vehicles/VehicleController.ts');
const { FixedTimestepLoop } = loadTypeScriptModule('src/game/core/GameLoop.ts');
const input = new InputManager();
let focusLostCount = 0;
let cameraShortcutCount = 0;
input.attach({ onFocusLost: () => { focusLostCount += 1; }, onCameraChange: () => { cameraShortcutCount += 1; } });

function keyDown(key, code, options = {}) {
  return fakeWindow.dispatch('keydown', { key, code, repeat: Boolean(options.repeat), target: options.target ?? { tagName: 'BODY' } });
}
function keyUp(key, code, options = {}) {
  return fakeWindow.dispatch('keyup', { key, code, target: options.target ?? { tagName: 'BODY' } });
}
function reset() {
  input.clear();
}
function expectControls(expected, label) {
  const actual = resolveVehicleInput(input.state);
  assert.deepEqual(actual, expected, label);
}
const neutral = { throttle: false, brake: false, hardBrake: false, steering: 0, drift: false, nitro: false };
const tests = [];
function test(name, fn) {
  fn();
  tests.push(name);
  console.log(`PASS ${name}`);
}

const basicCases = [
  { name: 'W only accelerates', keys: [['w', 'KeyW']], expected: { ...neutral, throttle: true } },
  { name: 'A only steers left', keys: [['a', 'KeyA']], expected: { ...neutral, steering: -1 } },
  { name: 'D only steers right', keys: [['d', 'KeyD']], expected: { ...neutral, steering: 1 } },
  { name: 'S only brakes', keys: [['s', 'KeyS']], expected: { ...neutral, brake: true } },
  { name: 'W+A keeps throttle and left steering independent', keys: [['w', 'KeyW'], ['a', 'KeyA']], expected: { ...neutral, throttle: true, steering: -1 } },
  { name: 'W+D keeps throttle and right steering independent', keys: [['w', 'KeyW'], ['d', 'KeyD']], expected: { ...neutral, throttle: true, steering: 1 } },
  { name: 'S+A keeps braking and left steering independent', keys: [['s', 'KeyS'], ['a', 'KeyA']], expected: { ...neutral, brake: true, steering: -1 } },
  { name: 'S+D keeps braking and right steering independent', keys: [['s', 'KeyS'], ['d', 'KeyD']], expected: { ...neutral, brake: true, steering: 1 } },
  { name: 'W+A+D keeps throttle and neutralizes opposed steering', keys: [['w', 'KeyW'], ['a', 'KeyA'], ['d', 'KeyD']], expected: { ...neutral, throttle: true } },
  { name: 'W+S prioritizes hard braking', keys: [['w', 'KeyW'], ['s', 'KeyS']], expected: { ...neutral, brake: true, hardBrake: true } },
  { name: 'W+Down+Space+D keeps drift and steering during hard braking', keys: [['w', 'KeyW'], ['ArrowDown', 'ArrowDown'], [' ', 'Space'], ['d', 'KeyD']], expected: { ...neutral, brake: true, hardBrake: true, drift: true, steering: 1 } },
  { name: 'W+Down+D hard brakes while steering right', keys: [['w', 'KeyW'], ['ArrowDown', 'ArrowDown'], ['d', 'KeyD']], expected: { ...neutral, brake: true, hardBrake: true, steering: 1 } },
  { name: 'A+D neutralizes opposed steering inputs', keys: [['a', 'KeyA'], ['d', 'KeyD']], expected: neutral },
];

for (const item of basicCases) {
  test(item.name, () => {
    reset();
    for (const [key, code] of item.keys) keyDown(key, code);
    expectControls(item.expected, item.name);
    reset();
    expectControls(neutral, `${item.name}: released`);
  });
}

test('W+D works regardless of keydown order', () => {
  reset(); keyDown('d', 'KeyD'); keyDown('w', 'KeyW');
  expectControls({ ...neutral, throttle: true, steering: 1 }, 'D then W');
  keyUp('d', 'KeyD'); expectControls({ ...neutral, throttle: true }, 'W remains after D release');
  keyUp('w', 'KeyW');
});

test('bound control keys prevent browser defaults while focused on the game', () => {
  reset();
  const event = keyDown('w', 'KeyW');
  assert.equal(event.defaultPrevented, true);
  keyUp('w', 'KeyW');
});

test('releasing W while D remains held preserves right steering', () => {
  reset(); keyDown('w', 'KeyW'); keyDown('d', 'KeyD'); keyUp('w', 'KeyW');
  expectControls({ ...neutral, steering: 1 }, 'D should remain active');
  keyUp('d', 'KeyD'); expectControls(neutral, 'all keys released');
});

test('releasing D while W remains held preserves acceleration', () => {
  reset(); keyDown('w', 'KeyW'); keyDown('d', 'KeyD'); keyUp('d', 'KeyD');
  expectControls({ ...neutral, throttle: true }, 'W should remain active');
  keyUp('w', 'KeyW'); expectControls(neutral, 'all keys released');
});

test('key repeat does not duplicate physical keys or one-shot shortcuts', () => {
  reset(); keyDown('c', 'KeyC'); keyDown('c', 'KeyC', { repeat: true });
  assert.equal(cameraShortcutCount, 1);
  assert.equal(input.pressedKeyCount, 1);
  keyUp('c', 'KeyC');
});

test('window blur clears all held keys and notifies once', () => {
  reset(); keyDown('w', 'KeyW'); keyDown('d', 'KeyD');
  fakeWindow.dispatch('blur');
  expectControls(neutral, 'blur clears controls');
  assert.equal(input.pressedKeyCount, 0);
  fakeDocument.hidden = true; fakeDocument.dispatch('visibilitychange');
  assert.equal(focusLostCount, 1, 'blur + hidden must not notify twice');
  fakeDocument.hidden = false; fakeDocument.dispatch('visibilitychange');
  keyDown('w', 'KeyW'); expectControls({ ...neutral, throttle: true }, 'input resumes after focus');
  reset();
});

test('editable UI controls do not steal gameplay input', () => {
  reset(); keyDown('w', 'KeyW', { target: { tagName: 'INPUT' } });
  expectControls(neutral, 'input element must retain native keyboard behavior');
});

test('a focused settings button retains native Space activation', () => {
  reset();
  const button = { tagName: 'BUTTON', closest: selector => selector === '#settingsScreen' ? {} : null };
  assert.equal(keyDown(' ', 'Space', { target: button }).defaultPrevented, false);
  expectControls(neutral, 'Space on a settings button does not drive');
});

test('custom key bindings are read dynamically and support physical key codes', () => {
  reset();
  fakeWindow.__UR_SETTINGS__.read = () => ({ accelerate: 'i', brake: 'k', left: 'j', right: 'l', drift: ' ', nitro: 'shift' });
  keyDown('i', 'KeyI'); keyDown('l', 'KeyL');
  expectControls({ ...neutral, throttle: true, steering: 1 }, 'remapped I+L');
  keyUp('i', 'KeyI'); keyUp('l', 'KeyL');
  fakeWindow.__UR_SETTINGS__.read = () => ({ accelerate: 'w', brake: 's', left: 'a', right: 'd', drift: ' ', nitro: 'shift' });
});

test('arrow keys are full alternatives for the four default driving controls', () => {
  for (const [key, expected] of [
    ['ArrowUp', { ...neutral, throttle: true }], ['ArrowDown', { ...neutral, brake: true }],
    ['ArrowLeft', { ...neutral, steering: -1 }], ['ArrowRight', { ...neutral, steering: 1 }],
  ]) {
    reset();
    assert.equal(keyDown(key, key).defaultPrevented, true);
    expectControls(expected, key);
    keyUp(key, key);
    expectControls(neutral, key + ' released');
  }
});
test('either acceleration key keeps the action held until both are released', () => {
  for (const first of ['w', 'ArrowUp']) {
    reset();
    keyDown('w', 'KeyW'); keyDown('ArrowUp', 'ArrowUp'); keyDown('a', 'KeyA');
    keyUp(first, first === 'w' ? 'KeyW' : first);
    expectControls({ ...neutral, throttle: true, steering: -1 }, 'remaining acceleration binding');
    const last = first === 'w' ? 'ArrowUp' : 'w';
    keyUp(last, last === 'w' ? 'KeyW' : last);
    expectControls({ ...neutral, steering: -1 }, 'both acceleration keys released');
  }
  reset();
});
test('legacy bindings keep their keys and get only unused default alternates', () => {
  const map = normalizeKeyBindings({ accelerate: 'i', right: 'ArrowUp', drift: 'Spacebar' });
  assert.deepEqual(map.accelerate, ['i', null]);
  assert.deepEqual(map.right, ['arrowup', 'arrowright']);
  assert.deepEqual(map.brake, ['s', 'arrowdown']);
  assert.deepEqual(map.drift, [' ', null]);
});
test('reassigning a used key swaps slots without enabling conflicting actions', () => {
  const map = normalizeKeyBindings(null);
  setKeyBinding(map, 'accelerate', 1, 'arrowleft');
  assert.deepEqual(map.accelerate, ['w', 'arrowleft']);
  assert.deepEqual(map.left, ['a', 'arrowup']);
  setKeyBinding(map, 'accelerate', 1, 'w');
  assert.deepEqual(map.accelerate, ['arrowleft', 'w']);
});
test('both configurable slots and cleared slots survive storage round trips', () => {
  const previous = fakeWindow.__UR_SETTINGS__.read;
  const map = normalizeKeyBindings({ accelerate: ['i', 'q'], left: [null, null] });
  setKeyBinding(map, 'accelerate', 0, null);
  fakeWindow.__UR_SETTINGS__.read = () => JSON.parse(JSON.stringify(map));
  try {
    reset();
    for (const [key, code] of [['i', 'KeyI'], ['w', 'KeyW'], ['a', 'KeyA'], ['ArrowUp', 'ArrowUp'], ['ArrowLeft', 'ArrowLeft']]) keyDown(key, code);
    expectControls(neutral, 'cleared and replaced options stay inactive');
    keyDown('ㅂ', 'KeyQ');
    expectControls({ ...neutral, throttle: true }, 'secondary binding works through the physical key code');
    keyUp('q', 'KeyQ');
    expectControls(neutral, 'release clears the normalized physical key');
  } finally {
    reset();
    fakeWindow.__UR_SETTINGS__.read = previous;
  }
});

test('drift and nitro remain independent from steering and throttle axes', () => {
  reset(); keyDown('w', 'KeyW'); keyDown('d', 'KeyD'); keyDown(' ', 'Space'); keyDown('Shift', 'ShiftLeft');
  expectControls({ throttle: true, brake: false, hardBrake: false, steering: 1, drift: true, nitro: true }, 'W+D+drift+nitro');
  reset();
});

test('attach is idempotent and dispose removes listeners', () => {
  input.attach();
  assert.equal(fakeWindow.listenerCount('keydown'), 1);
  assert.equal(fakeWindow.listenerCount('keyup'), 1);
  input.dispose();
  assert.equal(fakeWindow.listenerCount('keydown'), 0);
  assert.equal(fakeWindow.listenerCount('keyup'), 0);
  assert.equal(fakeWindow.listenerCount('blur'), 0);
  assert.equal(fakeWindow.listenerCount('focus'), 0);
  assert.equal(fakeDocument.listenerCount('visibilitychange'), 0);
  expectControls(neutral, 'dispose clears state');
});

test('fixed timestep runs two physics steps for a 60Hz frame', () => {
  const loop = new FixedTimestepLoop(1 / 120, 12);
  let steps = 0;
  const count = loop.advance(1 / 60, () => { steps += 1; }, () => true);
  assert.equal(count, 2);
  assert.equal(steps, 2);
});

test('fixed timestep bounds catch-up work after a long frame', () => {
  const loop = new FixedTimestepLoop(1 / 120, 12);
  let steps = 0;
  const count = loop.advance(1, () => { steps += 1; }, () => true);
  assert.equal(count, 12);
  assert.equal(steps, 12);
  assert.ok(loop.interpolationAlpha >= 0 && loop.interpolationAlpha <= 1);
});

console.log(`\n${tests.length}/${tests.length} input/engine tests passed.`);
