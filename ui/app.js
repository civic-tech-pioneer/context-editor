// Thin page: calls api.*, renders the snapshot with CE (model.js). Holds no truth.
(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const MARK_MS = 2000;
  let snap = null, replayAt = null, marks = new Map(), touched = null, openId = null;
  const turns = [];
  let turning = false;
  let turnRead = null;
  let selectedLens = null, lensPicked = false, lensMarks = new Map(), cutText = null, cutLens = null;
  let lensNote = ''; // why the shown lens went away, until another lens is shown
  let alertFrom = null; // the call whose failure the alert shows; its next success or a new submit clears it
  let firstRead = true;

  function el(tag, attrs, text, ns) {
    const e = ns ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }

  function fail(call, e) {
    alertFrom = call;
    const message = (e && e.message) || String(e);
    const limit = /^too_long: at most (\d+) bytes$/.exec(message);
    $('alert').textContent = limit ? `This line is too long (at most ${limit[1]} bytes).`
      : /\btrap\b|state key .* changed after this call read it/i.test(message)
        ? 'The editor could not finish this action. Try again.' : message;
  }
  function clearAlert(call) { if (call === undefined || alertFrom === call) { alertFrom = null; $('alert').textContent = ''; } }

  // api call: rejects on transport errors, {err} on WIT errors; resolves to the ok value
  async function api(fn, args) {
    const r = await watane.call('api.' + fn, args == null ? null : args);
    if (r && r.err !== undefined) {
      const error = new Error(r.err);
      error.wit = true;
      throw error;
    }
    return r.ok;
  }

  function mark(delta) {
    const until = Date.now() + MARK_MS;
    for (const id of delta.new) marks.set(id, { kind: 'new', until });
    for (const id of delta.changed) marks.set(id, { kind: 'changed', until });
    if (marks.size) setTimeout(expire, MARK_MS + 50);
  }
  function expire() {
    const now = Date.now();
    for (const [id, m] of marks) if (m.until <= now) marks.delete(id);
    render();
  }

  async function read() {
    try {
      // A new page owns no in-flight calls from its predecessor. Recover their
      // committed pending rows before showing the log.
      if (firstRead && !turns.length) {
        // Claim this recovery before awaiting the host so a second changed
        // event cannot start another one against a newly submitted line.
        firstRead = false;
        try { await api('recover'); }
        catch (e) { firstRead = true; throw e; }
      }
      const next = await api('view');
      if (snap) mark(CE.diff(snap, next));
      const previousLenses = snap && new Set((snap.lenses || []).map((l) => l.id));
      snap = next;
      const liveLenses = (snap.lenses || []).filter((l) => !l.removed);
      const documents = CE.outline(snap);
      const newLens = previousLenses && liveLenses.findLast((l) => !previousLenses.has(l.id));
      if (newLens) { selectedLens = newLens.id; lensPicked = false; cutText = null; cutLens = null; lensNote = ''; }
      if (selectedLens && !liveLenses.some((l) => l.id === selectedLens) && !documents.some((d) => d.id === selectedLens)) {
        const gone = (snap.lenses || []).find((l) => l.id === selectedLens);
        const by = gone && gone.removed ? gone.versions[gone.versions.length - 1].utt : null;
        lensNote = 'Lens ' + selectedLens + (by != null ? ' was removed by line ' + by : ' is gone') + '; showing the whole context.';
        selectedLens = null; lensPicked = true; cutText = null; cutLens = null;
      }
      if (!selectedLens && !lensPicked && liveLenses.length) selectedLens = liveLenses[liveLenses.length - 1].id;
      if (!selectedLens && !lensPicked && documents.length) selectedLens = documents[0].id;
      if (selectedLens) {
        const lens = selectedLens;
        try {
          const resolved = liveLenses.some((l) => l.id === lens) ? await api('resolve', { lens }) : [];
          // A later pick owns the marks and the cut; this read still renders.
          if (lens === selectedLens) lensMarks = new Map(resolved.map((m) => [m.id, m.status]));
          if (lens === selectedLens && cutLens === lens) {
            const text = await api('compile', { lens });
            if (lens === selectedLens && cutLens === lens) cutText = text;
          }
        } catch (e) { if (lens === selectedLens) { lensMarks = new Map(); cutText = null; cutLens = null; fail('resolve', e); } }
      } else lensMarks = new Map();
      clearAlert('view');
      render();
    } catch (e) { fail('view', e); }
  }

  // One awaited call at a time: the next prompt sees the previous turn's applied changes.
  async function runTurns() {
    if (turning) return;
    turning = true;
    while (turns.length) {
      const item = turns[0];
      turnRead = null;
      // A queued submit starts after its predecessors; count stored lines then.
      item.before = snap?.log.length || 0;
      item.started = true;
      let failedSubmit = false;
      let failedTransport = false;
      try {
        await api(item.fn, item.args);
        clearAlert(item.fn);
      } catch (e) {
        fail(item.fn, e);
        // A WIT refusal did not leave a committed pending call to recover.
        if (!e.wit) { firstRead = true; failedTransport = true; }
        failedSubmit = item.fn === 'submit';
      }
      turns.shift();
      if (failedTransport) { if (turnRead) await turnRead; await read(); }
      else if (turnRead) await turnRead;
      else await read();
      if (failedSubmit && !$('say').value && !snap?.log.some((u) => u.seq > item.before && u.text === item.args.text)) {
        $('say').value = item.args.text;
      }
      render();
    }
    turning = false;
  }

  function shown() { return replayAt === null ? snap : CE.replay(snap, replayAt); }

  function renderLog() {
    const ol = $('log');
    ol.replaceChildren();
    for (const u of snap.log) {
      const working = turns.some((item) => item.fn === 'retry' && item.args.seq === u.seq);
      const stateName = working ? 'pending' : u.state;
      const ask = u.state === 'asked' ? CE.asking(snap, u.seq) : null;
      const answered = u['answered-by'] != null;
      const li = el('li', { class: 'utt' + (ask && !answered && replayAt === null ? ' open' : '') + (replayAt !== null && u.seq > replayAt ? ' future' : ''), 'data-seq': u.seq, 'data-state': stateName, tabindex: 0 });
      li.appendChild(el('div', { class: 'text' }, u.text));
      let state = stateName;
      if (stateName === 'pending') state = 'translating…';
      else if (u.cause) state = u.state + ': ' + u.cause;
      li.appendChild(el('div', { class: 'state' }, state));
      if (stateName === 'untranslated') {
        const retry = el('button', { type: 'button', class: 'retry' }, 'Retry');
        retry.addEventListener('click', () => doRetry(u.seq));
        li.appendChild(retry);
      }
      if (ask) {
        const box = el('div', { class: 'ask' });
        box.appendChild(el('div', { class: 'question' }, ask.question));
        for (const it of ask.items) box.appendChild(el('div', { class: 'proposal' }, it.text));
        if (answered) box.appendChild(el('div', { class: 'settled' }, 'settled by line ' + u['answered-by']));
        li.appendChild(box);
      }
      const known = new Map(shown().fragments.filter((f) => !f.retracted).map((f) => [f.id, f]));
      const about = (u.touched || []).filter((id) => known.has(id));
      if (about.length) {
        const row = el('div', { class: 'abouts' });
        for (const id of about) row.appendChild(el('span', { class: 'about' }, known.get(id).kind + ' “' + known.get(id).body + '”'));
        li.appendChild(row);
      }
      const chips = CE.chips(snap, u);
      if (chips.length) {
        const row = el('div', { class: 'chips' });
        for (const c of chips) {
          const attrs = { class: 'chip' };
          const fragment = c.touched.length === 1 ? c.touched[0] : null; // a change on one fragment
          if (fragment) { attrs['data-id'] = fragment; attrs.role = 'button'; attrs.tabindex = 0; }
          const chip = el('span', attrs, c.text);
          if (fragment) {
            chip.addEventListener('click', () => openPanel(fragment));
            chip.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') openPanel(fragment); });
          }
          row.appendChild(chip);
        }
        li.appendChild(row);
      }
      const showTouches = () => { touched = replayAt !== null && u.seq > replayAt ? null : CE.touches(snap, u.seq); paintTouched(); renderPanel(); };
      li.addEventListener('mouseenter', showTouches);
      li.addEventListener('focus', showTouches);
      const clearTouches = () => { touched = null; paintTouched(); renderPanel(); };
      li.addEventListener('mouseleave', clearTouches);
      li.addEventListener('blur', clearTouches);
      ol.appendChild(li);
    }
    let nextSeq = snap.log.length + 1;
    for (const [index, item] of turns.entries()) {
      if (item.fn !== 'submit') continue;
      const last = snap.log.at(-1);
      if (index === 0 && item.started && last && last.seq > item.before && last.text === item.args.text) continue;
      const seq = nextSeq++;
      const li = el('li', { class: 'utt' + (index ? ' queued' : ''), 'data-seq': seq, 'data-state': index ? 'queued' : 'pending' });
      li.appendChild(el('div', { class: 'text' }, item.args.text));
      li.appendChild(el('div', { class: 'state' }, index ? 'queued, translating…' : 'translating…'));
      ol.appendChild(li);
    }
    ol.lastElementChild && ol.lastElementChild.scrollIntoView({ block: 'nearest' });
  }

  async function doRetry(seq) {
    turns.push({ fn: 'retry', args: { seq } });
    render();
    return runTurns();
  }

  function paintTouched() {
    for (const n of document.querySelectorAll('[data-id]')) n.classList.toggle('touched', touched && touched.fragments.includes(n.dataset.id));
    for (const n of document.querySelectorAll('.edge')) n.classList.toggle('touched', touched && touched.relations.includes(n.dataset.id));
  }

  function wrap(text, width, lines) {
    const words = String(text).split(/\s+/), out = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > width && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    }
    if (cur) out.push(cur);
    if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].slice(0, width - 1) + '…'; }
    return out;
  }

  function markClass(id) { const m = marks.get(id); return m ? ' ' + m.kind : ''; }

  function renderGraph() {
    const view = shown();
    const L = CE.layout(view);
    const byId = new Map(view.fragments.map((f) => [f.id, f]));
    const focus = new Set(view.focus);
    const proposed = new Set(replayAt === null && CE.question(snap) ? CE.question(snap).items.flatMap((i) => i.ids) : []);
    const svg = el('svg', { width: L.width, height: L.height, viewBox: '0 0 ' + L.width + ' ' + L.height }, null, true);
    const defs = el('defs', {}, null, true);
    const m = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, null, true);
    m.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrowhead' }, null, true));
    defs.appendChild(m);
    svg.appendChild(defs);
    for (const e of L.edges) {
      const g = el('g', { class: 'edge' + markClass(e.id), 'data-id': e.id, 'data-label': e.label }, null, true);
      if (e.cx != null) {
        g.appendChild(el('path', { d: `M${e.x1},${e.y1} Q${e.cx},${e.cy} ${e.x2},${e.y2}`, fill: 'none', 'marker-end': 'url(#arrow)' }, null, true));
      } else {
        g.appendChild(el('line', { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, 'marker-end': 'url(#arrow)' }, null, true));
      }
      const lx = e.cx != null ? e.cx : (e.x1 + e.x2) / 2;
      const ly = e.cx != null ? (e.y1 + e.cy) / 2 + 12 : (e.y1 + e.y2) / 2 - 3;
      const t = el('text', { x: lx, y: ly, 'text-anchor': 'middle', class: 'label' }, e.label, true);
      g.appendChild(t);
      svg.appendChild(g);
    }
    for (const n of L.nodes) {
      const f = byId.get(n.id);
      const lensStatus = replayAt === null ? lensMarks.get(f.id) : null;
      const cls = 'card' + (focus.has(f.id) ? ' focus' : '') + (proposed.has(f.id) ? ' proposed' : '') + (lensStatus ? ' ' + lensStatus : '') + markClass(f.id);
      const g = el('g', { class: cls, 'data-id': f.id, transform: 'translate(' + n.x + ',' + n.y + ')', tabindex: 0 }, null, true);
      g.appendChild(el('rect', { width: n.w, height: n.h, rx: 8 }, null, true));
      g.appendChild(el('text', { x: 10, y: 17, class: 'kind' }, f.kind, true));
      const v = f.versions.length ? f.versions[f.versions.length - 1].n : 1;
      g.appendChild(el('text', { x: n.w - 10, y: 17, 'text-anchor': 'end', class: 'badge' }, 'v' + v, true));
      // The lens status has its own line under the kind, so it never overlaps it; the body gives up a line.
      if (lensStatus) g.appendChild(el('text', { x: 10, y: 34, class: 'lens-status' }, lensStatus, true));
      const top = lensStatus ? 52 : 38;
      wrap(f.body, 28, lensStatus ? 2 : 3).forEach((line, i) => g.appendChild(el('text', { x: 10, y: top + i * 16, class: 'body' }, line, true)));
      g.addEventListener('click', () => openPanel(f.id));
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') openPanel(f.id); });
      svg.appendChild(g);
    }
    $('graph').replaceChildren(svg);
  }

  function renderDocs() {
    const box = $('docs');
    box.replaceChildren();
    const item = (n) => {
      const li = el('li', { class: n.kind, 'data-id': n.id });
      li.className = n.kind + markClass(n.id);
      li.appendChild(el('span', {}, n.body));
      if (n.children.length) {
        const ul = el('ul');
        n.children.forEach((c) => ul.appendChild(item(c)));
        li.appendChild(ul);
      }
      return li;
    };
    for (const d of CE.outline(shown())) {
      const sec = el('article', { class: 'doc' + markClass(d.id), 'data-id': d.id });
      sec.appendChild(el('h3', {}, d.body));
      const ul = el('ul');
      d.children.forEach((c) => ul.appendChild(item(c)));
      sec.appendChild(ul);
      box.appendChild(sec);
    }
    if (!box.children.length) box.appendChild(el('p', { class: 'empty' }, 'No documents yet.'));
  }

  function openPanel(id) { openId = id; renderPanel(); }
  function renderPanel() {
    const p = $('panel');
    const f = snap && openId && shown().fragments.find((x) => x.id === openId);
    if (!f) { p.hidden = true; return; }
    p.replaceChildren();
    const close = el('button', { type: 'button', class: 'close', 'aria-label': 'Close' }, '×');
    close.addEventListener('click', () => { openId = null; renderPanel(); });
    p.appendChild(close);
    p.appendChild(el('h3', {}, f.kind + ' ' + f.id));
    if (f.retracted) {
      const c = shown().changes.find((x) => { try { const o = JSON.parse(x.op); return o.op === 'retract' && o.id === f.id; } catch { return false; } });
      p.appendChild(el('div', { class: 'retracted' }, c ? 'Retracted by line ' + c.utt : 'Retracted'));
    }
    for (const v of f.versions.slice().reverse()) {
      const u = snap.log.find((x) => x.seq === v.utt);
      const d = el('div', { class: 'version' });
      d.appendChild(el('div', { class: 'vn' }, 'v' + v.n));
      const previous = f.versions[v.n - 2];
      if (previous) {
        const diff = el('div', { class: 'vdiff' });
        for (const part of CE.versionDiff(previous.body, v.body)) {
          const tag = part.kind === 'removed' ? 'del' : part.kind === 'added' ? 'ins' : 'span';
          diff.appendChild(el(tag, { class: part.kind }, part.text + ' '));
        }
        d.appendChild(diff);
      }
      d.appendChild(el('div', { class: 'vbody' }, v.body));
      d.appendChild(el('div', { class: 'vutt' }, u ? '“' + u.text + '”' : 'utterance ' + v.utt));
      if (touched && touched.versions.some((x) => x.id === f.id && x.n === v.n)) d.className += ' touched';
      p.appendChild(d);
    }
    p.hidden = false;
  }

  // A lens in a few words: its first two stuffed fragments by a short name, then how many more.
  const NAME_CHARS = 24;
  function lensLabel(stuffed, view) {
    const name = (id) => {
      const f = view.fragments.find((x) => x.id === id);
      if (!f) return id;
      if (f.format === 'mermaid') return f.kind;
      const line = (f.body.split('\n').find((x) => x.trim()) || '').split(/\s+/).filter(Boolean).join(' ');
      return line.length > NAME_CHARS ? line.slice(0, NAME_CHARS).trimEnd() + '…' : line || f.kind;
    };
    if (!stuffed.length) return 'empty';
    const shown = stuffed.slice(0, 2).map(name).join(', ');
    return stuffed.length > 2 ? shown + ' +' + (stuffed.length - 2) : shown;
  }

  function render() {
    if (!snap) return;
    const view = shown();
    renderLog(); renderGraph(); renderDocs(); renderPanel(); paintTouched();
    const picker = $('lens');
    picker.replaceChildren(el('option', { value: '' }, 'Whole context'));
    for (const l of (view.lenses || []).filter((l) => !l.removed)) {
      const v = l.versions[l.versions.length - 1];
      picker.appendChild(el('option', { value: l.id }, 'Lens ' + l.id + ' v' + v.n + ': ' + lensLabel(v.stuffed, view)));
    }
    for (const d of CE.outline(view)) picker.appendChild(el('option', { value: d.id }, 'Document: ' + d.body));
    const visibleSelection = Array.from(picker.children).some((option) => option.value === selectedLens) ? selectedLens : null;
    picker.value = visibleSelection || '';
    $('preset').textContent = 'Preset: ' + (view.preset || 'none');
    const chosen = (view.lenses || []).find((l) => l.id === visibleSelection && !l.removed);
    let policy = null;
    try { policy = chosen && chosen.policy ? (typeof chosen.policy === 'string' ? JSON.parse(chosen.policy) : chosen.policy) : null; } catch {}
    $('policy').textContent = visibleSelection ? 'Policy: ' + (policy?.name || 'none') : '';
    $('lens-note').textContent = lensNote;
    $('compile').disabled = !visibleSelection || replayAt !== null;
    $('compile-hint').textContent = replayAt !== null ? 'Compile at the present.' : '';
    const showCut = replayAt === null && visibleSelection !== null && cutLens === visibleSelection && cutText !== null;
    $('cut').hidden = !showCut;
    $('cut-text').textContent = showCut ? cutText : '';
    $('copy').disabled = !showCut;
    const control = $('replay');
    control.max = String(snap.log.length);
    control.value = String(replayAt === null ? snap.log.length : replayAt);
    $('replay-label').textContent = replayAt === null ? 'Present' : replayAt === 0 ? 'Before the first utterance' : 'After utterance ' + replayAt;
  }

  $('speak').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const field = $('say');
    const text = field.value;
    if (!text.trim()) return;
    replayAt = null; render();
    field.value = '';
    clearAlert();
    turns.push({ fn: 'submit', args: { text } });
    render();
    runTurns();
  });

  $('replay').addEventListener('input', (ev) => {
    const n = Number(ev.target.value);
    replayAt = n >= snap.log.length ? null : n;
    render();
  });

  $('lens').addEventListener('change', async (ev) => {
    selectedLens = ev.target.value || null; lensPicked = true; cutText = null; cutLens = null; lensMarks = new Map(); lensNote = '';
    if (selectedLens) {
      const lens = selectedLens;
      try {
        const resolved = (snap.lenses || []).some((l) => l.id === lens && !l.removed) ? await api('resolve', { lens }) : [];
        if (lens !== selectedLens) return;
        lensMarks = new Map(resolved.map((m) => [m.id, m.status]));
      } catch (e) { if (lens === selectedLens) fail('resolve', e); }
    }
    render();
  });
  $('compile').addEventListener('click', async () => {
    if (!selectedLens || replayAt !== null) return;
    const lens = selectedLens;
    try {
      const text = await api('compile', { lens });
      if (lens !== selectedLens || replayAt !== null) return;
      cutText = text; cutLens = lens; clearAlert('compile'); render();
    } catch (e) { if (lens === selectedLens) fail('compile', e); }
  });
  $('copy').addEventListener('click', async () => {
    if (cutText === null || cutLens !== selectedLens || replayAt !== null) return;
    try { await navigator.clipboard.writeText(cutText); clearAlert('copy'); }
    catch (e) { fail('copy', e); }
  });

  watane.on((message) => { if (message.type === 'changed') {
    const reading = read();
    if (turning) turnRead = reading;
  } });
})();
