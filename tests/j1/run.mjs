// J1 to J7's lines end to end on a served watane (design/FUNCTIONAL.md J1 to J7;
// TECHNICAL 4, 7). Slow: it builds two
// mods and drives Chromium; it proves what no contract test can: the real kernel route
// (`mods:agent/sessions` linked by watane to a provider), the mod's exact prompts against the mock
// harness's scripts, and the page showing each change land without a reload.
//
// node tests/j1/run.mjs      exit 0 pass, 1 a failed step (named), 2 a missing prerequisite.
// AGENT_MOCK_DIR=<agentic-harness>/mock uses that mock instead of cloning the pinned commit;
// J1_SCREENSHOT=<file.png> saves the page at the end.
// CHROMIUM_PATH=<path> selects a system Chromium; otherwise Playwright uses its installed browser.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MOCK_REPO = 'https://github.com/civic-tech-pioneer/agentic-harness.git';
const MOCK_COMMIT = 'a114461d5ff806460a30b1d8a09458b0e5565488';
const REAL_KERNEL = process.env.CE_REAL_KERNEL === '1';
const KERNEL_COMMIT = '07836a889d1cae85aaf5a4e1fd8530c86b62ae3b';
const STEP_MS = 20000;

let step = 'start';
const say = (s) => { step = s; console.log('- ' + s); };
const missing = (what) => { console.error('missing prerequisite: ' + what); process.exit(2); };
const run = (cmd, args, opts = {}) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }); }
  catch (e) { throw new Error(`${cmd} ${args.join(' ')}: ${String(e.stdout || e.stderr || e.message).trim()}`); }
};
function patch(file, anchor, replacement) {
  const source = readFileSync(file, 'utf8');
  if (!source.includes(anchor) || source.indexOf(anchor) !== source.lastIndexOf(anchor)) {
    throw new Error(`fixture patch anchor missing or repeated in ${file}: ${anchor}`);
  }
  writeFileSync(file, source.replace(anchor, replacement));
}
const json = (out) => JSON.parse(out.trim().split('\n').pop());
const ok = (result, label) => { if (!result || result.err !== undefined || result.ok === undefined) throw new Error(label + ': ' + JSON.stringify(result)); return result.ok; };
async function until(label, read, ms = STEP_MS) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) {
    try { last = await read(); if (last) return last; } catch (e) { last = String(e); }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ': timed out (' + JSON.stringify(last) + ')');
}

function fixture() {
  const src = readFileSync(join(ROOT, 'logic/src/j1.rs'), 'utf8');
  const m = src.match(/r##"([\s\S]*)"##/);
  if (!m) throw new Error('no fixture in logic/src/j1.rs');
  return JSON.parse(m[1]);
}

let playwright;
try { run('watane-dev', ['--version']); } catch { missing('watane-dev on PATH'); }
try { playwright = createRequire(join(process.cwd(), 'x'))('playwright'); } catch {
  try { playwright = createRequire(import.meta.url)('playwright'); } catch { missing('the playwright package (npm i playwright)'); }
}

const tmp = mkdtempSync(join(tmpdir(), 'ce-j1-'));
const mod = join(tmp, 'context-editor');
let served = false, browser = null, lastTab = null;

function call(port, host, fn, args) {
  const origin = `http://${host}.localhost:${port}`;
  const body = JSON.stringify({ fn, args });
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port, path: '/call', method: 'POST', headers: {
      Host: `${host}.localhost:${port}`, Origin: origin, 'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    } }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          const r = JSON.parse(data);
          if (r.error) fail(new Error(`${fn}: ${JSON.stringify(r.error)}`)); else ok(r.value);
        } catch (e) { fail(e); }
      });
    });
    req.on('error', fail);
    req.end(body);
  });
}

try {
  const fx = fixture();

  const agent = join(tmp, 'agent');
  if (REAL_KERNEL) {
    say('the real kernel at ' + KERNEL_COMMIT.slice(0, 8));
    let source = process.env.AGENT_KERNEL_DIR;
    if (!source) {
      source = join(tmp, 'agentic-harness');
      run('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', MOCK_REPO, source]);
      run('git', ['-C', source, 'checkout', '--quiet', KERNEL_COMMIT]);
    }
    const kernel = join(source, 'kernel');
    const target = process.env.AGENT_KERNEL_TARGET || join(kernel, 'target');
    if (!existsSync(join(target, 'wasm32-wasip2/release/agent_mod.wasm'))) {
      run('cargo', ['build', '--locked', '--release', '--target', 'wasm32-wasip2', '-p', 'agent-mod'], { cwd: kernel, timeout: 900000 });
    }
    cpSync(join(kernel, 'wasm'), agent, { recursive: true, filter: (p) => !/\/(target|\.git)(\/|$)|logic\.wasm$/.test(p) });
    cpSync(join(target, 'wasm32-wasip2/release/agent_mod.wasm'), join(agent, 'logic.wasm'));
    rmSync(join(agent, 'ui'), { recursive: true, force: true });
    cpSync(join(source, 'ui'), join(agent, 'ui'), { recursive: true });
    const added = json(run('watane-dev', ['add', join(source, 'provider'), '--json', '--dir', agent]));
    if (!added.ok) throw new Error('kernel provider: ' + JSON.stringify(added.errors));
  } else {
    say('the mock harness at ' + MOCK_COMMIT.slice(0, 8));
    let mockSrc = process.env.AGENT_MOCK_DIR;
    if (!mockSrc) {
      const checkout = join(tmp, 'agentic-harness');
      run('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', MOCK_REPO, checkout]);
      run('git', ['-C', checkout, 'checkout', '--quiet', MOCK_COMMIT, '--', 'mock']);
      mockSrc = join(checkout, 'mock');
    }
    cpSync(mockSrc, agent, { recursive: true, filter: (p) => !/\/(target|\.git)(\/|$)|logic\.wasm$/.test(p) });
    // Both mods use the host WIT of this watane release.
    cpSync(join(ROOT, 'wit/deps/watane-host/host.wit'), join(agent, 'wit/deps/watane-host/host.wit'));
    say("the mock's own contract test (its part of C5 conformance)");
    const mt = json(run('watane-dev', ['test', '--json', '--dir', agent]));
    if (!mt.ok) throw new Error('mock contract test: ' + JSON.stringify(mt.errors));
  }

  say('serve the context editor with mods:agent linked to the ' + (REAL_KERNEL ? 'real kernel' : 'mock'));
  cpSync(ROOT, mod, { recursive: true, filter: (p) => !/\/(target|\.git|node_modules|profile|factory|design|\.github|\.claude)(\/|$)|logic\.wasm$/.test(p.slice(ROOT.length)) });
  if (REAL_KERNEL) {
    cpSync(join(agent, 'wit/deps'), join(mod, 'wit/deps'), { recursive: true });
    const added = json(run('watane-dev', ['add', agent, '--json', '--dir', mod]));
    if (!added.ok) throw new Error('context editor agent dependency: ' + JSON.stringify(added.errors));
  }
  const profile = join(tmp, 'context-editor-profile');
  if (REAL_KERNEL) {
    cpSync(join(ROOT, 'profile'), profile, { recursive: true, filter: (p) => !/\/(target|logic\.wasm)$/.test(p) });
    // Watane's preview includes a sibling only when its root imports an interface from that
    // sibling. Add a fixture-only ping to the staged copy; the shipped offer stays unchanged.
    const profileWorld = join(profile, 'wit/world.wit');
    patch(profileWorld, 'world context-editor-profile-mod {',
      'interface fixture { ping: async func() -> string; }\n\nworld context-editor-profile-mod {\n  export fixture;');
    const profileLogic = join(profile, 'logic/src/lib.rs');
    patch(profileLogic, 'struct Mod;',
      'struct Mod;\nimpl exports::mods::context_editor_profile::fixture::Guest for Mod {\n    async fn ping() -> String { "ok".into() }\n}');
    cpSync(join(agent, 'wit/deps'), join(profile, 'wit/deps'), { recursive: true });
    writeFileSync(join(profile, '.watane-dev.json'), JSON.stringify({ local_providers: { agent } }));
    const linked = json(run('watane-dev', ['add', agent, '--json', '--dir', profile]));
    if (!linked.ok) throw new Error('companion kernel dependency: ' + JSON.stringify(linked.errors));
    const added = json(run('watane-dev', ['add', profile, '--json', '--dir', mod]));
    if (!added.ok) throw new Error('companion profile dependency: ' + JSON.stringify(added.errors));
    // This extra import is test-only; production context-editor calls only sessions.
    const world = join(mod, 'wit/world.wit');
    patch(world, '  export api;', '  import mods:context-editor-profile/fixture@0.2.0;\n  export api;');
    const logic = join(mod, 'logic/src/lib.rs');
    patch(logic,
      '    async fn view() -> Result<wit::Snapshot, String> {\n        guard(&caller())?;',
      '    async fn view() -> Result<wit::Snapshot, String> {\n        guard(&caller())?;\n        let _ = mods::context_editor_profile::fixture::ping().await;');
    for (const name of readdirSync(join(mod, 'tests')).filter((name) => name.endsWith('.json'))) {
      const file = join(mod, 'tests', name);
      const contract = JSON.parse(readFileSync(file, 'utf8'));
      contract.fakes = { ...contract.fakes, 'mods:context-editor-profile/fixture': { ping: 'ok' } };
      writeFileSync(file, JSON.stringify(contract));
    }
  }
  writeFileSync(join(mod, '.watane-dev.json'), JSON.stringify({ local_providers: REAL_KERNEL ? { agent, 'context-editor-profile': profile } : { agent } }));
  const serveArgs = ['serve', '--json', '--dir', mod];
  if (REAL_KERNEL) serveArgs.push('--profile-manager-answer', 'allow', '--profile-change-answer', 'allow', '--profile-access-answer', 'allow');
  const sv = json(run('watane-dev', serveArgs, { timeout: 600000 }));
  if (!sv.ok) throw new Error('serve: ' + JSON.stringify(sv.errors));
  served = true;
  const page = sv.result.pages.find((p) => p.slug === 'context-editor');
  const port = new URL(page.url).port;

  say(REAL_KERNEL ? 'collect and adopt the companion offer, then script Claude' : 'script the mock: one answer per exact input');
  const fake = REAL_KERNEL ? join(dirname(sv.result.home), 'claude', 'fake-claude.json') : null;
  // A `late` turn gets its script only after its first try failed, to show retry (F-TRN-6).
  const install = async (t, failed = false, holdMs = 0) => {
    if (REAL_KERNEL) {
      writeFileSync(fake, JSON.stringify({ steps: [
        { do: 'expect-user', contains: t.input },
        ...(holdMs ? [{ do: 'sleep', ms: holdMs }] : []),
        ...(failed ? [{ do: 'result', subtype: 'error_max_turns' }] : [{ do: 'message', text: JSON.stringify(t.answer) }, { do: 'result' }]),
        { do: 'idle' },
      ] }));
      return;
    }
    const answer = JSON.stringify([{ type: 'text', text: JSON.stringify(t.answer) }]);
    const r = await call(port, 'agent', 'script.install', { profile: fx.profile, subject: t.input, answer, failed: false });
    if (!r || r.ok === undefined) throw new Error('script.install: ' + JSON.stringify(r));
  };
  if (!REAL_KERNEL) {
    for (const t of fx.turns) if (!t.late) await install(t);
    const allowed = await call(port, 'agent', 'script.allow', { client: 'local/context-editor', profile: fx.profile });
    if (!allowed || allowed.ok === undefined) throw new Error('script.allow: ' + JSON.stringify(allowed));
  }

  say('open the page in Chromium');
  browser = await playwright.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const tab = await browser.newPage();
  lastTab = tab;
  tab.setDefaultTimeout(STEP_MS);
  await tab.goto(page.url, { waitUntil: 'domcontentloaded' });
  await tab.waitForSelector('#say');
  say('W-copy: write and read exact text from a served-page click');
  // W-copy: a trusted click in the served page can write to the system clipboard.
  await tab.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await tab.evaluate(() => {
    const button = document.createElement('button');
    button.id = 'copy-probe'; button.textContent = 'Copy probe';
    button.onclick = async () => {
      try { await navigator.clipboard.writeText('S410 exact clipboard probe'); window.copyProbe = 'ok'; }
      catch (e) { window.copyProbe = String(e); }
    };
    document.body.append(button);
  });
  await tab.click('#copy-probe');
  await tab.waitForFunction(() => window.copyProbe);
  if (await tab.evaluate(() => window.copyProbe) !== 'ok') throw new Error('W-copy: ' + await tab.evaluate(() => window.copyProbe));
  if (await tab.evaluate(() => navigator.clipboard.readText()) !== 'S410 exact clipboard probe') throw new Error('W-copy: text differed');
  await tab.locator('#copy-probe').evaluate((node) => node.remove());

  let manager;
  const manage = (fn, args) => manager.evaluate(([name, value]) => window.watane.call(name, value), [fn, args]);
  async function adoptAndAllowProfile() {
    const agentPage = sv.result.pages.find((p) => p.slug === 'agent');
    if (!agentPage) throw new Error('the real kernel has no console page');
    manager = await browser.newPage();
    await manager.goto(new URL('manager/index.html', agentPage.url).href);
    await manager.getByRole('button', { name: 'Open' }).click();
    await manager.locator('.wm-code').waitFor({ timeout: 15000 });
    const offer = await until('companion offer collected', async () =>
      ok(await manage('manage.offers', { after: 0, max: 64 }), 'offers list').find((o) => o.name === fx.profile));
    expectOffer(offer);
    const offeredText = ok(await manage('manage.offer-text', { offer: offer.name, digest: offer.digest }), 'offered profile text');
    if (offeredText !== '{"backend":"claude","max-turns":1}') throw new Error('companion profile content changed: ' + offeredText);
    // F-TRN-1: the kernel collects this profile, and adoption keeps consent separate from access.
    ok(await manage('manage.adopt', { offer: offer.name, digest: offer.digest, as: fx.profile }), 'adopt context-editor offer');
    await until('profile adopted', async () => ok(await manage('manage.profiles', { after: null, max: 64 }), 'profile list')
      .some((p) => p.name === fx.profile && p.offer === offer.name));
    const client = ok(await manage('manage.clients', { after: null, max: 16 }), 'client list')
      .find((c) => c.identity === 'local/context-editor');
    if (!client || client.allowed.length) throw new Error('adoption granted profile access: ' + JSON.stringify(client));
    ok(await manage('manage.allow', { client: 'local/context-editor', profile: fx.profile }), 'allow context-editor profile');
    await until('profile pinned', async () => ok(await manage('manage.clients', { after: null, max: 16 }), 'client list')
      .some((c) => c.identity === 'local/context-editor' && c.allowed.some((a) => a.profile === fx.profile)));
    await manager.close();
    manager = null;
  }
  function expectOffer(offer) {
    if (offer.description !== 'Claude for the context editor: one turn, no tools') throw new Error('unexpected companion offer: ' + JSON.stringify(offer));
  }

  const speak = async (n, line, state = 'translated', held = false) => {
    say(`type line ${n}: "${line}"`);
    await tab.fill('#say', line);
    const pressed = tab.press('#say', 'Enter');
    if (held) {
      await tab.waitForSelector(`.utt[data-seq="${n}"][data-state="pending"]`);
      expect(`line ${n} says translating while its turn is held`,
        (await tab.locator(`.utt[data-seq="${n}"] .state`).textContent()).includes('translating'));
    }
    await pressed;
    await tab.waitForSelector(`.utt[data-seq="${n}"]`);
    await tab.waitForSelector(`.utt[data-seq="${n}"][data-state="${state}"]`);
  };
  const count = (sel) => tab.locator(sel).count();
  const expect = (what, ok) => { if (!ok) throw new Error(what); };

  if (REAL_KERNEL) {
    await speak(1, fx.turns[0].line, 'untranslated');
    await adoptAndAllowProfile();
    await install(fx.turns[0]);
    await tab.click('.utt[data-seq="1"] .retry');
    await tab.waitForSelector('.utt[data-seq="1"][data-state="translated"]');
  } else await speak(1, fx.turns[0].line);
  say('a project, a vision document, a section and a statement land; focus on the statement');
  // F-TRN-1, F-TRN-2: the awaited role answer lands checked changes that cite this line.
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 4);
  expect('first turn changes cite line 1', await tab.locator('.utt[data-seq="1"] .chip').count() === 9);
  expect('J1 chose the software engineering preset', (await tab.locator('#preset').textContent()).includes('software engineering'));
  expect('focus on f4', await count('.card.focus[data-id="f4"]') === 1);
  expect('"Vision" outline', (await tab.locator('.doc h3').allTextContents()).includes('Vision'));
  expect('the statement in the outline', (await tab.locator('#docs').textContent()).includes('Anyone unlocks a bike in ten seconds.'));

  if (REAL_KERNEL) await install(fx.turns[1], false, 5000);
  await speak(2, fx.turns[1].line, 'translated', REAL_KERNEL);
  say('a functional statement lands, related to the vision statement by realises; focus moves');
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 7);
  expect('new cards marked', await count('.card.new') > 0);
  expect('one realises arrow', await count('.edge[data-label="realises"]') === 1);
  expect('focus on f7 only', await count('.card.focus') === 1 && await count('.card.focus[data-id="f7"]') === 1);
  const docs = await tab.locator('.doc h3').allTextContents();
  expect('outlines Vision and Functional, got ' + docs, docs.includes('Vision') && docs.includes('Functional'));

  say('opening the statement shows the utterance behind it');
  await tab.click('.card[data-id="f7"]');
  await tab.waitForSelector('#panel:not([hidden])');
  expect('the line in the panel', (await tab.locator('#panel').textContent()).includes(fx.turns[1].line));

  say('the log shows each line with its changes');
  expect('chips for line 2', await tab.locator('.utt[data-seq="2"] .chip').count() === 8);
  if (REAL_KERNEL) await install(fx.turns[2]);
  await speak(3, fx.turns[2].line);
  say('the vision statement gets version two and history cites both lines');
  expect('seven cards after revision', await count('.card') === 7);
  expect('latest vision body', (await tab.locator('#docs').textContent()).includes('Anyone unlocks a bike in thirty seconds.'));
  await tab.click('.card[data-id="f4"]');
  expect('both versions', await count('#panel .version') === 2);
  const history = await tab.locator('#panel').textContent();
  expect('version one cause', history.includes(fx.turns[0].line));
  expect('version two cause', history.includes(fx.turns[2].line));
  expect('visible difference', await count('#panel .vdiff .removed') > 0 && await count('#panel .vdiff .added') > 0);
  say('replay after the first utterance keeps the log and shows the old context');
  await tab.locator('#replay').fill('1');
  expect('all utterances stay in log', await count('.utt') === 3);
  expect('four cards at first line', await count('.card') === 4);
  expect('old vision statement', (await tab.locator('#docs').textContent()).includes('Anyone unlocks a bike in ten seconds.'));
  expect('functional document not yet present', !(await tab.locator('#docs').textContent()).includes('Functional'));
  await tab.locator('#replay').fill('3');
  expect('latest vision restored', (await tab.locator('#docs').textContent()).includes('Anyone unlocks a bike in thirty seconds.'));

  // J3: switch to another project and back (F-FOC-2, F-FOC-3, F-FOC-4).
  if (REAL_KERNEL) await install(fx.turns[3]);
  await speak(4, fx.turns[3].line);
  say('a garden project appears and the focus moves to it');
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 9);
  expect('focus on the garden statement only', await count('.card.focus') === 1 && await count('.card.focus[data-id="f9"]') === 1);
  if (REAL_KERNEL) await install(fx.turns[4]);
  await speak(5, fx.turns[4].line);
  say('the focus returns to the bike project, shown next to the line');
  await tab.waitForFunction(() => document.querySelectorAll('.card.focus[data-id="f1"]').length === 1);
  expect('focus on f1 only', await count('.card.focus') === 1);
  expect('the line shows what it is about', (await tab.locator('.utt[data-seq="5"] .about').textContent()).includes('bike sharing'));

  // J4: an ambiguous line asks one question; the answer settles it (F-TRN-4, F-TRN-5, F-FRG-5).
  if (REAL_KERNEL) await install(fx.turns[5]);
  await speak(6, fx.turns[5].line);
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 10);
  if (REAL_KERNEL) await install(fx.turns[6]);
  await speak(7, fx.turns[6].line, 'asked');
  say('"drop the map thing" shows two proposals and one question, and applies nothing');
  await tab.waitForSelector('.utt.open[data-seq="7"]');
  expect('the question', (await tab.locator('.utt[data-seq="7"] .question').textContent()).includes('Which map statement goes'));
  expect('two proposals', await count('.utt[data-seq="7"] .proposal') === 2);
  expect('two proposed cards', await count('.card.proposed') === 2 && await count('.card.proposed[data-id="f7"]') === 1 && await count('.card.proposed[data-id="f10"]') === 1);
  expect('nothing retracted yet', await count('.card') === 10);
  if (REAL_KERNEL) await install(fx.turns[7]);
  await speak(8, fx.turns[7].line);
  say('the answer retracts the parking statement only and settles the question');
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 9);
  expect('the parking card is gone', await count('.card[data-id="f10"]') === 0 && await count('.card[data-id="f7"]') === 1);
  expect('nothing proposed', await count('.card.proposed') === 0 && await count('.utt.open') === 0);
  expect('settled by line 8', (await tab.locator('.utt[data-seq="7"]').textContent()).includes('settled by line 8'));
  say('the retracted statement keeps its history, reached from the line that retracted it');
  await tab.click('.utt[data-seq="8"] .chip[data-id="f10"]');
  await tab.waitForSelector('#panel:not([hidden]) .retracted');
  const gone = await tab.locator('#panel').textContent();
  expect('retracted by line 8', gone.includes('Retracted by line 8') && gone.includes('The map shows where bikes can be parked.'));

  // J7: a taught label is used by a later line, also after a reload (F-REL-1, F-REL-2, F-REL-3).
  if (REAL_KERNEL) await install(fx.turns[8]);
  await speak(9, fx.turns[8].line);
  say('the taught label is kept as a fragment');
  await tab.waitForSelector('.card[data-id="f11"]');
  expect('a label card', (await tab.locator('.card[data-id="f11"]').textContent()).includes('blocks'));
  if (REAL_KERNEL) await install(fx.turns[9]);
  await speak(10, fx.turns[9].line);
  say('a later line draws blocks between two requirements');
  await tab.waitForSelector('.edge[data-label="blocks"]');
  expect('one blocks arrow', await count('.edge[data-label="blocks"]') === 1);
  say('after a reload the label and the relation are still there');
  await tab.reload({ waitUntil: 'domcontentloaded' });
  await tab.waitForSelector('.edge[data-label="blocks"]');
  expect('label card after reload', await count('.card[data-id="f11"]') === 1);

  // F-TRN-6, F-TRN-7: a line that fails is marked with its cause and can be retried.
  if (REAL_KERNEL) await install(fx.turns[10], true);
  await speak(11, fx.turns[10].line, 'untranslated');
  say('the failed line names its cause; Retry translates it once the agent can answer');
  const failed = await tab.locator('.utt[data-seq="11"] .state').textContent();
  expect('a cause, got ' + failed, failed.startsWith('untranslated: ') && failed.length > 'untranslated: '.length);
  await install(fx.turns[10], false, REAL_KERNEL ? 5000 : 0);
  const clickedRetry = tab.click('.utt[data-seq="11"] .retry');
  if (REAL_KERNEL) {
    await tab.waitForSelector('.utt[data-seq="11"][data-state="pending"]');
    expect('retry says translating while its turn is held',
      (await tab.locator('.utt[data-seq="11"] .state').textContent()).includes('translating'));
    expect('held retry has no active Retry button', await count('.utt[data-seq="11"] .retry') === 0);
  }
  await clickedRetry;
  await tab.waitForSelector('.utt[data-seq="11"][data-state="translated"]');
  expect('the retried line landed', (await tab.locator('#graph').textContent()).includes('Payments come later.'));

  // J6: the saved lens marks the graph and its cut is the exact copied text.
  if (REAL_KERNEL) await install(fx.turns[11]);
  await speak(12, fx.turns[11].line);
  say('the lens marks stuffed, reachable, blocked and outside fragments');
  await tab.waitForFunction(() => document.querySelector('#lens option[value="l1"]'));
  await tab.waitForSelector('.card.stuffed[data-id="f5"]');
  expect('reachable vision statement', await count('.card.reachable[data-id="f4"]') === 1);
  expect('blocked garden', await count('.card.blocked[data-id="f8"]') === 1);
  expect('outside label', await count('.card.outside[data-id="f11"]') === 1);
  await tab.click('#compile');
  await tab.waitForSelector('#cut:not([hidden])');
  const firstCut = await tab.locator('#cut-text').textContent();
  expect('functional path: ' + firstCut, firstCut.includes('bike sharing > Functional > Map'));
  expect('latest vision body', firstCut.includes('thirty seconds') && !firstCut.includes('ten seconds'));
  expect('garden excluded', !firstCut.includes('garden'));
  await tab.click('#copy');
  await tab.waitForFunction(async (expected) => await navigator.clipboard.readText() === expected, firstCut);
  if (REAL_KERNEL) await install(fx.turns[12]);
  await speak(13, fx.turns[12].line);
  say('constraints first changes this cut only');
  await tab.waitForFunction(() => document.querySelector('#cut-text')?.textContent?.startsWith('## bike sharing > requirement\n\nUnlocking works offline.'));
  const movedCut = await tab.locator('#cut-text').textContent();
  expect('cut reordered', movedCut !== firstCut);
  await tab.click('#copy');
  await tab.waitForFunction(async (expected) => await navigator.clipboard.readText() === expected, movedCut);
  await tab.reload({ waitUntil: 'domcontentloaded' });
  await tab.waitForFunction(() => document.querySelector('#lens option[value="l1"]'));
  await tab.click('#compile');
  await tab.waitForSelector('#cut:not([hidden])');
  expect('lens and ordering survived reload', await tab.locator('#cut-text').textContent() === movedCut);

  if (REAL_KERNEL) {
    say('a dropped real-kernel turn recovers as untranslated and can be retried');
    const dropped = { input: 'Keep one more note.', answer: { ops: [], confidence: 0.9, touched: [] } };
    await install(dropped, false, 10000);
    await tab.fill('#say', dropped.input);
    const pressed = tab.press('#say', 'Enter').catch(() => {});
    await tab.waitForSelector('.utt[data-seq="14"][data-state="pending"]');
    await tab.reload({ waitUntil: 'domcontentloaded' });
    await pressed;
    await tab.waitForSelector('.utt[data-seq="14"][data-state="untranslated"]');
    const cause = await tab.locator('.utt[data-seq="14"] .state').textContent();
    expect('dropped turn cause speaks to the person', cause.includes('stopped') && cause.includes('Try again'));
    await install(dropped);
    await tab.click('.utt[data-seq="14"] .retry');
    await tab.waitForSelector('.utt[data-seq="14"][data-state="translated"]');
  }

  if (process.env.J1_SCREENSHOT) await tab.screenshot({ path: process.env.J1_SCREENSHOT, fullPage: true });
  console.log(REAL_KERNEL ? 'J1 REAL KERNEL PASS' : 'J1 PASS');
} catch (e) {
  console.error(`J1 FAIL at "${step}": ${e.message}`);
  if (lastTab) { try { console.error('alert: ' + await lastTab.locator('#alert').textContent()); console.error('lens options: ' + await lastTab.locator('#lens').innerHTML()); console.error('cards: ' + await lastTab.locator('.card').evaluateAll((xs) => xs.map((x) => [x.dataset.id,x.getAttribute('class')]))); console.error('resolve: ' + JSON.stringify(await lastTab.evaluate(() => watane.call('api.resolve', {lens:'l1'})))); } catch {} }
  if (lastTab) { try { console.error('log: ' + (await lastTab.locator('#log').innerText({ timeout: 2000 }))); } catch { /* the page is gone */ } }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (served) { try { run('watane-dev', ['serve', '--stop', '--json', '--dir', mod]); } catch { /* best effort */ } }
  if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
}
