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
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MOCK_REPO = 'https://github.com/civic-tech-pioneer/agentic-harness.git';
const MOCK_COMMIT = 'a114461d5ff806460a30b1d8a09458b0e5565488';
const STEP_MS = 20000;

let step = 'start';
const say = (s) => { step = s; console.log('- ' + s); };
const missing = (what) => { console.error('missing prerequisite: ' + what); process.exit(2); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
const json = (out) => JSON.parse(out.trim().split('\n').pop());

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

  say('the mock harness at ' + MOCK_COMMIT.slice(0, 8));
  let mockSrc = process.env.AGENT_MOCK_DIR;
  if (!mockSrc) {
    const checkout = join(tmp, 'agentic-harness');
    run('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', MOCK_REPO, checkout]);
    run('git', ['-C', checkout, 'checkout', '--quiet', MOCK_COMMIT, '--', 'mock']);
    mockSrc = join(checkout, 'mock');
  }
  const mock = join(tmp, 'mock');
  cpSync(mockSrc, mock, { recursive: true, filter: (p) => !/\/(target|\.git)(\/|$)|logic\.wasm$/.test(p) });
  // The mock imports only state, caller and streams, the same in every host.wit; watane-dev links
  // a provider only when its host.wit is byte for byte its own (spike 1 of S407).
  cpSync(join(ROOT, 'wit/deps/watane-host/host.wit'), join(mock, 'wit/deps/watane-host/host.wit'));

  say("the mock's own contract test (its part of C5 conformance)");
  const mt = json(run('watane-dev', ['test', '--json', '--dir', mock]));
  if (!mt.ok) throw new Error('mock contract test: ' + JSON.stringify(mt.errors));

  say('serve the context editor with mods:agent linked to the mock');
  cpSync(ROOT, mod, { recursive: true, filter: (p) => !/\/(target|\.git|node_modules|profile|factory|design|\.github|\.claude)(\/|$)|logic\.wasm$/.test(p.slice(ROOT.length)) });
  writeFileSync(join(mod, '.watane-dev.json'), JSON.stringify({ local_providers: { agent: mock } }));
  const sv = json(run('watane-dev', ['serve', '--json', '--dir', mod], { timeout: 600000 }));
  if (!sv.ok) throw new Error('serve: ' + JSON.stringify(sv.errors));
  served = true;
  const page = sv.result.pages.find((p) => p.slug === 'context-editor');
  const port = new URL(page.url).port;

  say('script the mock: one answer per exact input');
  // A `late` turn gets its script only after its first try failed, to show retry (F-TRN-6).
  const install = async (t) => {
    const answer = JSON.stringify([{ type: 'text', text: JSON.stringify(t.answer) }]);
    const r = await call(port, 'agent', 'script.install', { profile: fx.profile, subject: t.input, answer, failed: false });
    if (!r || r.ok === undefined) throw new Error('script.install: ' + JSON.stringify(r));
  };
  for (const t of fx.turns) if (!t.late) await install(t);
  const allowed = await call(port, 'agent', 'script.allow', { client: 'local/context-editor', profile: fx.profile });
  if (!allowed || allowed.ok === undefined) throw new Error('script.allow: ' + JSON.stringify(allowed));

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


  const speak = async (n, line, state = 'translated') => {
    say(`type line ${n}: "${line}"`);
    await tab.fill('#say', line);
    await tab.press('#say', 'Enter');
    await tab.waitForSelector(`.utt[data-seq="${n}"]`);
    await tab.waitForSelector(`.utt[data-seq="${n}"][data-state="${state}"]`);
  };
  const count = (sel) => tab.locator(sel).count();
  const expect = (what, ok) => { if (!ok) throw new Error(what); };

  await speak(1, fx.turns[0].line);
  say('a project, a vision document, a section and a statement land; focus on the statement');
  // F-TRN-1, F-TRN-2: the awaited role answer lands checked changes that cite this line.
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 4);
  expect('first turn changes cite line 1', await tab.locator('.utt[data-seq="1"] .chip').count() === 8);
  expect('focus on f4', await count('.card.focus[data-id="f4"]') === 1);
  expect('"Vision" outline', (await tab.locator('.doc h3').allTextContents()).includes('Vision'));
  expect('the statement in the outline', (await tab.locator('#docs').textContent()).includes('Anyone unlocks a bike in ten seconds.'));

  await speak(2, fx.turns[1].line);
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
  await speak(4, fx.turns[3].line);
  say('a garden project appears and the focus moves to it');
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 9);
  expect('focus on the garden statement only', await count('.card.focus') === 1 && await count('.card.focus[data-id="f9"]') === 1);
  await speak(5, fx.turns[4].line);
  say('the focus returns to the bike project, shown next to the line');
  await tab.waitForFunction(() => document.querySelectorAll('.card.focus[data-id="f1"]').length === 1);
  expect('focus on f1 only', await count('.card.focus') === 1);
  expect('the line shows what it is about', (await tab.locator('.utt[data-seq="5"] .about').textContent()).includes('bike sharing'));

  // J4: an ambiguous line asks one question; the answer settles it (F-TRN-4, F-TRN-5, F-FRG-5).
  await speak(6, fx.turns[5].line);
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 10);
  await speak(7, fx.turns[6].line, 'asked');
  say('"drop the map thing" shows two proposals and one question, and applies nothing');
  await tab.waitForSelector('.utt.open[data-seq="7"]');
  expect('the question', (await tab.locator('.utt[data-seq="7"] .question').textContent()).includes('Which map statement goes'));
  expect('two proposals', await count('.utt[data-seq="7"] .proposal') === 2);
  expect('two proposed cards', await count('.card.proposed') === 2 && await count('.card.proposed[data-id="f7"]') === 1 && await count('.card.proposed[data-id="f10"]') === 1);
  expect('nothing retracted yet', await count('.card') === 10);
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
  await speak(9, fx.turns[8].line);
  say('the taught label is kept as a fragment');
  await tab.waitForSelector('.card[data-id="f11"]');
  expect('a label card', (await tab.locator('.card[data-id="f11"]').textContent()).includes('blocks'));
  await speak(10, fx.turns[9].line);
  say('a later line draws blocks between two requirements');
  await tab.waitForSelector('.edge[data-label="blocks"]');
  expect('one blocks arrow', await count('.edge[data-label="blocks"]') === 1);
  say('after a reload the label and the relation are still there');
  await tab.reload({ waitUntil: 'domcontentloaded' });
  await tab.waitForSelector('.edge[data-label="blocks"]');
  expect('label card after reload', await count('.card[data-id="f11"]') === 1);

  // F-TRN-6, F-TRN-7: a line that fails is marked with its cause and can be retried.
  await speak(11, fx.turns[10].line, 'untranslated');
  say('the failed line names its cause; Retry translates it once the agent can answer');
  const failed = await tab.locator('.utt[data-seq="11"] .state').textContent();
  expect('a cause, got ' + failed, failed.startsWith('untranslated: ') && failed.length > 'untranslated: '.length);
  await install(fx.turns[10]);
  await tab.click('.utt[data-seq="11"] .retry');
  await tab.waitForSelector('.utt[data-seq="11"][data-state="translated"]');
  expect('the retried line landed', (await tab.locator('#graph').textContent()).includes('Payments come later.'));

  // J6: the saved lens marks the graph and its cut is the exact copied text.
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

  if (process.env.J1_SCREENSHOT) await tab.screenshot({ path: process.env.J1_SCREENSHOT, fullPage: true });
  console.log('J1 PASS');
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
