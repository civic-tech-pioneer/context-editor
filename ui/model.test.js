const test = require('node:test');
const assert = require('node:assert');
const CE = require('./model.js');

const fs = require('node:fs');
const path = require('node:path');
const fixtureSource = fs.readFileSync(path.join(__dirname, '../logic/src/replay_fixture.rs'), 'utf8');
const fixture = JSON.parse(fixtureSource.match(/r###"([\s\S]*)"###/)[1]);
const v = (n, body, change, utt) => ({ n, body, change, utt });
const frag = (id, kind, body, utt, change) => ({ id, kind, format: 'text', body, versions: [v(1, body, change, utt)], retracted: false });
const rel = (id, from, to, label, change, utt) => ({ id, from, to, label, change, utt });
const op = (seq, utt, o) => ({ seq, utt, op: JSON.stringify(o) });
function j1() { return structuredClone(fixture.views[2]); }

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
  assert.deepStrictEqual(c2.map((c) => c.text), ['create functional', 'relate part-of', 'create section', 'relate part-of', 'create statement', 'relate part-of', 'relate realises', 'focus']);
  const c = CE.chips(s, { changes: [16, 17] });
  assert.deepStrictEqual(c.map((x) => x.text), ['relate realises', 'focus']);
  assert.deepStrictEqual(c[0].touched, ['r7', 'f7', 'f4']);
  assert.deepStrictEqual(c[1].touched, ['f7']);
  assert.deepStrictEqual(CE.chips(s, { changes: [7] })[0], { seq: 7, text: 'create statement', touched: ['f4'] });
});

test('ac3_page_fold_matches_store_after_each_utterance', () => {
  const final = fixture.views.at(-1);
  for (let k = 0; k < fixture.views.length; k++) {
    const expected = fixture.views[k];
    const actual = CE.replay(final, k);
    assert.deepStrictEqual(actual.changes, expected.changes, `changes at ${k}`);
    assert.deepStrictEqual(actual.fragments, expected.fragments, `fragments at ${k}`);
    assert.deepStrictEqual(actual.relations, expected.relations, `relations at ${k}`);
    assert.deepStrictEqual(actual.focus, expected.focus, `focus at ${k}`);
    assert.deepStrictEqual(actual.log, final.log, 'replay keeps the full log');
  }
  assert.strictEqual(final.fragments.find((f) => f.id === 'f8').format, 'mermaid');
  assert.ok(final.fragments.find((f) => f.id === 'f7').retracted);
  assert.ok(!final.relations.some((r) => r.id === 'r7'));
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
  assert.deepStrictEqual(t.fragments, ['f1', 'f2', 'f3', 'f4']);
  assert.deepStrictEqual(t.relations, ['r1', 'r2', 'r3']);
  assert.deepStrictEqual(t.versions, [
    { id: 'f1', n: 1 }, { id: 'f2', n: 1 }, { id: 'f3', n: 1 }, { id: 'f4', n: 1 },
  ]);
});

test('touches_unrelate_marks_endpoints', () => {
  const s = { log: [], fragments: [{ id: 'f1', versions: [] }, { id: 'f2', versions: [] }], relations: [], changes: [
    op(1, 1, { op: 'relate', id: 'r1', from: 'f1', to: 'f2', label: 'x' }),
    op(2, 2, { op: 'unrelate', id: 'r1' }),
  ] };
  assert.deepStrictEqual(CE.touches(s, 2), { fragments: ['f1', 'f2'], relations: ['r1'], versions: [] });
  assert.deepStrictEqual(CE.chips(s, { changes: [2] })[0].touched, ['r1', 'f1', 'f2']);
});

test('a body of exactly 300 words is still compared word by word', () => {
  const words = Array(300).fill('word');
  const edited = [...words.slice(0, 299), 'end'];
  assert.deepStrictEqual(CE.versionDiff(words.join(' '), edited.join(' ')), [
    { kind: 'same', text: words.slice(0, 299).join(' ') }, { kind: 'removed', text: 'word' }, { kind: 'added', text: 'end' },
  ]);
});

test('large_versions_show_replaced_without_allocating_word_table', () => {
  const long = Array(301).fill('word').join(' ');
  assert.deepStrictEqual(CE.versionDiff(long, 'new text'), [
    { kind: 'replaced', text: 'Version replaced; too long to compare word by word.' },
  ]);
  assert.deepStrictEqual(CE.versionDiff('old text', long), [
    { kind: 'replaced', text: 'Version replaced; too long to compare word by word.' },
  ]);
});

test('ac1_question_names_each_proposal', () => {
  const s = j1();
  assert.strictEqual(CE.question(s), null);
  s.fragments.push(frag('f8', 'statement', 'Old map.', 2, 30));
  s.changes.push(op(31, 3, { op: 'ask', question: 'Which?', proposals: [
    { op: 'retract', id: 'f8' }, { op: 'create', id: '@x', kind: 'note', body: 'hi' },
    { op: 'relate', id: '@r', from: 'f8', to: '@x', label: 'blocks' }] }));
  s.question = 3;
  const q = CE.question(s);
  assert.strictEqual(q.utt, 3);
  assert.strictEqual(q.question, 'Which?');
  assert.deepStrictEqual(q.items.map((i) => i.text), [
    'retract statement “Old map.”', 'create note “hi”', 'relate blocks “Old map.” → @x']);
  assert.deepStrictEqual(q.items.map((i) => i.ids), [['f8'], [], ['f8', '@x']]);
});

test('F-PCK-10 outline follows document authored moves and appends new parts', () => {
  const s = j1();
  s.fragments.push(frag('f20', 'statement', 'New', 3, 19));
  s.relations.push(rel('r20', 'f20', 'f3', 'part-of', 20, 3));
  s.changes.push(op(21, 4, { op: 'move', ordering: 'f2', entry: 'f20', after: null }));
  const children = CE.outline(s)[0].children[0].children.map((c) => c.body);
  assert.deepStrictEqual(children, ['New', 'Anyone unlocks a bike in ten seconds.']);
});


test('F-PCK-10 a later part-of relation appends the part in the outline', () => {
  const s = { fragments: [frag('p','project','Bikes',1,1),frag('d','document','Notes',1,2),frag('s','section','Section',1,3),frag('old','statement','Old',1,4),frag('first','statement','First',1,5)],
    relations: [rel('r1','d','p','part-of',6,1),rel('r2','s','d','part-of',7,1),rel('r3','first','s','part-of',8,1),rel('r4','old','s','part-of',9,1)], changes: [] };
  assert.deepStrictEqual(CE.outline(s)[0].children[0].children.map((c) => c.body), ['First','Old']);
});

test('F-PCK-10 outline moves after a sibling and ignores lens moves', () => {
  const s = j1();
  s.fragments.push(frag('f20','statement','New',3,19));
  s.relations.push(rel('r20','f20','f3','part-of',20,3));
  s.changes.push(op(21,4,{op:'move',ordering:'f2',entry:'f4',after:'f20'}));
  s.changes.push(op(22,4,{op:'move',ordering:'l1',entry:'f4',after:null}));
  assert.deepStrictEqual(CE.outline(s)[0].children[0].children.map((c) => c.id), ['f20','f4']);
});


test('P1.3 outline uses last document move and starts when after is no longer a sibling', () => {
  const s = { fragments:[frag('d','document','Notes',1,1),frag('a','statement','A',1,2),frag('b','statement','B',1,3),frag('gone','statement','Gone',1,4)],
    relations:[rel('r1','a','d','part-of',5,1),rel('r2','b','d','part-of',6,1)],
    changes:[op(7,2,{op:'move',ordering:'d',entry:'b',after:null}),op(8,3,{op:'move',ordering:'d',entry:'b',after:'gone'})] };
  assert.deepStrictEqual(CE.outline(s)[0].children.map((c)=>c.id),['b','a']);
});

test('F-PCK-10 F-VIEW-2 outline scopes moves to each document after a part joins another', () => {
  const s = { fragments: [frag('d1','document','One',1,1),frag('d2','document','Two',1,2),frag('a','statement','A',1,3),frag('b','statement','B',1,4)],
    relations: [rel('r1','a','d1','part-of',5,1),rel('r2','b','d1','part-of',6,1),rel('r3','a','d2','part-of',8,3),rel('r4','b','d2','part-of',9,3)],
    changes: [op(7,2,{op:'move',ordering:'d1',entry:'b',after:null})] };
  const docs = CE.outline(s);
  assert.deepStrictEqual(docs.map((d) => [d.id, d.children.map((c) => c.id)]), [['d1',['b','a']],['d2',['a','b']]]);
});

test('F-PCK-10 outline shows a part with two parents in one document once, as compile_document does', () => {
  const s = { fragments: [frag('d','document','D',1,1),frag('a','statement','A',1,2),frag('b','statement','B',1,3)],
    relations: [rel('r1','a','d','part-of',4,1),rel('r2','b','d','part-of',5,1),rel('r3','b','a','part-of',6,1)], changes: [] };
  const tree = (n) => [n.id, n.children.map(tree)];
  assert.deepStrictEqual(CE.outline(s).map(tree), [['d', [['a', [['b', []]]]]]]);
});

test('F-VIEW-4 replay starts from no preset or policy and folds lens removal', () => {
  const lv = (n, stuffed, change, utt) => ({ n, stuffed, follow: [], blocked: [], change, utt });
  const s = { fragments: [frag('f1','goal','G',1,1)], relations: [],
    changes: [op(1,1,{op:'create',id:'f1',kind:'goal',body:'G',format:'text'}),op(2,2,{op:'preset',name:'software engineering'}),
      op(3,2,{op:'lens',id:'l1',stuffed:['f1'],follow:[],blocked:[]}),op(4,3,{op:'policy',lens:'l1',policy:{name:'goals first',slots:[]}}),
      op(5,4,{op:'lens',id:'l1',stuffed:[],follow:[],blocked:[]})],
    preset: 'software engineering',
    lenses: [{ id:'l1', removed:true, policy:{name:'goals first',slots:[]}, ordering:[], versions:[lv(1,['f1'],3,2),lv(2,[],5,4)] }] };
  assert.strictEqual(CE.replay(s, 1).preset, null, 'no preset before its op');
  assert.strictEqual(CE.replay(s, 2).lenses[0].policy, null, 'no policy before its op');
  assert.strictEqual(CE.replay(s, 3).lenses[0].removed, false, 'lens live before its removal');
  assert.strictEqual(CE.replay(s, 4).lenses[0].removed, true);
});

test('F-VIEW-4 replay folds preset and policy choices', () => {
  const s = { ...j1(), changes: [op(1,1,{op:'preset',name:'software engineering'}),op(2,2,{op:'lens',id:'l1',stuffed:['f1'],follow:[],blocked:[]}),op(3,3,{op:'policy',lens:'l1',policy:{name:'goals first',slots:[]}}),op(4,4,{op:'preset',name:null}),op(5,5,{op:'policy',lens:'l1',policy:null})],
    preset:null, lenses:[{id:'l1',removed:false,versions:[{n:1,stuffed:['f1'],follow:[],blocked:[],change:2,utt:2}],policy:null,ordering:[]}] };
  assert.strictEqual(CE.replay(s, 1).preset, 'software engineering');
  assert.strictEqual(CE.replay(s, 1).lenses.length, 0);
  assert.strictEqual(CE.replay(s, 3).lenses[0].policy.name, 'goals first');
  assert.strictEqual(CE.replay(s, 4).preset, null);
  assert.strictEqual(CE.replay(s, 5).lenses[0].policy, null);
});


test('P1.6 choice chips name the preset and cut policy', () => {
  const s = {changes:[op(1,1,{op:'preset',name:'software engineering'}),op(2,1,{op:'policy',lens:'l1',policy:{name:'goals first',slots:[]}})]};
  assert.deepStrictEqual(CE.chips(s,{changes:[1,2]}).map((c)=>c.text),['preset software engineering','policy l1: goals first']);
});
