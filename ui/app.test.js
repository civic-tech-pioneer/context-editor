// app.js against a fake page: the timers, the watane bridge and the DOM are stubs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CE = require('./model.js');

function fakeElement() {
  const e = {
    children: [], attrs: {}, listeners: {}, textContent: '', value: '', hidden: false, className: '', dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute(k, v) { e.attrs[k] = v; },
    appendChild(c) { e.children.push(c); return c; },
    replaceChildren(...cs) { e.children = cs; },
    addEventListener(t, f) { e.listeners[t] = f; },
    scrollIntoView() {},
    get lastElementChild() { return e.children[e.children.length - 1] || null; },
  };
  return e;
}

function page(calls) {
  const els = new Map();
  const timers = [];
  let onMessage = null;
  const document = {
    getElementById(id) { if (!els.has(id)) els.set(id, fakeElement()); return els.get(id); },
    createElement: fakeElement,
    createElementNS: fakeElement,
    querySelectorAll: () => [],
  };
  const watane = {
    call: (fn, args) => calls(fn.replace(/^api\./, ''), args),
    on: (f) => { onMessage = f; },
  };
  const ctx = { document, watane, CE, setTimeout: (f) => { timers.push(f); return timers.length; }, Date, Map, Set, String };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), ctx);
  const tick = () => new Promise((r) => setImmediate(r));
  return {
    alert: () => document.getElementById('alert').textContent,
    element: (id) => document.getElementById(id),
    changed: async () => { onMessage({ type: 'changed' }); await tick(); },
    runTimers: async () => { const fs = timers.splice(0); for (const f of fs) await f(); await tick(); },
  };
}

const snapshot = (pending) => ({ log: [], changes: [], fragments: [], relations: [], focus: [], pending });

test('a failed settle keeps its message after the next view succeeds', async () => {
  let views = 0;
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: snapshot(views++ === 0 ? 1 : 0) };
    if (fn === 'settle') return { err: 'settle broke' };
    throw new Error('unexpected call ' + fn);
  });
  await p.changed();
  assert.strictEqual(p.alert(), '');
  await p.runTimers();
  assert.strictEqual(views, 2);
  assert.match(p.alert(), /settle broke/);
});


test('ac2_replay_returns_to_present_before_submit', async () => {
  const calls = [];
  const snap = { ...snapshot(false), log: [
    { seq: 1, text: 'first', state: 'translated', changes: [] },
    { seq: 2, text: 'second', state: 'translated', changes: [] },
  ] };
  const p = page(async (fn, args) => {
    calls.push({ fn, args });
    if (fn === 'view') return { ok: snap };
    if (fn === 'submit') {
      assert.strictEqual(p.element('replay-label').textContent, 'Present');
      return { ok: 3 };
    }
    throw new Error(fn);
  });
  await p.changed();
  const replay = p.element('replay');
  replay.value = '1'; replay.listeners.input({ target: replay });
  assert.strictEqual(p.element('replay-label').textContent, 'After utterance 1');
  p.element('say').value = 'third';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  assert.strictEqual(calls.filter((c) => c.fn === 'submit').length, 1);
  assert.strictEqual(p.element('replay-label').textContent, 'Present');
});
