// app.js against a fake page: the timers, the watane bridge and the DOM are stubs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CE = require('./model.js');
const replaySource = fs.readFileSync(path.join(__dirname, '../logic/src/replay_fixture.rs'), 'utf8');
const replayViews = JSON.parse(replaySource.match(/r###"([\s\S]*)"###/)[1]).views;

function fakeElement() {
  const e = {
    children: [], attrs: {}, listeners: {}, textContent: '', value: '', hidden: false, className: '', dataset: {},
    classes: new Set(),
    classList: { toggle(name, on) { if (on) e.classes.add(name); else e.classes.delete(name); }, add(name) { e.classes.add(name); }, remove(name) { e.classes.delete(name); } },
    setAttribute(k, v) { e.attrs[k] = v; if (k.startsWith('data-')) e.dataset[k.slice(5)] = v; if (k === 'class') e.classes = new Set(String(v).split(/\s+/)); },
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
    querySelectorAll(selector) {
      const all = [];
      const walk = (n) => { for (const c of n.children) { all.push(c); walk(c); } };
      for (const n of els.values()) walk(n);
      if (selector === '[data-id]') return all.filter((n) => n.dataset.id);
      if (selector === '.edge') return all.filter((n) => n.classes.has('edge'));
      return [];
    },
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
    nodes: (selector) => document.querySelectorAll(selector),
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


test('hover and focus mark relation endpoints and the exact version', async () => {
  const p = page(async (fn) => ({ ok: fn === 'view' ? replayViews[4] : null }));
  await p.changed();
  p.element('replay').value = '2';
  p.element('replay').listeners.input({ target: p.element('replay') });
  const row = p.element('log').children[0];
  row.listeners.mouseenter();
  const f4 = p.nodes('[data-id]').find((n) => n.dataset.id === 'f4' && n.classes.has('card'));
  assert.ok(f4.classes.has('touched'));
  row.listeners.mouseleave();
  assert.ok(!f4.classes.has('touched'));
  row.listeners.focus();
  assert.ok(f4.classes.has('touched'));
  p.element('replay').value = '2';
  p.element('replay').listeners.input({ target: p.element('replay') });
  assert.ok(p.element('log').children[3].classes.has('future'));
  p.element('log').children[3].listeners.mouseenter();
  assert.ok(!p.nodes('[data-id]').some((n) => n.classes.has('touched')));
});


test('history panel shows both causes and the changed words', async () => {
  const p = page(async (fn) => ({ ok: fn === 'view' ? replayViews[3] : null }));
  await p.changed();
  const card = p.nodes('[data-id]').find((n) => n.dataset.id === 'f4' && n.classes.has('card'));
  card.listeners.click();
  const panel = p.element('panel');
  const versions = panel.children.filter((n) => n.classes.has('version'));
  assert.strictEqual(versions.length, 2);
  const words = (n) => [n.textContent, ...n.children.flatMap(words)].join(' ');
  const history = words(panel);
  assert.match(history, /ten seconds/);
  assert.match(history, /thirty seconds/);
  assert.match(history, /Ten seconds is too ambitious/);
  assert.match(history, /New project: bike sharing/);
  assert.ok(versions[0].children.some((n) => n.classes.has('vdiff')));
});
