// scripts/capture-demo.mjs
//
// Local purpose: drive the running Auto Picbreeder dev server in a headless,
// CPU-only Chrome and record N generations of evolution, either with the LLM
// selecting (mode "llm") or with a seeded uniform-random selector (mode "random",
// a control). It writes:
//   results/demo-<mode>-<timestamp>.jsonl  one raw record per generation
//   logs/demo-<mode>-<timestamp>.log       full timestamped log (prompts, responses)
//   docs/images/demo-<mode>.gif            the 5x5 grid, one frame per generation
//   docs/images/demo-<mode>-lineage.png    the image chosen in each generation
//   docs/images/evolve-page-<mode>.png     screenshot of the Evolve page at the end
//   docs/demo-<mode>-run.md                table generated from the JSONL
//
// Global context: README.md quotes its demo media and the example prompt/response
// from these files, so `npm run demo:capture -- --mode llm` regenerates all of them.
//
// Usage (dev server and save server must already be running):
//   npm run demo:capture -- --mode llm --generations 10 --url http://localhost:8080
//   npm run demo:capture -- --mode random --generations 10 --seed 42
//
// Requires Node >= 22.12 (puppeteer-core 26 engines field), an installed Chrome
// (CHROME_PATH in .env or a default install path) and ffmpeg on PATH (or FFMPEG_PATH).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import dotenv from 'dotenv';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); // repo root

// ---- CLI arguments (https://nodejs.org/api/util.html#utilparseargsconfig) ----
const { values: args } = parseArgs({
  options: {
    mode: { type: 'string', default: 'llm' },           // 'llm' or 'random'
    generations: { type: 'string', default: '10' },     // frames to capture
    url: { type: 'string', default: 'http://localhost:8080' },
    seed: { type: 'string', default: '42' },            // seeds Math.random in the page
    model: { type: 'string', default: 'gpt-5-nano' },   // app default (openaiService.js DEFAULT_MODEL)
    effort: { type: 'string', default: 'medium' },      // app default (DEFAULT_REASONING_EFFORT)
    'sheets-only': { type: 'boolean', default: false }, // rebuild the contact sheet from an existing GIF, no browser
  },
});
const MODE = args.mode;
const N = parseInt(args.generations, 10);
const SEED = parseInt(args.seed, 10);
if (!['llm', 'random'].includes(MODE)) throw new Error(`--mode must be llm or random, got ${MODE}`);

// ---- Config from .env: read only the keys this script needs, never log values ----
// dotenv.parse returns an object and does not touch process.env; for a key that
// appears twice the last line wins (same as dotenv.config).
const env = fs.existsSync(path.join(ROOT, '.env'))
  ? dotenv.parse(fs.readFileSync(path.join(ROOT, '.env')))
  : {};
const API_KEY = env.VUE_APP_OPENAI_API_KEY || env.OPENAI_API_KEY || process.env.OPENAI_API_KEY || '';
if (MODE === 'llm' && !args['sheets-only'] && !API_KEY) throw new Error('No VUE_APP_OPENAI_API_KEY or OPENAI_API_KEY in .env');
const CHROME = env.CHROME_PATH || process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => fs.existsSync(p));
const FFMPEG = env.FFMPEG_PATH || process.env.FFMPEG_PATH || 'ffmpeg';

// ---- Output paths ----
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const out = {
  jsonl: path.join(ROOT, 'results', `demo-${MODE}-${STAMP}.jsonl`),
  log: path.join(ROOT, 'logs', `demo-${MODE}-${STAMP}.log`),
  gif: path.join(ROOT, 'docs', 'images', `demo-${MODE}.gif`),
  lineage: path.join(ROOT, 'docs', 'images', `demo-${MODE}-lineage.png`),
  sheet: path.join(ROOT, 'docs', 'images', `demo-${MODE}-frames.png`),
  page: path.join(ROOT, 'docs', 'images', `evolve-page-${MODE}.png`),
  md: path.join(ROOT, 'docs', `demo-${MODE}-run.md`),
};
for (const p of Object.values(out)) fs.mkdirSync(path.dirname(p), { recursive: true });
const FRAMES = fs.mkdtempSync(path.join(os.tmpdir(), `picbreeder-${MODE}-`)); // temp, not committed

// Timestamped log line to terminal and log file, never truncated.
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  fs.appendFileSync(out.log, line + '\n');
}

// Grid geometry from EvolveGrid.vue: 5x5 cells of 90 px with a 2 px border (92 px pitch).
const N_COL = 5, THUMB = 90, PITCH = 92;

// Seeded PRNG (mulberry32, public domain: https://gist.github.com/tommyettinger/46a874533244883189143505d203312c)
// used for the random selector; the same function is injected into the page.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickRandom = mulberry32(SEED + 1000); // selector stream, separate from the page's stream

// Contact sheet of every generation's grid, 5 frames per row, read back from the GIF
// so it can be rebuilt without re-running the LLM (`--sheets-only`).
function contactSheet(frames) {
  const rows = Math.ceil(frames / 5);
  ffmpeg(['-y', '-i', out.gif, '-vf', `tile=5x${rows}:padding=10:margin=10:color=white`, '-frames:v', '1', out.sheet]);
}

function ffmpeg(argv) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', ...argv], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr || r.error}`);
}

async function main() {
  log(`mode=${MODE} generations=${N} seed=${SEED} url=${args.url} model=${args.model} effort=${args.effort}`);
  log(`chrome=${CHROME} frames=${FRAMES}`);

  // CPU-only Chrome: GPU process, GPU compositing and GPU rasterization are disabled
  // (switch names from https://peter.sh/experiments/chromium-command-line-switches/).
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--disable-gpu', '--disable-gpu-compositing', '--disable-gpu-rasterization'],
    defaultViewport: { width: 1000, height: 1500, deviceScaleFactor: 1 },
  });

  // Record Chrome's GPU feature status as evidence that rendering ran on the CPU
  // (CDP SystemInfo.getInfo: https://chromedevtools.github.io/devtools-protocol/tot/SystemInfo/#method-getInfo).
  try {
    const cdp = await browser.target().createCDPSession();
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    const fs_ = gpu.featureStatus || {};
    log(`GPU feature status: ${['2d_canvas', 'gpu_compositing', 'rasterization'].map((k) => `${k}=${fs_[k]}`).join(', ')}`);
  } catch (e) {
    log(`GPU feature status unavailable: ${e.message}`);
  }

  const page = await browser.newPage();

  // Before any app script runs: seed Math.random (so the initial population is the
  // same in both modes for a given seed) and write the app's settings to localStorage
  // (keys from src/services/openaiService.js). The temp Chrome profile is deleted on close.
  await page.evaluateOnNewDocument((seed, settings) => {
    let a = seed;
    Math.random = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (const [k, v] of Object.entries(settings)) localStorage.setItem(k, v);
  }, SEED, MODE === 'llm' ? {
    picbreeder_ai_enabled: 'true',
    picbreeder_auto_continue: 'false', // this script presses "mutate" itself, as Auto-Continue would
    picbreeder_openai_api_key: API_KEY,
    picbreeder_ai_model: args.model,
    picbreeder_reasoning_effort: args.effort,
  } : { picbreeder_ai_enabled: 'false' });

  // Collect the app's own console output (openaiService.js logs the prompt and response).
  let consoleBuf = [];
  page.on('console', (msg) => {
    const t = msg.text();
    consoleBuf.push(t);
    if (/LLM PROMPT|API RESPONSE|Model:|Finish reason:|Response content:|Usage:|error/i.test(t)) log(`[page] ${t}`);
  });

  // 'load', not 'networkidle0': the dev server keeps a hot-reload socket open.
  await page.goto(`${args.url}/#/evolve`, { waitUntil: 'load' });
  await page.waitForSelector('#imagePlane', { visible: true }); // main() shows #mainScreen after the first render
  const grid = await page.$('#imagePlane');

  const records = [];
  for (let gen = 1; gen <= N; gen++) {
    consoleBuf = [];
    const t0 = Date.now();
    // Clear the status line so a stale "AI selected" from the previous generation cannot
    // satisfy the wait below; the app overwrites it as soon as the click handler runs.
    await page.$eval('#aiStatus', (el) => { el.textContent = ''; });
    // Generation 1 starts from a fresh random population ("restart"); later ones from "mutate".
    await page.click(gen === 1 ? '#startover_button' : '#evolve_button');

    let chosen; // 0-based index into the 25 cells
    if (MODE === 'llm') {
      // performAiSelection() sets #aiStatus to "AI selected image #k" or "AI error: ...".
      await page.waitForFunction(
        () => /^AI (selected|error)/.test(document.getElementById('aiStatus').textContent),
        { timeout: 300000, polling: 250 },
      );
      const status = await page.$eval('#aiStatus', (el) => el.textContent);
      if (status.startsWith('AI error')) throw new Error(status);
      chosen = parseInt(status.match(/#(\d+)/)[1], 10) - 1;
    } else {
      chosen = Math.floor(pickRandom() * 25);
      const box = await grid.boundingBox();
      const cx = box.x + 1 + (chosen % N_COL) * PITCH + PITCH / 2;
      const cy = box.y + 1 + Math.floor(chosen / N_COL) * PITCH + PITCH / 2;
      await page.mouse.move(cx, cy); // mousemove sets currSelected in EvolveGrid.vue
      await page.mouse.click(cx, cy); // click adds it to selectionList
      await page.mouse.move(0, 0);    // mouseout clears the hover box, leaving the red "selected" box
    }

    // Frame of the whole grid, and the chosen cell alone for the lineage strip.
    const id = String(gen).padStart(2, '0');
    await grid.screenshot({ path: path.join(FRAMES, `frame-${id}.png`) });
    const box = await grid.boundingBox();
    await page.screenshot({
      path: path.join(FRAMES, `chosen-${id}.png`),
      clip: { x: box.x + 2 + (chosen % N_COL) * PITCH, y: box.y + 2 + Math.floor(chosen / N_COL) * PITCH, width: THUMB, height: THUMB },
    });

    // Raw record, parsed from the app's console lines (empty fields in random mode).
    const find = (prefix) => (consoleBuf.find((t) => t.startsWith(prefix)) || '').slice(prefix.length).trim();
    const prompt = (consoleBuf.find((t) => t.startsWith('=== LLM PROMPT ===')) || '')
      .replace(/^=== LLM PROMPT ===\n/, '').replace(/\n=+$/, '');
    const usageText = find('Usage:');
    const rec = {
      generation: gen,
      mode: MODE,
      seed: SEED,
      timestamp: new Date().toISOString(),
      seconds: (Date.now() - t0) / 1000,
      chosen_image: chosen + 1,
      model_requested: MODE === 'llm' ? args.model : null,
      reasoning_effort: MODE === 'llm' ? args.effort : null,
      model_returned: find('Model:') || null,
      finish_reason: find('Finish reason:') || null,
      prompt: prompt || null,
      raw_response: find('Response content:') || null,
      reasoning: MODE === 'llm' ? await page.$eval('#aiReasoning', (el) => el.textContent) : null,
      usage: usageText ? JSON.parse(usageText) : null,
    };
    records.push(rec);
    fs.appendFileSync(out.jsonl, JSON.stringify(rec) + '\n');
    log(`generation ${gen}: chose image #${chosen + 1} in ${rec.seconds.toFixed(1)} s`);
  }

  // Page screenshot cropped from the top of the page to the lowest visible part of the
  // Evolve UI (the AI panel, or the 320 px preview that appears after an AI pick).
  const bottom = await page.evaluate(() => Math.max(...['#mainScreen', '#secondScreen']
    .map((s) => document.querySelector(s))
    .filter((el) => el && el.offsetParent !== null)
    .map((el) => el.getBoundingClientRect().bottom + window.scrollY)));
  await page.screenshot({ path: out.page, clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 16 } });
  await browser.close();

  // Assemble media on the CPU: 1 frame per second, palette-based GIF
  // (palettegen/paletteuse: https://ffmpeg.org/ffmpeg-filters.html#palettegen-1),
  // and the chosen thumbnails tiled in a row (tile: https://ffmpeg.org/ffmpeg-filters.html#tile-1).
  ffmpeg(['-y', '-framerate', '1', '-i', path.join(FRAMES, 'frame-%02d.png'),
    '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0', out.gif]);
  ffmpeg(['-y', '-i', path.join(FRAMES, 'chosen-%02d.png'),
    '-vf', `scale=135:135:flags=neighbor,tile=${N}x1:padding=6:margin=6:color=white`, '-frames:v', '1', out.lineage]);

  contactSheet(N);
  writeMarkdown(records);
  fs.rmSync(FRAMES, { recursive: true, force: true });
  log(`wrote ${Object.values(out).map((p) => path.relative(ROOT, p)).join(', ')}`);
}

// "min–max" of a numeric list, ignoring missing values.
function range(xs, digits = 0) {
  const v = xs.filter((x) => typeof x === 'number');
  return v.length ? `${Math.min(...v).toFixed(digits)}–${Math.max(...v).toFixed(digits)}` : 'n/a';
}

// docs/demo-<mode>-run.md: a table generated from the JSONL records (no hand-typed numbers).
function writeMarkdown(records) {
  const rel = (p) => path.relative(path.dirname(out.md), p).replace(/\\/g, '/');
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const lines = [
    `# Demo run: ${MODE === 'llm' ? 'LLM selection' : 'uniform-random selection (control)'}`,
    '',
    `Generated by \`scripts/capture-demo.mjs\` from [\`${path.basename(out.jsonl)}\`](${rel(out.jsonl)}). Do not edit by hand.`,
    '',
    `- Seed for the page's \`Math.random\`: ${records[0]?.seed}`,
    MODE === 'llm' ? `- Model requested: \`${records[0]?.model_requested}\`, reasoning effort \`${records[0]?.reasoning_effort}\`` : '- Selector: uniform over the 25 cells (mulberry32, seed + 1000)',
    `- Generations: ${records.length}`,
    `- Chosen cell per generation: ${records.map((r) => `#${r.chosen_image}`).join(', ')}`,
    // The selected parent is kept unchanged in its own cell (EvolveGrid.vue preserveList),
    // so choosing the same cell number again means re-choosing the identical parent.
    `- Same cell as the previous generation (identical preserved parent re-chosen): ${records.slice(1).filter((r, i) => r.chosen_image === records[i].chosen_image).length} of ${records.length - 1}`,
    `- Seconds per generation (click to selection): ${range(records.map((r) => r.seconds), 1)}`,
    ...(MODE === 'llm' ? [
      `- Model returned by the API: \`${[...new Set(records.map((r) => r.model_returned))].join(', ')}\`; finish reasons: ${[...new Set(records.map((r) => r.finish_reason))].join(', ')}`,
      `- Prompt tokens per call: ${range(records.map((r) => r.usage?.prompt_tokens))}; reasoning tokens per call: ${range(records.map((r) => r.usage?.completion_tokens_details?.reasoning_tokens))}`,
    ] : []),
    '',
    `![grid per generation](${rel(out.gif)})`,
    '',
    `All generations (left to right, top to bottom; cells are numbered 1-25 row by row from the top left; the ${MODE === 'llm' ? 'green' : 'red'} box is the chosen cell):`,
    '',
    `![all generations](${rel(out.sheet)})`,
    '',
    `![chosen image per generation](${rel(out.lineage)})`,
    '',
    MODE === 'llm'
      ? '| Gen | Chosen | Seconds | Completion tokens (reasoning) | Reasoning returned by the model |\n|---|---|---|---|---|'
      : '| Gen | Chosen | Seconds |\n|---|---|---|',
    ...records.map((r) => (MODE === 'llm'
      ? `| ${r.generation} | #${r.chosen_image} | ${r.seconds.toFixed(1)} | ${r.usage?.completion_tokens ?? ''} (${r.usage?.completion_tokens_details?.reasoning_tokens ?? ''}) | ${esc(r.reasoning)} |`
      : `| ${r.generation} | #${r.chosen_image} | ${r.seconds.toFixed(1)} |`)),
    '',
  ];
  fs.writeFileSync(out.md, lines.join('\n'));
}

// --sheets-only: rebuild the contact sheet and the markdown table from the newest
// results/demo-<mode>-*.jsonl and the existing GIF, without opening a browser.
async function rebuildFromResults() {
  const latest = fs.readdirSync(path.join(ROOT, 'results'))
    .filter((f) => f.startsWith(`demo-${MODE}-`) && f.endsWith('.jsonl')).sort().pop();
  if (!latest) throw new Error(`no results/demo-${MODE}-*.jsonl to rebuild from`);
  out.jsonl = path.join(ROOT, 'results', latest);
  const records = fs.readFileSync(out.jsonl, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  contactSheet(records.length);
  writeMarkdown(records);
  fs.rmSync(FRAMES, { recursive: true, force: true });
  log(`rebuilt ${path.relative(ROOT, out.sheet)} and ${path.relative(ROOT, out.md)} from ${latest}`);
}

(args['sheets-only'] ? rebuildFromResults() : main()).catch((e) => {
  log(`FAILED: ${e.stack || e.message}`);
  process.exit(1);
});
