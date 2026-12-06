const test = require('node:test');
const assert = require('node:assert');
const CE = require('./model.js');

const v = (n, body, change, utt) => ({ n, body, change, utt });
const frag = (id, kind, body, utt, change) => ({ id, kind, format: 'text', body, versions: [v(1, body, change, utt)], retracted: false });
const rel = (id, from, to, label, change, utt) => ({ id, from, to, label, change, utt });
const op = (seq, utt, o) => ({ seq, utt, op: JSON.stringify(o) });

function j1() {
  return {
    log: [
      { seq: 1, at: 1, text: 'New project: bike sharing. Vision: anyone unlocks a bike in ten seconds.', state: 'done', cause: null, changes: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { seq: 2, at: 2, text: 'Functionally, the app shows nearby bikes on a map.', state: 'done', cause: null, changes: [10, 11, 12, 13, 14, 15] },
    ],
    changes: [
      op(1, 1, { op: 'create', id: 'f1', kind: 'project', body: 'bike sharing', format: 'text' }),
      op(2, 1, { op: 'create', id: 'f2', kind: 'vision', body: 'Vision', format: 'text' }),
      op(3, 1, { op: 'relate', id: 'r1', from: 'f2', to: 'f1', label: 'part-of' }),
      op(4, 1, { op: 'create', id: 'f3', kind: 'section', body: 'Goal', format: 'text' }),
      op(5, 1, { op: 'relate', id: 'r2', from: 'f3', to: 'f2', label: 'part-of' }),
      op(6, 1, { op: 'create', id: 'f4', kind: 'statement', body: 'Anyone unlocks a bike in ten seconds.', format: 'text' }),
      op(7, 1, { op: 'relate', id: 'r3', from: 'f4', to: 'f3', label: 'part-of' }),
      op(8, 1, { op: 'focus', ids: ['f4'] }),
      op(9, 1, { op: 'revise', id: 'f4', body: 'Anyone unlocks a bike in ten seconds.' }),
      op(10, 2, { op: 'create', id: 'f5', kind: 'functional', body: 'Functional', format: 'text' }),
      op(11, 2, { op: 'relate', id: 'r4', from: 'f5', to: 'f1', label: 'part-of' }),
      op(12, 2, { op: 'create', id: 'f6', kind: 'section', body: 'Map', format: 'text' }),
      op(13, 2, { op: 'relate', id: 'r5', from: 'f6', to: 'f5', label: 'part-of' }),
      op(14, 2, { op: 'create', id: 'f7', kind: 'statement', body: 'The app shows nearby bikes on a map.', format: 'text' }),
      op(15, 2, { op: 'relate', id: 'r6', from: 'f7', to: 'f6', label: 'part-of' }),
      op(16, 2, { op: 'relate', id: 'r7', from: 'f7', to: 'f4', label: 'realises' }),
      op(17, 2, { op: 'focus', ids: ['f7'] }),
    ],
    fragments: [
      frag('f1', 'project', 'bike sharing', 1, 1),
      frag('f2', 'vision', 'Vision', 1, 2),
      frag('f3', 'section', 'Goal', 1, 4),
      frag('f4', 'statement', 'Anyone unlocks a bike in ten seconds.', 1, 6),
      frag('f5', 'functional', 'Functional', 2, 10),
      frag('f6', 'section', 'Map', 2, 12),
      frag('f7', 'statement', 'The app shows nearby bikes on a map.', 2, 14),
    ],
    relations: [
      rel('r1', 'f2', 'f1', 'part-of', 3, 1),
      rel('r2', 'f3', 'f2', 'part-of', 5, 1),
      rel('r3', 'f4', 'f3', 'part-of', 7, 1),
      rel('r4', 'f5', 'f1', 'part-of', 11, 2),
      rel('r5', 'f6', 'f5', 'part-of', 13, 2),
      rel('r6', 'f7', 'f6', 'part-of', 15, 2),
      rel('r7', 'f7', 'f4', 'realises', 16, 2),
    ],
    focus: ['f7'],
    pending: false,
  };
}

test('ac3_layout_rows_by_part_of_depth', () => {
  const s = j1();
  s.fragments.push(frag('f8', 'note', 'loose', 2, 18));
  const L = CE.layout(s);
  const row = (id) => L.nodes.find((n) => n.id === id).row;
  assert.deepStrictEqual(['f1', 'f2', 'f3', 'f4'].map(row), [0, 1, 2, 3]);
  assert.deepStrictEqual(['f5', 'f6', 'f7'].map(row), [1, 2, 3]);
  assert.strictEqual(row('f8'), 4);
  assert.strictEqual(L.nodes.length, 8);
  assert.strictEqual(L.edges.length, 7);
  const e = L.edges.find((x) => x.id === 'r7');
  assert.strictEqual(e.label, 'realises');
  const ids = new Set(L.nodes.map((n) => n.x + ',' + n.y));
  assert.strictEqual(ids.size, 8, 'no two cards overlap');
  assert.deepStrictEqual(CE.layout(s), L, 'pure');
});

test('ac3_layout_skips_retracted_and_their_relations', () => {
  const s = j1();
  s.fragments[6].retracted = true;
  const L = CE.layout(s);
  assert.strictEqual(L.nodes.length, 6);
  assert.strictEqual(L.edges.length, 5);
});

test('ac3_layout_survives_part_of_cycle', () => {
  const s = j1();
  s.relations.push(rel('r8', 'f1', 'f4', 'part-of', 20, 2));
  assert.strictEqual(CE.layout(s).nodes.length, 7);
});

test('ac4_outline_documents_sections_statements_in_order', () => {
  const o = CE.outline(j1());
  assert.strictEqual(o.length, 2);
  assert.strictEqual(o[0].id, 'f2');
  assert.strictEqual(o[0].body, 'Vision');
  assert.deepStrictEqual(o[0].children.map((c) => c.body), ['Goal']);
  assert.deepStrictEqual(o[0].children[0].children.map((c) => c.body), ['Anyone unlocks a bike in ten seconds.']);
  assert.strictEqual(o[1].body, 'Functional');
  assert.strictEqual(o[1].children[0].children[0].id, 'f7');
});

test('ac5_diff_new_and_changed', () => {
  const a = j1();
  const b = j1();
  assert.deepStrictEqual(CE.diff(a, b), { new: [], changed: [] });
  b.fragments.push(frag('f8', 'statement', 'x', 3, 20));
  b.relations.push(rel('r8', 'f8', 'f6', 'part-of', 21, 3));
  b.fragments[3].versions.push(v(2, 'Ten seconds.', 22, 3));
  assert.deepStrictEqual(CE.diff(a, b), { new: ['f8', 'r8'], changed: ['f4'] });
  assert.deepStrictEqual(CE.diff(null, b), { new: [], changed: [] });
});

test('ac2_chips_one_per_change', () => {
  const s = j1();
  const c2 = CE.chips(s, s.log[1]);
  assert.deepStrictEqual(c2.map((c) => c.text), ['create functional', 'relate part-of', 'create section', 'relate part-of', 'create statement', 'relate part-of']);
  const c = CE.chips(s, { changes: [16, 17] });
  assert.deepStrictEqual(c.map((x) => x.text), ['relate realises', 'focus']);
  assert.deepStrictEqual(c[0].touched, ['r7', 'f7', 'f4']);
  assert.deepStrictEqual(c[1].touched, ['f7']);
  assert.deepStrictEqual(CE.chips(s, { changes: [9] })[0], { seq: 9, text: 'revise', touched: ['f4'] });
});

test('ac1_replay_folds_versions_relations_and_focus_without_changing_log', () => {
  const s = j1();
  s.changes.push(op(18, 3, { op: 'revise', id: 'f4', body: 'Anyone unlocks a bike in thirty seconds.' }));
  s.fragments[3].body = 'Anyone unlocks a bike in thirty seconds.';
  s.fragments[3].versions.push(v(2, s.fragments[3].body, 18, 3));
  s.log.push({ seq: 3, text: 'Ten seconds is too ambitious, make it thirty.', changes: [18] });
  const early = CE.replay(s, 1);
  assert.strictEqual(early.log.length, 3);
  assert.strictEqual(early.fragments.length, 4);
  assert.strictEqual(early.fragments[3].versions.length, 2); // fixture's first line revises f4
  assert.strictEqual(early.relations.length, 3);
  assert.deepStrictEqual(early.focus, ['f4']);
  assert.strictEqual(CE.replay(s, 2).fragments[3].body, 'Anyone unlocks a bike in ten seconds.');
  assert.strictEqual(CE.replay(s, 3).fragments[3].body, 'Anyone unlocks a bike in thirty seconds.');
});

test('ac2_version_diff_and_touches_include_cause', () => {
  const s = j1();
  s.changes.push(op(18, 3, { op: 'revise', id: 'f4', body: 'Anyone unlocks a bike in thirty seconds.' }));
  s.fragments[3].versions.push(v(2, 'Anyone unlocks a bike in thirty seconds.', 18, 3));
  assert.deepStrictEqual(CE.versionDiff(s.fragments[3].versions[0].body, s.fragments[3].versions[1].body), [
    { kind: 'same', text: 'Anyone unlocks a bike in' }, { kind: 'removed', text: 'ten' },
    { kind: 'added', text: 'thirty' }, { kind: 'same', text: 'seconds.' },
  ]);
  const t = CE.touches(s, 1);
  assert.ok(t.fragments.includes('f4'));
  assert.ok(t.relations.includes('r3'));
  assert.ok(t.versions.some((x) => x.id === 'f4' && x.n === 1));
});
