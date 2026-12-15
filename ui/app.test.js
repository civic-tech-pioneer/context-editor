// app.js against a fake page: the timers, the watane bridge and the DOM are stubs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CE = require('./model.js');
const replaySource = fs.readFileSync(path.join(__dirname, '../logic/src/replay_fixture.rs'), 'utf8');
const replayViews = JSON.parse(replaySource.match(/r###"([\s\S]*)"###/)[1]).views;

function fakeElement(tag) {
  const e = {
    tagName: tag, children: [], attrs: {}, listeners: {}, textContent: '', value: '', hidden: false, className: '', dataset: {},
    classes: new Set(),
    classList: { toggle(name, on) { if (on) e.classes.add(name); else e.classes.delete(name); }, add(name) { e.classes.add(name); }, remove(name) { e.classes.delete(name); } },
    setAttribute(k, v) { e.attrs[k] = v; if (k === 'value') e.value = v; if (k.startsWith('data-')) e.dataset[k.slice(5)] = v; if (k === 'class') e.classes = new Set(String(v).split(/\s+/)); },
    appendChild(c) { e.children.push(c); return c; },
    replaceChildren(...cs) { e.children = cs; },
    addEventListener(t, f) { e.listeners[t] = f; },
    scrollIntoView() {},
    get lastElementChild() { return e.children[e.children.length - 1] || null; },
  };
  return e;
}

function page(calls, clipboard = []) {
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
    call: (fn, args) => fn === 'api.recover' && !calls.recover ? Promise.resolve({ ok: null }) : calls(fn.replace(/^api\./, ''), args),
    on: (f) => { onMessage = f; },
  };
  const ctx = { document, watane, CE, navigator: { clipboard: { writeText: async (s) => clipboard.push(s) } }, setTimeout: (f) => { timers.push(f); return timers.length; }, Date, Map, Set, String };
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

test('regress_S465_trapped_turn_in_this_tab_is_recovered_with_retry', async () => {
  let recovered = false, submitted = false;
  const row = () => ({ seq: 1, text: 'first', state: recovered ? 'untranslated' : 'pending', cause: recovered ? 'This translation stopped before it could finish. Try again.' : null, changes: [], touched: [] });
  const calls = async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: submitted ? [row()] : [] } };
    if (fn === 'recover') { if (submitted) recovered = true; return { ok: submitted }; }
    if (fn === 'submit') { submitted = true; throw new Error('wasm trap: state write'); }
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  const li = p.element('log').children[0];
  assert.strictEqual(li.attrs['data-state'], 'untranslated', 'a trapped turn stays translating until a reload');
  assert.ok(li.children.some((n) => n.classes.has('retry')));
  assert.strictEqual(p.element('say').value, '', 'the stored line must be retried, not sent again');
  assert.match(p.alert(), /editor could not finish this action/i);
  assert.doesNotMatch(p.alert(), /wasm trap|state write/i);
});

test('adv_S516_trap_after_midturn_changed_skips_recovery', async () => {
  let recovered = false, submitted = false, trap;
  const held = new Promise((_, reject) => { trap = reject; });
  const row = () => ({ seq: 1, text: 'first', state: recovered ? 'untranslated' : 'pending', cause: recovered ? 'This translation stopped before it could finish. Try again.' : null, changes: [], touched: [] });
  const calls = async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: submitted ? [row()] : [] } };
    if (fn === 'recover') { if (submitted) recovered = true; return { ok: submitted }; }
    if (fn === 'submit') { submitted = true; return held; }
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  await p.changed();
  trap(new Error('wasm trap: state write'));
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(p.element('log').children[0].attrs['data-state'], 'untranslated');
});

test('F-TRN-6 a trapped retry recovers in the same page', async () => {
  let running = false, recovered = false;
  const row = () => ({ seq: 1, text: 'first', state: running && !recovered ? 'pending' : 'untranslated',
    cause: recovered ? 'This translation stopped before it could finish. Try again.' : 'The agent stopped. Try again.', changes: [], touched: [] });
  const calls = async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: [row()] } };
    if (fn === 'recover') { if (running) recovered = true; return { ok: recovered }; }
    if (fn === 'retry') { running = true; throw new Error('wasm trap: state write'); }
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  p.element('log').children[0].children.find((n) => n.classes.has('retry')).listeners.click();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  const li = p.element('log').children[0];
  assert.strictEqual(li.attrs['data-state'], 'untranslated');
  assert.ok(li.children.some((n) => n.classes.has('retry')));
});

test('P2.1 a recovered active line is not duplicated as a provisional row', async () => {
  let finish, started = false, recovered = false;
  const held = new Promise((resolve) => { finish = resolve; });
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: started && recovered ? [
      { seq: 1, text: 'yes', state: 'untranslated', cause: 'Try again.', changes: [], touched: [] }
    ] : [] } };
    if (fn === 'submit') { started = true; return { ok: await held }; }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  recovered = true;
  await p.changed();
  assert.deepStrictEqual(p.element('log').children.map((li) => Number(li.attrs['data-seq'])), [1]);
  finish(1);
});

test('regress_S465_repeat_line_hidden_while_translating', async () => {
  let finishFirst, firstDone = false, secondStarted = false;
  const first = new Promise((resolve) => { finishFirst = resolve; });
  const second = new Promise(() => {});
  const row = (seq, state) => ({ seq, text: 'yes', state, changes: [], touched: [] });
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: [
      ...(firstDone ? [row(1, 'translated')] : []), ...(secondStarted ? [row(2, 'pending')] : []),
    ] } };
    if (fn === 'submit') {
      if (!firstDone) { await first; firstDone = true; return { ok: 1 }; }
      secondStarted = true; return { ok: await second };
    }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  finishFirst();
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  assert.ok(secondStarted);
  assert.deepStrictEqual(p.element('log').children.map((li) => [Number(li.attrs['data-seq']), li.attrs['data-state']]),
    [[1, 'translated'], [2, 'pending']], 'the second "yes" vanished while it is translating');
});

test('P3.2 a new line repeating stored text still shows translating', async () => {
  let finish;
  const held = new Promise((resolve) => { finish = resolve; });
  const stored = { seq: 1, text: 'yes', state: 'translated', changes: [], touched: [] };
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: [stored] } };
    if (fn === 'submit') return { ok: await held };
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  assert.deepStrictEqual(p.element('log').children.map((li) => [Number(li.attrs['data-seq']), li.attrs['data-state']]),
    [[1, 'translated'], [2, 'pending']]);
  finish(2);
});

test('regress_S465_queued_twin_line_stays_visible_with_its_seq', async () => {
  let finish, started = false;
  const held = new Promise((resolve) => { finish = resolve; });
  const pending = { ...snapshot(true), log: [{ seq: 1, text: 'yes', state: 'pending', changes: [], touched: [] }] };
  const p = page(async (fn, args) => {
    if (fn === 'view') return { ok: started ? pending : snapshot(false) };
    if (fn === 'submit') { started = true; if (args.text === 'yes') return { ok: await held }; }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  assert.deepStrictEqual(p.element('log').children.map((li) => [Number(li.attrs['data-seq']), li.attrs['data-state']]),
    [[1, 'pending'], [2, 'queued']], 'the queued twin is visible on its first render');
  assert.match(p.element('log').children[1].children.map((n) => n.textContent).join(' '), /translating/,
    'F-TRN-7: the queued twin says translating on its first render');
  await p.changed();
  assert.deepStrictEqual(p.element('log').children.map((li) => [Number(li.attrs['data-seq']), li.attrs['data-state']]),
    [[1, 'pending'], [2, 'queued']]);
  finish(1);
});

test('F-VIEW-3 one completed turn reads api.view once when changed announces it', async () => {
  let views = 0;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const p = page(async (fn) => {
    if (fn === 'view') { views++; return { ok: snapshot(false) }; }
    if (fn === 'submit') { await held; return { ok: 1 }; }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'one';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  // This pins the real host ordering: changed arrives before the submit response is observed.
  release();
  await p.changed();
  for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(views, 2, 'initial read plus one read for the completed turn');
});

test('F-TRN-7 queued twin remains visible on the first render after handoff', async () => {
  let finishFirst, finishSecond, started = 0;
  const first = new Promise((resolve) => { finishFirst = resolve; });
  const second = new Promise((resolve) => { finishSecond = resolve; });
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: started ? [{seq:1,text:'yes',state:'translated',changes:[],touched:[]}] : [] } };
    if (fn === 'submit') { started++; return { ok: await (started === 1 ? first : second) }; }
    throw new Error(fn);
  });
  await p.changed();
  const log = p.element('log'), frames = [];
  const replace = log.replaceChildren.bind(log);
  log.replaceChildren = (...args) => { frames.push(log.children.map((li) => Number(li.attrs['data-seq']))); replace(...args); };
  for (let i = 0; i < 2; i++) {
    p.element('say').value = 'yes';
    await p.element('speak').listeners.submit({ preventDefault() {} });
  }
  const from = frames.length;
  finishFirst(1);
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(started, 2);
  assert.ok(frames.slice(from).every((ids) => ids.includes(2)), JSON.stringify(frames.slice(from)));
  finishSecond(2);
});

test('P2.5 a queued twin is restored if its own submit was never stored', async () => {
  let finish, submitted = 0, firstDone = false;
  const held = new Promise((resolve) => { finish = resolve; });
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: firstDone ? [
      { seq: 1, text: 'yes', state: 'translated', changes: [], touched: [] }
    ] : [] } };
    if (fn === 'submit') {
      submitted++;
      if (submitted === 1) { await held; firstDone = true; return { ok: 1 }; }
      throw new Error('request ended before the line was stored');
    }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  p.element('say').value = 'yes';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  finish(1);
  for (let i = 0; i < 7; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(p.element('say').value, 'yes');
});

test('P2.2 an opening change does not recover this page’s live turn', async () => {
  let finish, recoveries = 0;
  const held = new Promise((resolve) => { finish = resolve; });
  const calls = async (fn) => {
    if (fn === 'recover') { recoveries++; return { ok: false }; }
    if (fn === 'view') return { ok: snapshot(false) };
    if (fn === 'submit') return { ok: await held };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  await p.changed();
  assert.strictEqual(recoveries, 0);
  finish(1);
});

test('P2.6 the first read recovers before viewing the log', async () => {
  const order = [];
  const calls = async (fn) => {
    order.push(fn);
    if (fn === 'recover') return { ok: false };
    if (fn === 'view') return { ok: snapshot(false) };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  assert.deepStrictEqual(order, ['recover', 'view']);
});

test('P3.3 a state conflict has a plain alert without reload advice', async () => {
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: snapshot(false) };
    if (fn === 'submit') throw new Error('state key "s/13" changed after this call read it');
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(p.alert(), 'The editor could not finish this action. Try again.');
});

test('P3.3 a too-long refusal uses a plain sentence', async () => {
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: snapshot(false) };
    if (fn === 'submit') return { err: 'too_long: at most 8192 bytes' };
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'x';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(p.alert(), 'This line is too long (at most 8192 bytes).');
});

test('R3.1 a WIT submit refusal does not recover another tab’s turn', async () => {
  let recoveries = 0;
  const calls = async (fn) => {
    if (fn === 'recover') { recoveries++; return { ok: false }; }
    if (fn === 'view') return { ok: snapshot(false) };
    if (fn === 'submit') return { err: 'too_long: at most 8192 bytes' };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  p.element('say').value = 'x';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(recoveries, 1, 'a refusal must not run a second recovery');
});

test('R3.1 a WIT retry refusal does not recover another tab’s turn', async () => {
  let recoveries = 0;
  const row = { seq: 1, text: 'first', state: 'untranslated', cause: 'Try again.', changes: [], touched: [] };
  const calls = async (fn) => {
    if (fn === 'recover') { recoveries++; return { ok: false }; }
    if (fn === 'view') return { ok: { ...snapshot(false), log: [row] } };
    if (fn === 'retry') return { err: 'not_untranslated: line 1 is translated' };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  p.element('log').children[0].children.find((n) => n.classes.has('retry')).listeners.click();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.strictEqual(recoveries, 1, 'a retry refusal must not run a second recovery');
});

test('R3.2 changed during recovery does not start a second recovery', async () => {
  let release, recoveries = 0;
  const held = new Promise((resolve) => { release = resolve; });
  const calls = async (fn) => {
    if (fn === 'recover') { recoveries++; if (recoveries === 1) await held; return { ok: false }; }
    if (fn === 'view') return { ok: snapshot(false) };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  await p.changed();
  const seenWhileHeld = recoveries;
  release();
  assert.strictEqual(seenWhileHeld, 1, 'the second changed event started another recovery');
});

test('R3.2 a failed recovery is retried by the next read', async () => {
  let recoveries = 0;
  const calls = async (fn) => {
    if (fn === 'recover') { recoveries++; if (recoveries === 1) throw new Error('network ended'); return { ok: false }; }
    if (fn === 'view') return { ok: snapshot(false) };
    throw new Error(fn);
  };
  calls.recover = true;
  const p = page(calls);
  await p.changed();
  await p.changed();
  assert.strictEqual(recoveries, 2);
});

test('regress_S465_awaited_line_shows_translating_without_changed', async () => {
  let finish;
  const first = new Promise((resolve) => { finish = resolve; });
  let started = false;
  const pending = { ...snapshot(true), log: [{ seq: 1, text: 'first', state: 'pending', changes: [], touched: [] }] };
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: started ? pending : snapshot(false) };
    if (fn === 'submit') { started = true; return { ok: await first }; }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));
  // watane sends `changed` only when the call's chain completes, not at the mid-call commit.
  const text = (n) => [n.textContent, ...n.children.map(text)].join(' ');
  const shown = p.element('log').children.map(text).join(' ');
  finish(1);
  assert.match(shown, /first[\s\S]*translating/, 'the awaited line is not on the page: ' + JSON.stringify(shown));
});

test('F-TRN-7 retry shows translating and hides Retry until its call returns', async () => {
  let finish;
  const held = new Promise((resolve) => { finish = resolve; });
  const row = { seq: 1, text: 'first', state: 'untranslated', cause: 'Try again.', changes: [], touched: [] };
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: { ...snapshot(false), log: [row] } };
    if (fn === 'retry') return { ok: await held };
    throw new Error(fn);
  });
  await p.changed();
  p.element('log').children[0].children.find((n) => n.classes.has('retry')).listeners.click();
  const shown = p.element('log').children[0];
  assert.strictEqual(shown.attrs['data-state'], 'pending');
  assert.match(shown.children.map((n) => n.textContent).join(' '), /translating/);
  assert.ok(!shown.children.some((n) => n.classes.has('retry')));
  finish(true);
});

test('F-TRN-6 a failed awaited submit keeps its message after the next view succeeds', async () => {
  let views = 0;
  const p = page(async (fn) => {
    if (fn === 'view') { views++; return { ok: snapshot(false) }; }
    if (fn === 'submit') return { err: 'submit broke' };
    throw new Error('unexpected call ' + fn);
  });
  await p.changed();
  p.element('say').value = 'a line';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(views, 2);
  assert.match(p.alert(), /submit broke/);
  assert.strictEqual(p.element('say').value, 'a line');
});

test('F-TRN-3 F-TRN-7 F-VIEW-3 two quick lines await in order while replay and view respond', async () => {
  let finishFirst, enteredSecond = false, views = 0;
  const first = new Promise((resolve) => { finishFirst = resolve; });
  const calls = [];
  const initial = snapshot(false);
  const pending = { ...snapshot(true), log: [{ seq: 1, text: 'first', state: 'pending', changes: [], touched: [] }] };
  const applied = { ...snapshot(false), log: [{ seq: 1, text: 'first', state: 'translated', changes: [], touched: [] }] };
  const p = page(async (fn, args) => {
    if (fn === 'view') { views++; return { ok: views === 1 ? initial : views === 2 ? pending : applied }; }
    if (fn === 'submit') {
      calls.push(args.text);
      if (args.text === 'first') return { ok: await first };
      enteredSecond = true; return { ok: 2 };
    }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'first';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  p.element('say').value = 'second';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  assert.deepStrictEqual(calls, ['first']);
  assert.match(p.element('log').children.at(-1).textContent + p.element('log').children.at(-1).children.map((n) => n.textContent).join(' '), /second/);
  await p.changed();
  assert.match(p.element('log').children[0].children.map((n) => n.textContent).join(' '), /translating/);
  p.element('replay').value = '0'; p.element('replay').listeners.input({ target: p.element('replay') });
  assert.strictEqual(p.element('replay-label').textContent, 'Before the first utterance');
  assert.strictEqual(enteredSecond, false);
  await p.runTimers(); // visual mark timers never poll the agent.
  assert.deepStrictEqual(calls, ['first']);
  finishFirst(1);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(calls, ['first', 'second']);
});

test('ac1_ac2_lens_marks_and_copy_uses_the_shown_string', async () => {
  const copied = [], calls = [];
  const snap = { ...snapshot(false), fragments: [{ id: 'f1', kind: 'statement', body: 'A', versions: [{ n: 1, body: 'A', change: 1, utt: 1 }], retracted: false }],
    lenses: [{ id: 'l1', removed: false, versions: [{ n: 1, stuffed: ['f1'], follow: [], blocked: [], change: 2, utt: 2 }] }] };
  const p = page(async (fn, args) => { calls.push([fn,args]);
    if (fn === 'view') return { ok: snap };
    if (fn === 'resolve') return { ok: [{ id: 'f1', status: 'stuffed' }] };
    if (fn === 'compile') return { ok: '## A\n\nA' };
    throw new Error(fn);
  }, copied);
  await p.changed();
  const card = p.nodes('[data-id]').find((n) => n.dataset.id === 'f1' && n.classes.has('card'));
  assert.ok(card.classes.has('stuffed'));
  await p.element('compile').listeners.click();
  assert.strictEqual(p.element('cut-text').textContent, '## A\n\nA');
  await p.element('copy').listeners.click();
  assert.deepStrictEqual(copied, ['## A\n\nA']);
  assert.ok(calls.some(([fn]) => fn === 'resolve'));
});

test('p1_2_late_compile_cannot_replace_the_selected_cut', async () => {
  const copied = [];
  let answer;
  const waiting = new Promise((resolve) => { answer = resolve; });
  const snap = { ...snapshot(false), lenses: [{ id: 'l1', removed: false, versions: [{ n: 1, stuffed: [], follow: [], blocked: [] }] }] };
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: snap };
    if (fn === 'resolve') return { ok: [] };
    if (fn === 'compile') return { ok: await waiting };
    throw new Error(fn);
  }, copied);
  await p.changed();
  const compiling = p.element('compile').listeners.click();
  const picker = p.element('lens'); picker.value = '';
  await picker.listeners.change({ target: picker });
  answer('stale cut'); await compiling;
  assert.strictEqual(p.element('cut').hidden, true);
  assert.strictEqual(p.element('copy').disabled, true);
  await p.element('copy').listeners.click();
  assert.deepStrictEqual(copied, []);
});

test('p1_2_late_resolve_cannot_mark_another_lens', async () => {
  let answer;
  const waiting = new Promise((resolve) => { answer = resolve; });
  const snap = { ...snapshot(false), fragments: [{ id: 'f1', kind: 'statement', body: 'A', versions: [{ n: 1, body: 'A' }], retracted: false }],
    lenses: ['l1', 'l2'].map((id) => ({ id, removed: false, versions: [{ n: 1, stuffed: [], follow: [], blocked: [] }] })) };
  const p = page(async (fn, args) => {
    if (fn === 'view') return { ok: snap };
    if (fn === 'resolve') return { ok: args.lens === 'l2' ? await waiting : [] };
    throw new Error(fn);
  });
  await p.changed();
  const picker = p.element('lens'); picker.value = 'l2';
  const resolving = picker.listeners.change({ target: picker });
  picker.value = ''; await picker.listeners.change({ target: picker });
  answer([{ id: 'f1', status: 'reachable' }]); await resolving;
  const card = p.nodes('[data-id]').find((n) => n.dataset.id === 'f1' && n.classes.has('card'));
  assert.ok(!card.classes.has('reachable'));
});

test('f1_3_reachable_new_card_keeps_arrival_and_status_text', async () => {
  let views = 0;
  const lens = { id: 'l1', removed: false, versions: [{ n: 1, stuffed: [], follow: ['realises'], blocked: [] }] };
  const base = { ...snapshot(false), lenses: [lens] };
  const next = { ...base, fragments: [{ id: 'f1', kind: 'statement', body: 'A', versions: [{ n: 1, body: 'A' }], retracted: false }] };
  const p = page(async (fn) => {
    if (fn === 'view') return { ok: views++ ? next : base };
    if (fn === 'resolve') return { ok: [{ id: 'f1', status: 'reachable' }] };
    throw new Error(fn);
  });
  await p.changed(); await p.changed();
  const card = p.nodes('[data-id]').find((n) => n.dataset.id === 'f1' && n.classes.has('card'));
  assert.ok(card.classes.has('new') && card.classes.has('reachable'));
  assert.ok(card.children.some((n) => n.classes.has('lens-status') && n.textContent === 'reachable'));
});

test('p1_7_first_load_selects_latest_lens', async () => {
  const lenses = ['l1', 'l2'].map((id) => ({ id, removed: false, versions: [{ n: 1, stuffed: [], follow: [], blocked: [] }] }));
  const p = page(async (fn, args) => {
    if (fn === 'view') return { ok: { ...snapshot(false), lenses } };
    if (fn === 'resolve') return { ok: [] };
    throw new Error(fn);
  });
  await p.changed();
  assert.strictEqual(p.element('lens').value, 'l2');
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


const texts = (n) => [n.textContent, ...n.children.flatMap(texts)].join(' ');
const find = (n, cls) => [...(n.classes.has(cls) ? [n] : []), ...n.children.flatMap((c) => find(c, cls))];
const asked = (answeredBy) => ({ ...snapshot(0), question: answeredBy == null ? 2 : null,
  log: [{ seq: 1, text: 'one', state: 'translated', cause: null, changes: [1], touched: ['f1'], 'answered-by': null },
        { seq: 2, text: 'which', state: 'asked', cause: null, changes: [2], touched: [], 'answered-by': answeredBy }],
  fragments: [{ id: 'f1', kind: 'statement', body: 'Map.', versions: [{ n: 1, body: 'Map.', change: 1, utt: 1 }], retracted: false }],
  changes: [{ seq: 1, utt: 1, op: JSON.stringify({ op: 'create', id: 'f1', kind: 'statement', body: 'Map.' }) },
            { seq: 2, utt: 2, op: JSON.stringify({ op: 'ask', question: 'Which?', proposals: [{ op: 'retract', id: 'f1' }] }) }] });

test('ac2_ac3_open_question_marks_proposed_and_about', async () => {
  const p = page(async () => ({ ok: asked(null) }));
  await p.changed();
  const row = p.element('log').children[1];
  assert.ok(row.classes.has('open'));
  assert.strictEqual(find(row, 'proposal').length, 1);
  assert.match(texts(row), /Which\?/);
  assert.ok(p.nodes('[data-id]').find((n) => n.classes.has('card')).classes.has('proposed'));
  assert.strictEqual(find(p.element('log').children[0], 'about').length, 1);
  p.element('replay').value = '0'; p.element('replay').listeners.input({ target: p.element('replay') });
  assert.ok(!p.nodes('[data-id]').some((n) => n.classes.has('proposed')));
});

test('ac2_answered_question_says_which_line', async () => {
  const p = page(async () => ({ ok: asked(3) }));
  await p.changed();
  const row = p.element('log').children[1];
  assert.ok(!row.classes.has('open'));
  assert.match(texts(row), /settled by line 3/);
  assert.ok(!p.nodes('[data-id]').some((n) => n.classes.has('proposed')));
});

test('ac4_retry_calls_api_and_failure_alerts', async () => {
  const calls = [];
  let fail = false;
  const s = { ...snapshot(0), log: [{ seq: 1, text: 'x', state: 'untranslated', cause: 'boom', changes: [], touched: [], 'answered-by': null }] };
  const p = page(async (fn, args) => {
    calls.push(fn);
    if (fn === 'view') return { ok: s };
    if (fn === 'retry') return fail ? { err: 'no way' } : { ok: true };
  });
  await p.changed();
  const row = p.element('log').children[0];
  assert.match(texts(row), /boom/);
  await find(row, 'retry')[0].listeners.click();
  assert.deepStrictEqual(calls.filter((c) => c === 'retry'), ['retry']);
  assert.strictEqual(calls.filter((c) => c === 'view').length, 2);
  fail = true;
  await find(row, 'retry')[0].listeners.click();
  assert.match(p.alert(), /no way/);
});

test('ac5_chip_opens_panel_of_retracted_fragment', async () => {
  const s = asked(null);
  s.fragments[0].retracted = true;
  s.question = null;
  s.log[1].state = 'translated';
  s.changes[1] = { seq: 2, utt: 2, op: JSON.stringify({ op: 'retract', id: 'f1' }) };
  s.log[1].changes = [2];
  const p = page(async () => ({ ok: s }));
  await p.changed();
  const chip = find(p.element('log').children[1], 'chip')[0];
  chip.listeners.click();
  const panel = p.element('panel');
  assert.match(texts(find(panel, 'retracted')[0]), /line 2/);
});


// S411 (#12): a lens pick while `resolve` is in flight keeps the awaited turn live.
test('F-TRN-7 r2_lens_change_during_resolve_keeps_the_awaited_turn_live', async () => {
  let answer, finishTurn, turns = 0;
  const waiting = new Promise((resolve) => { answer = resolve; });
  const turn = new Promise((resolve) => { finishTurn = resolve; });
  const lenses = ['l1', 'l2'].map((id) => ({ id, removed: false, versions: [{ n: 1, stuffed: [], follow: [], blocked: [] }] }));
  const p = page(async (fn, args) => {
    if (fn === 'view') return { ok: { ...snapshot(1), lenses } };
    if (fn === 'resolve') return { ok: args.lens === 'l2' ? await waiting : [] };
    if (fn === 'submit') { turns++; return { ok: await turn }; }
    throw new Error(fn);
  });
  await p.changed();
  p.element('say').value = 'a line';
  await p.element('speak').listeners.submit({ preventDefault() {} });
  const picker = p.element('lens'); picker.value = 'l1';
  await picker.listeners.change({ target: picker });
  answer([]); await new Promise((r) => setImmediate(r));
  assert.strictEqual(turns, 1);
  finishTurn(1);
  await new Promise((r) => setImmediate(r));
  assert.ok(!p.alert());
});

// S411 (#7 P2.1): the review's stricter hover test.
test('F-FRG-6 hover marks the relation edge, its endpoints and the exact version', async () => {
  const p = page(async (fn) => ({ ok: fn === 'view' ? replayViews[3] : null }));
  await p.changed();
  const card = (id) => p.nodes('[data-id]').find((n) => n.dataset.id === id && n.classes.has('card'));
  card('f4').listeners.click();
  p.element('log').children[1].listeners.mouseenter();
  assert.ok(p.nodes('.edge').find((n) => n.dataset.id === 'r7').classes.has('touched'), 'realises edge');
  assert.ok(card('f4').classes.has('touched'), 'realised endpoint');
  assert.ok(card('f7').classes.has('touched'), 'realising endpoint');
  assert.ok(!p.nodes('.edge').find((n) => n.dataset.id === 'r1').classes.has('touched'));
  p.element('log').children[2].listeners.mouseenter();
  const versions = p.element('panel').children.filter((n) => n.classes.has('version'));
  assert.deepStrictEqual(versions.map((n) => /touched/.test(n.className)), [true, false]);
});

// S411 (#7 P2.2): removed and added words are del and ins, with no aria-label on a span.
test('version diff marks words with del and ins', async () => {
  const p = page(async (fn) => ({ ok: fn === 'view' ? replayViews[3] : null }));
  await p.changed();
  p.nodes('[data-id]').find((n) => n.dataset.id === 'f4' && n.classes.has('card')).listeners.click();
  const diff = find(p.element('panel'), 'vdiff')[0];
  assert.deepStrictEqual(diff.children.filter((n) => n.tagName !== 'span').map((n) => [n.tagName, n.textContent.trim()]),
    [['del', 'ten'], ['ins', 'thirty']]);
  assert.ok(diff.children.every((n) => !('aria-label' in n.attrs)));
});

// S411 (#7 P2.4): the label at the start of replay.
test('replay at zero says before the first utterance', async () => {
  const snap = { ...snapshot(false), log: [{ seq: 1, text: 'first', state: 'translated', changes: [] }] };
  const p = page(async () => ({ ok: snap }));
  await p.changed();
  const replay = p.element('replay');
  replay.value = '0'; replay.listeners.input({ target: replay });
  assert.strictEqual(p.element('replay-label').textContent, 'Before the first utterance');
  assert.strictEqual(p.element('compile-hint').textContent, 'Compile at the present.'); // F-VIEW-4
  replay.value = '1'; replay.listeners.input({ target: replay });
  assert.strictEqual(p.element('compile-hint').textContent, '');
});

const fragment = (id, kind, body, format = 'text') => ({ id, kind, body, format, versions: [{ n: 1, body }], retracted: false });

// S411 (#14): short picker labels; a mermaid body never reaches one.
test('lens picker labels are short and name a mermaid fragment by its kind', async () => {
  const snap = { ...snapshot(false),
    fragments: [fragment('f1', 'functional', 'Functional'), fragment('f2', 'diagram', 'flowchart LR\n  A-->B', 'mermaid'),
      fragment('f3', 'statement', 'Anyone unlocks a bike in thirty seconds, anywhere in town.'), fragment('f4', 'statement', 'B')],
    lenses: [{ id: 'l1', removed: false, versions: [{ n: 2, stuffed: ['f2', 'f3', 'f1', 'f4'], follow: [], blocked: [] }] }] };
  const p = page(async (fn) => ({ ok: fn === 'view' ? snap : [] }));
  await p.changed();
  const labels = p.element('lens').children.map((o) => o.textContent);
  assert.deepStrictEqual(labels, ['Whole context', 'Lens l1 v2: diagram, Anyone unlocks a bike in… +2', 'Document: Functional']);
});

// S411 (#14): speaking away the shown lens says so until another lens is shown.
test('a removed shown lens leaves a note', async () => {
  const lens = (removed, n) => ({ id: 'l1', removed, versions: [{ n: 1, stuffed: [], follow: [], blocked: [], utt: 1 }, ...(removed ? [{ n: 2, stuffed: [], follow: [], blocked: [], utt: n }] : [])] });
  const views = [{ ...snapshot(false), lenses: [lens(false)] }, { ...snapshot(false), lenses: [lens(true, 4)] },
    { ...snapshot(false), lenses: [lens(true, 4), { id: 'l2', removed: false, versions: [{ n: 1, stuffed: [], follow: [], blocked: [], utt: 5 }] }] }];
  let at = 0;
  const p = page(async (fn) => ({ ok: fn === 'view' ? views[Math.min(at++, 2)] : [] }));
  await p.changed();
  assert.strictEqual(p.element('lens-note').textContent, '');
  await p.changed();
  assert.strictEqual(p.element('lens').value, '');
  assert.strictEqual(p.element('lens-note').textContent, 'Lens l1 was removed by line 4; showing the whole context.');
  await p.changed();
  assert.strictEqual(p.element('lens').value, 'l2');
  assert.strictEqual(p.element('lens-note').textContent, '');
});

// S411 (#14): the status word has its own line, so it cannot overlap the kind.
test('lens status word sits below the kind', async () => {
  const snap = { ...snapshot(false), fragments: [fragment('f1', 'functional', 'Functional')],
    lenses: [{ id: 'l1', removed: false, versions: [{ n: 1, stuffed: ['f1'], follow: [], blocked: [] }] }] };
  const p = page(async (fn) => ({ ok: fn === 'view' ? snap : fn === 'resolve' ? [{ id: 'f1', status: 'stuffed' }] : null }));
  await p.changed();
  const card = p.nodes('[data-id]').find((n) => n.dataset.id === 'f1' && n.classes.has('card'));
  const y = (cls) => Number(card.children.find((n) => n.classes.has(cls)).attrs.y);
  assert.ok(y('lens-status') > y('kind'), 'own line');
  const bodyTop = Math.min(...card.children.filter((n) => n.classes.has('body')).map((n) => Number(n.attrs.y)));
  assert.ok(y('lens-status') < bodyTop, 'above the body');
});

test('F-REL-5 F-PCK-6 chosen preset and policy are visible after reload', async () => {
  const s = { ...snapshot(false), preset: 'software engineering', lenses: [{ id: 'l1', removed: false,
    policy: JSON.stringify({ name: 'goal first', slots: [{ slot: 'goal', kinds: ['goal'] }] }),
    versions: [{ n: 1, stuffed: [], follow: [], blocked: [] }] }] };
  const p = page(async (fn) => fn === 'view' ? { ok: s } : fn === 'resolve' ? { ok: [] } : { ok: '' });
  await p.changed();
  assert.match(p.element('preset').textContent, /software engineering/);
  assert.match(p.element('policy').textContent, /goal first/);
});

test('F-VIEW-4 replay bar shows the preset and policy in force at that line', async () => {
  const s = { ...snapshot(false), preset: null, lenses: [{ id:'l1', removed:false, policy:null,
    versions:[{n:1,stuffed:['f1'],follow:[],blocked:[],change:2,utt:2}] }],
    changes:[{seq:1,utt:1,op:JSON.stringify({op:'preset',name:'software engineering'})},
      {seq:2,utt:2,op:JSON.stringify({op:'lens',id:'l1',stuffed:['f1'],follow:[],blocked:[]})},
      {seq:3,utt:3,op:JSON.stringify({op:'policy',lens:'l1',policy:{name:'goals first',slots:[]}})},
      {seq:4,utt:4,op:JSON.stringify({op:'preset',name:null})},
      {seq:5,utt:5,op:JSON.stringify({op:'policy',lens:'l1',policy:null})}],
    log:[1,2,3,4,5].map((seq)=>({seq,text:'line '+seq,state:'translated',changes:[seq],touched:[]})) };
  const p = page(async (fn) => fn === 'view' ? {ok:s} : fn === 'resolve' ? {ok:[]} : {ok:''});
  await p.changed();
  const replay = p.element('replay');
  replay.value = '3'; replay.listeners.input({target:replay});
  assert.match(p.element('preset').textContent, /software engineering/);
  assert.strictEqual(p.element('policy').textContent, 'Policy: goals first');
  replay.value = '4'; replay.listeners.input({target:replay});
  assert.strictEqual(p.element('preset').textContent, 'Preset: none');
  assert.strictEqual(p.element('policy').textContent, 'Policy: goals first');
  replay.value = '5'; replay.listeners.input({target:replay});
  assert.strictEqual(p.element('policy').textContent, 'Policy: none');
});

test('F-VIEW-4 replay picker offers only lenses and documents live at that position', async () => {
  const changes = [
    { op: 'create', id: 'f1', kind: 'functional', body: 'Early', format: 'text' },
    { op: 'lens', id: 'l1', stuffed: ['f1'], follow: [], blocked: [] },
    { op: 'create', id: 'f2', kind: 'technical', body: 'Later', format: 'text' },
    { op: 'lens', id: 'l1', stuffed: [], follow: [], blocked: [] },
    { op: 'lens', id: 'l2', stuffed: ['f2'], follow: [], blocked: [] },
  ].map((op, i) => ({ seq: i + 1, utt: i + 1, op: JSON.stringify(op) }));
  const s = { ...snapshot(false), changes, log: changes.map((c) => ({ seq: c.seq, text: 'line', state: 'translated', changes: [c.seq] })),
    fragments: [docFrag('f1', 'functional', 'Early'), docFrag('f2', 'technical', 'Later')],
    lenses: [
      { id: 'l1', removed: true, versions: [
        { n: 1, stuffed: ['f1'], follow: [], blocked: [], utt: 2 },
        { n: 2, stuffed: [], follow: [], blocked: [], utt: 4 }] },
      { id: 'l2', removed: false, versions: [{ n: 1, stuffed: ['f2'], follow: [], blocked: [], utt: 5 }] },
    ] };
  const p = page(async (fn) => fn === 'view' ? { ok: s } : { ok: [] });
  await p.changed();
  const options = () => p.element('lens').children.map((o) => o.attrs.value);
  const replay = (n) => { p.element('replay').value = String(n); p.element('replay').listeners.input({ target: p.element('replay') }); };
  replay(0); assert.deepStrictEqual(options(), ['']);
  replay(1); assert.deepStrictEqual(options(), ['', 'f1']);
  replay(2); assert.deepStrictEqual(options(), ['', 'l1', 'f1']);
  assert.strictEqual(p.element('lens').value, '');
  assert.strictEqual(p.element('policy').textContent, '');
  replay(4); assert.deepStrictEqual(options(), ['', 'f1', 'f2']);
  replay(5); assert.deepStrictEqual(options(), ['', 'l2', 'f1', 'f2']);
});

test('F-VIEW-4 a lens picked during replay that is gone now does not enable compile in the present', async () => {
  const changes = [
    { op: 'create', id: 'f1', kind: 'functional', body: 'Early', format: 'text' },
    { op: 'lens', id: 'l1', stuffed: ['f1'], follow: [], blocked: [] },
    { op: 'lens', id: 'l1', stuffed: [], follow: [], blocked: [] },
  ].map((op, i) => ({ seq: i + 1, utt: i + 1, op: JSON.stringify(op) }));
  const s = { ...snapshot(false), changes, log: changes.map((c) => ({ seq: c.seq, text: 'line', state: 'translated', changes: [c.seq] })),
    fragments: [docFrag('f1', 'functional', 'Early')],
    lenses: [{ id: 'l1', removed: true, versions: [
      { n: 1, stuffed: ['f1'], follow: [], blocked: [], utt: 2 },
      { n: 2, stuffed: [], follow: [], blocked: [], utt: 3 }] }] };
  const p = page(async (fn) => fn === 'view' ? { ok: s } : { ok: [] });
  await p.changed();
  const replay = (n) => { p.element('replay').value = String(n); p.element('replay').listeners.input({ target: p.element('replay') }); };
  replay(2);
  p.element('lens').value = 'l1';
  await p.element('lens').listeners.change({ target: p.element('lens') });
  replay(3);
  assert.strictEqual(p.element('lens').value, '');
  assert.strictEqual(p.element('compile').disabled, true);
});

test('F-VIEW-4 F-PCK-9 a lens picked during replay and gone now shows no compiled cut', async () => {
  const changes = [
    { op: 'create', id: 'f1', kind: 'functional', body: 'Early', format: 'text' },
    { op: 'lens', id: 'l1', stuffed: ['f1'], follow: [], blocked: [] },
    { op: 'lens', id: 'l1', stuffed: [], follow: [], blocked: [] },
  ].map((op, i) => ({ seq: i + 1, utt: i + 1, op: JSON.stringify(op) }));
  const s = { ...snapshot(false), changes, log: changes.map((c) => ({ seq: c.seq, text: 'line', state: 'translated', changes: [c.seq] })),
    fragments: [docFrag('f1', 'functional', 'Early')],
    lenses: [{ id: 'l1', removed: true, versions: [
      { n: 1, stuffed: ['f1'], follow: [], blocked: [], utt: 2 },
      { n: 2, stuffed: [], follow: [], blocked: [], utt: 3 }] }] };
  const p = page(async (fn) => fn === 'view' ? { ok: s } : fn === 'compile' ? { ok: 'old l1 cut' } : { ok: [] });
  await p.changed();
  const replay = (n) => { p.element('replay').value = String(n); p.element('replay').listeners.input({ target: p.element('replay') }); };
  replay(2);
  p.element('lens').value = 'l1';
  await p.element('lens').listeners.change({ target: p.element('lens') });
  replay(3);
  await p.element('compile').listeners.click();
  assert.strictEqual(p.element('cut').hidden, true);
  assert.strictEqual(p.element('cut-text').textContent, '');
  assert.strictEqual(p.element('copy').disabled, true);
});

test('F-PCK-6 Whole context has no policy label', async () => {
  const p = page(async (fn) => fn === 'view' ? { ok: snapshot(false) } : { ok: [] });
  await p.changed();
  assert.strictEqual(p.element('lens').value, '');
  assert.strictEqual(p.element('policy').textContent, '');
});

test('F-PCK-10 F-PCK-9 document compiles and copy equals shown text', async () => {
  const copied = [], requests = [];
  const s = { ...snapshot(false), preset: null, fragments: [{ id: 'f1', kind: 'functional', body: 'Functional', format: 'text', versions: [{ n: 1, body: 'Functional' }], retracted: false }], lenses: [] };
  const p = page(async (fn, args) => {
    requests.push([fn, args]);
    if (fn === 'view') return { ok: s };
    if (fn === 'compile') return { ok: '## Functional\n\n## Functional > Map' };
    throw new Error(fn);
  }, copied);
  await p.changed();
  assert.strictEqual(p.element('lens').value, 'f1');
  await p.element('compile').listeners.click();
  await p.element('copy').listeners.click();
  assert.strictEqual(requests.find(([fn]) => fn === 'compile')[1].lens, 'f1');
  assert.strictEqual(copied[0], p.element('cut-text').textContent);
  assert.strictEqual(p.element('policy').textContent, 'Policy: none');
});

const docFrag = (id, kind, body) => ({ id, kind, format: 'text', body, versions: [{ n: 1, body, change: 1, utt: 1 }], retracted: false });
test('F-PCK-10 the picker offers only document kinds as documents', async () => {
  const s = { ...snapshot(false), preset: null, lenses: [], fragments: [docFrag('f1', 'project', 'bikes'), docFrag('f2', 'note', 'Loose idea')],
    relations: [{ id: 'r1', from: 'f2', to: 'f1', label: 'part-of', change: 2, utt: 1 }] };
  const p = page(async (fn) => { if (fn === 'view') return { ok: s }; throw new Error(fn); });
  await p.changed();
  assert.deepStrictEqual(p.element('lens').children.map((o) => o.textContent), ['Whole context']);
  assert.strictEqual(p.element('lens').value, '');
});

test('F-PCK-10 a picked document stays picked after a new line without resolve', async () => {
  const doc = docFrag('f1','document','Notes');
  const initial = { ...snapshot(false), fragments:[doc], lenses:[] };
  const next = { ...initial, log:[{seq:1,text:'Add a note',state:'translated',changes:[],touched:[]}] };
  let views = 0, resolves = 0;
  const p = page(async (fn) => {
    if (fn === 'view') return {ok: views++ ? next : initial};
    if (fn === 'resolve') { resolves++; throw Error('document sent to resolve'); }
    throw Error(fn);
  });
  await p.changed();
  await p.changed();
  assert.strictEqual(p.element('lens').value,'f1');
  assert.strictEqual(resolves,0);
});
