// Pure functions of the snapshot (api.view). No DOM, no calls. The page holds no truth.
(function () {
  const CARD_W = 200, CARD_H = 84, GAP_X = 28, GAP_Y = 76, PAD = 24, CURVE = 44;

  function isDocument(kind) { return ['document', 'vision', 'functional', 'technical'].includes(kind); }

  function live(snapshot) {
    const frags = (snapshot.fragments || []).filter((f) => !f.retracted);
    const ids = new Set(frags.map((f) => f.id));
    const rels = (snapshot.relations || []).filter((r) => ids.has(r.from) && ids.has(r.to));
    return { frags, ids, rels };
  }

  // part-of children in relation order
  function childMap(frags, rels) {
    const kids = new Map(), parent = new Map();
    for (const r of rels) {
      if (r.label !== 'part-of') continue;
      if (!parent.has(r.from)) parent.set(r.from, r.to);
      if (!kids.has(r.to)) kids.set(r.to, []);
      if (!kids.get(r.to).includes(r.from)) kids.get(r.to).push(r.from);
    }
    return { kids, parent };
  }

  function documentMoves(frags, changes) {
    // Keep each document's last move for an entry in the order those moves landed.
    const latestMoves = new Map();
    for (const c of changes) {
      let op; try { op = typeof c.op === 'string' ? JSON.parse(c.op) : c.op; } catch { continue; }
      if (op.op !== 'move' || !frags.some((f) => f.id === op.ordering && isDocument(f.kind))) continue;
      const key = op.ordering + '\0' + op.entry;
      latestMoves.delete(key); latestMoves.set(key, op);
    }
    const byDocument = new Map();
    for (const op of latestMoves.values()) {
      if (!byDocument.has(op.ordering)) byDocument.set(op.ordering, []);
      byDocument.get(op.ordering).push(op);
    }
    return byDocument;
  }

  // Rows by part-of depth (root = row 0); fragments outside every part-of tree go below.
  function layout(snapshot) {
    const { frags, rels } = live(snapshot);
    const { kids, parent } = childMap(frags, rels);
    const rows = [];
    const placed = new Set();
    const place = (id, depth) => {
      if (placed.has(id)) return;
      placed.add(id);
      (rows[depth] = rows[depth] || []).push(id);
      for (const k of kids.get(id) || []) place(k, depth + 1);
    };
    const others = [];
    for (const f of frags) {
      if (parent.has(f.id)) continue;
      if (f.kind === 'project' || kids.has(f.id)) place(f.id, 0);
      else others.push(f.id);
    }
    // part-of cycles leave unplaced fragments: treat them as others
    for (const f of frags) if (!placed.has(f.id) && !others.includes(f.id)) others.push(f.id);
    const grid = rows.filter(Boolean);
    if (others.length) grid.push(others);

    const nodes = [];
    const pos = new Map();
    grid.forEach((row, ri) => {
      row.forEach((id, ci) => {
        const n = { id, row: ri, x: PAD + ci * (CARD_W + GAP_X), y: PAD + ri * (CARD_H + GAP_Y), w: CARD_W, h: CARD_H };
        nodes.push(n);
        pos.set(id, n);
      });
    });
    const edges = rels.map((r) => {
      const a = pos.get(r.from), b = pos.get(r.to);
      let x1 = a.x + a.w / 2, y1, x2 = b.x + b.w / 2, y2;
      if (a.row === b.row) {
        // Same row: a curve below both cards (cx, cy: its control point, where the label sits).
        y1 = y2 = a.y + a.h;
        return { id: r.id, from: r.from, to: r.to, label: r.label, x1, y1, x2, y2, cx: (x1 + x2) / 2, cy: y1 + CURVE };
      } else if (a.row > b.row) { y1 = a.y; y2 = b.y + b.h; }
      else { y1 = a.y + a.h; y2 = b.y; }
      return { id: r.id, from: r.from, to: r.to, label: r.label, x1, y1, x2, y2 };
    });
    const width = PAD * 2 + Math.max(1, ...grid.map((r) => r.length)) * (CARD_W + GAP_X) - GAP_X;
    const height = PAD * 2 + Math.max(1, grid.length) * (CARD_H + GAP_Y) - GAP_Y + CURVE;
    return { nodes, edges, width, height };
  }

  // Each document (a fragment part-of a project) as a tree of {id, kind, body, children}.
  function outline(snapshot) {
    const { frags, rels } = live(snapshot);
    const { kids, parent } = childMap(frags, rels);
    const moves = documentMoves(frags, snapshot.changes || []);
    const byId = new Map(frags.map((f) => [f.id, f]));
    const seenDocs = new Set();
    const node = (id, document, seen) => {
      seen.add(id);
      const f = byId.get(id);
      const children = [...(kids.get(id) || [])];
      for (const op of moves.get(document) || []) {
        if (!children.includes(op.entry)) continue;
        children.splice(children.indexOf(op.entry), 1);
        const after = op.after ? children.indexOf(op.after) : -1;
        children.splice(after + 1, 0, op.entry);
      }
      return { id, kind: f.kind, body: f.body, children: children.filter((k) => !seen.has(k)).map((k) => node(k, document, seen)) };
    };
    const docs = [];
    for (const p of frags) {
      if (p.kind !== 'project') continue;
      for (const d of kids.get(p.id) || []) if (isDocument(byId.get(d)?.kind) && !seenDocs.has(d)) {
        seenDocs.add(d); docs.push({ ...node(d, d, new Set()), project: p.id });
      }
    }
    for (const f of frags) if (isDocument(f.kind) && !parent.has(f.id) && !seenDocs.has(f.id)) docs.push(node(f.id, f.id, new Set()));
    return docs;
  }

  // ids of new fragments and relations, and of fragments whose version count grew
  function diff(before, after) {
    const out = { new: [], changed: [] };
    if (!before || !after) return out;
    const old = new Map((before.fragments || []).map((f) => [f.id, f.versions.length]));
    const oldRels = new Set((before.relations || []).map((r) => r.id));
    for (const f of after.fragments || []) {
      if (!old.has(f.id)) out.new.push(f.id);
      else if (f.versions.length > old.get(f.id)) out.changed.push(f.id);
    }
    for (const r of after.relations || []) if (!oldRels.has(r.id)) out.new.push(r.id);
    return out;
  }

  // One rule for the ids an op touches. An unrelate's endpoints survive only in its relate change.
  function opTouches(snapshot, op) {
    if (op.op === 'relate' || op.op === 'unrelate') {
      let relation = op.op === 'relate' ? op : null;
      if (!relation) for (const c of snapshot.changes || []) {
        let earlier;
        try { earlier = typeof c.op === 'string' ? JSON.parse(c.op) : c.op; } catch { continue; }
        if (earlier.op === 'relate' && earlier.id === op.id) { relation = earlier; break; }
      }
      return { fragments: relation ? [relation.from, relation.to] : [], relations: [op.id] };
    }
    if (op.op === 'focus') return { fragments: op.ids || [], relations: [] };
    return { fragments: op.id ? [op.id] : [], relations: [] };
  }

  // One chip per change of an utterance: its text and the ids it touched.
  function chips(snapshot, utterance) {
    const bySeq = new Map((snapshot.changes || []).map((c) => [c.seq, c]));
    const out = [];
    for (const seq of utterance.changes || []) {
      const c = bySeq.get(seq);
      if (!c) continue;
      let op;
      try { op = typeof c.op === 'string' ? JSON.parse(c.op) : c.op; } catch { continue; }
      const ids = opTouches(snapshot, op);
      const text = op.op + (op.op === 'create' ? ' ' + op.kind : op.op === 'relate' ? ' ' + op.label : op.op === 'preset' ? ' ' + (op.name || 'none') : op.op === 'policy' ? ' ' + op.lens + ': ' + (op.policy?.name || 'none') : '');
      out.push({ seq, text, touched: [...ids.relations, ...ids.fragments] });
    }
    return out;
  }

  function replay(snapshot, through) {
    const fragments = [], relations = [], focus = [];
    let preset = null;
    const lenses = (snapshot.lenses || []).map((lens) => ({ ...lens, versions: lens.versions.filter((v) => v.utt <= through), policy: null }))
      .filter((lens) => lens.versions.length);
    const lensById = new Map(lenses.map((lens) => [lens.id, lens]));
    const fs = new Map(), rs = new Map();
    const changes = (snapshot.changes || []).filter((c) => c.utt <= through);
    for (const change of changes) {
      let op;
      try { op = typeof change.op === 'string' ? JSON.parse(change.op) : change.op; } catch { continue; }
      if (op.op === 'create') {
        const f = { id: op.id, kind: op.kind, format: op.format || 'text', body: op.body,
          versions: [{ n: 1, body: op.body, change: change.seq, utt: change.utt }], retracted: false };
        fragments.push(f); fs.set(f.id, f);
      } else if (op.op === 'revise' && fs.has(op.id)) {
        const f = fs.get(op.id);
        f.versions.push({ n: f.versions.length + 1, body: op.body, change: change.seq, utt: change.utt });
        f.body = op.body;
      } else if (op.op === 'retract' && fs.has(op.id)) {
        fs.get(op.id).retracted = true;
        const i = focus.indexOf(op.id); if (i !== -1) focus.splice(i, 1);
      } else if (op.op === 'relate') {
        const r = { id: op.id, from: op.from, to: op.to, label: op.label, change: change.seq, utt: change.utt };
        relations.push(r); rs.set(r.id, r);
      } else if (op.op === 'unrelate' && rs.has(op.id)) {
        relations.splice(relations.indexOf(rs.get(op.id)), 1); rs.delete(op.id);
      } else if (op.op === 'focus') focus.splice(0, focus.length, ...(op.ids || []));
      else if (op.op === 'preset') preset = op.name;
      else if (op.op === 'policy' && lensById.has(op.lens)) lensById.get(op.lens).policy = op.policy;
      else if (op.op === 'lens' && lensById.has(op.id)) lensById.get(op.id).removed = !op.stuffed.length && !op.follow.length && !op.blocked.length;
    }
    return { ...snapshot, changes, fragments, relations, focus, preset, lenses };
  }

  const MAX_DIFF_WORDS = 300;
  function versionDiff(before, after) {
    const a = before.match(/\S+/g) || [], b = after.match(/\S+/g) || [];
    if (a.length > MAX_DIFF_WORDS || b.length > MAX_DIFF_WORDS)
      return [{ kind: 'replaced', text: 'Version replaced; too long to compare word by word.' }];
    const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const pieces = []; let i = 0, j = 0;
    const add = (kind, word) => {
      if (pieces.length && pieces[pieces.length - 1].kind === kind) pieces[pieces.length - 1].text += ' ' + word;
      else pieces.push({ kind, text: word });
    };
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { add('same', a[i]); i++; j++; }
      else if (i < a.length && (j === b.length || dp[i + 1][j] >= dp[i][j + 1])) add('removed', a[i++]);
      else add('added', b[j++]);
    }
    return pieces;
  }

  function touches(snapshot, utt) {
    const fragments = new Set(), relations = new Set(), versions = [];
    for (const c of snapshot.changes || []) {
      if (c.utt !== utt) continue;
      let op;
      try { op = typeof c.op === 'string' ? JSON.parse(c.op) : c.op; } catch { continue; }
      const ids = opTouches(snapshot, op);
      for (const id of ids.fragments) fragments.add(id);
      for (const id of ids.relations) relations.add(id);
      if (op.op === 'create' || op.op === 'revise') {
        const f = (snapshot.fragments || []).find((x) => x.id === op.id);
        const v = f && f.versions.find((x) => x.change === c.seq);
        if (v) versions.push({ id: op.id, n: v.n });
      }
    }
    return { fragments: [...fragments], relations: [...relations], versions };
  }

  // The ask of utterance `seq`, each proposal in words: {utt, question, items:[{op, text, ids}]}.
  function asking(snapshot, seq) {
    const frags = new Map((snapshot.fragments || []).map((f) => [f.id, f]));
    const rels = new Map((snapshot.relations || []).map((r) => [r.id, r]));
    const quote = (s) => '“' + s + '”';
    const of = (id) => { const f = frags.get(id); return f ? f.kind + ' ' + quote(f.body) : String(id); };
    const bodyOf = (id) => { const f = frags.get(id); return f ? quote(f.body) : String(id); };
    for (const c of snapshot.changes || []) {
      if (c.utt !== seq) continue;
      let ask;
      try { ask = typeof c.op === 'string' ? JSON.parse(c.op) : c.op; } catch { continue; }
      if (ask.op !== 'ask') continue;
      const items = (ask.proposals || []).map((p) => {
        let text = p.op, ids = [];
        if (p.op === 'create') text = 'create ' + p.kind + ' ' + quote(p.body);
        else if (p.op === 'revise') { text = 'revise ' + of(p.id) + ' to ' + quote(p.body); ids = [p.id]; }
        else if (p.op === 'retract') { text = 'retract ' + of(p.id); ids = [p.id]; }
        else if (p.op === 'relate') { text = 'relate ' + p.label + ' ' + bodyOf(p.from) + ' → ' + bodyOf(p.to); ids = [p.from, p.to]; }
        else if (p.op === 'unrelate') { const r = rels.get(p.id); text = 'unrelate ' + (r ? r.label + ' ' + bodyOf(r.from) + ' → ' + bodyOf(r.to) : p.id); }
        else if (p.op === 'focus') { ids = p.ids || []; text = 'focus ' + ids.map(bodyOf).join(', '); }
        return { op: p.op, text, ids };
      });
      return { utt: seq, question: ask.question, items };
    }
    return null;
  }

  function question(snapshot) {
    return snapshot.question == null ? null : asking(snapshot, snapshot.question);
  }

  const CE = { asking, question, isDocument, layout, outline, diff, chips, replay, versionDiff, touches };
  globalThis.CE = CE;
  if (typeof module !== 'undefined') module.exports = CE;
})();
