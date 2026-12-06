// Pure functions of the snapshot (api.view). No DOM, no calls. The page holds no truth.
(function () {
  const CARD_W = 200, CARD_H = 84, GAP_X = 28, GAP_Y = 76, PAD = 24, CURVE = 44;

  function live(snapshot) {
    const frags = (snapshot.fragments || []).filter((f) => !f.retracted);
    const ids = new Set(frags.map((f) => f.id));
    const rels = (snapshot.relations || []).filter((r) => ids.has(r.from) && ids.has(r.to));
    return { frags, ids, rels };
  }

  // part-of children in creation order
  function childMap(frags, rels) {
    const kids = new Map(), parent = new Map();
    const order = new Map(frags.map((f, i) => [f.id, i]));
    for (const r of rels) {
      if (r.label !== 'part-of') continue;
      if (!parent.has(r.from)) parent.set(r.from, r.to);
      if (!kids.has(r.to)) kids.set(r.to, []);
      kids.get(r.to).push(r.from);
    }
    for (const list of kids.values()) list.sort((a, b) => order.get(a) - order.get(b));
    return { kids, parent };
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
    const { kids } = childMap(frags, rels);
    const byId = new Map(frags.map((f) => [f.id, f]));
    const seen = new Set();
    const node = (id) => {
      seen.add(id);
      const f = byId.get(id);
      return { id, kind: f.kind, body: f.body, children: (kids.get(id) || []).filter((k) => !seen.has(k)).map(node) };
    };
    const docs = [];
    for (const p of frags) {
      if (p.kind !== 'project') continue;
      for (const d of kids.get(p.id) || []) docs.push({ ...node(d), project: p.id });
    }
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

  // One chip per change of an utterance: its text and the ids it touched.
  function chips(snapshot, utterance) {
    const bySeq = new Map((snapshot.changes || []).map((c) => [c.seq, c]));
    const out = [];
    for (const seq of utterance.changes || []) {
      const c = bySeq.get(seq);
      if (!c) continue;
      let op;
      try { op = JSON.parse(c.op); } catch (e) { continue; }
      let text = op.op, touched = [];
      if (op.op === 'create') { text += ' ' + op.kind; touched = [op.id]; }
      else if (op.op === 'relate') { text += ' ' + op.label; touched = [op.id, op.from, op.to]; }
      else if (op.op === 'focus') touched = op.ids || [];
      else touched = [op.id];
      out.push({ seq, text, touched });
    }
    return out;
  }

  const CE = { layout, outline, diff, chips };
  globalThis.CE = CE;
  if (typeof module !== 'undefined') module.exports = CE;
})();
