// J1 end to end on a served watane (design/FUNCTIONAL.md J1; TECHNICAL 4, 7). Slow: it builds two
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
const MOCK_COMMIT = 'd4308a4ac7d9f5e0bb572ec84565bd650349c271';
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
let served = false, browser = null;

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
  for (const t of fx.turns) {
    const answer = JSON.stringify([{ type: 'text', text: JSON.stringify(t.answer) }]);
    const r = await call(port, 'agent', 'script.install', { profile: fx.profile, subject: t.input, answer, failed: false });
    if (!r || r.ok === undefined) throw new Error('script.install: ' + JSON.stringify(r));
  }

  say('open the page in Chromium');
  browser = await playwright.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const tab = await browser.newPage();
  tab.setDefaultTimeout(STEP_MS);
  await tab.goto(page.url, { waitUntil: 'domcontentloaded' });
  await tab.waitForSelector('#say');

  const speak = async (n, line) => {
    say(`type line ${n}: "${line}"`);
    await tab.fill('#say', line);
    await tab.press('#say', 'Enter');
    await tab.waitForSelector(`.utt[data-seq="${n}"]`);
    await tab.waitForSelector(`.utt[data-seq="${n}"][data-state="translated"]`);
  };
  const count = (sel) => tab.locator(sel).count();
  const expect = (what, ok) => { if (!ok) throw new Error(what); };

  await speak(1, fx.turns[0].line);
  say('a project, a vision document, a section and a statement land; focus on the statement');
  await tab.waitForFunction(() => document.querySelectorAll('.card').length === 4);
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

  if (process.env.J1_SCREENSHOT) await tab.screenshot({ path: process.env.J1_SCREENSHOT, fullPage: true });
  console.log('J1 PASS');
} catch (e) {
  console.error(`J1 FAIL at "${step}": ${e.message}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (served) { try { run('watane-dev', ['serve', '--stop', '--json', '--dir', mod]); } catch { /* best effort */ } }
  if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
}
