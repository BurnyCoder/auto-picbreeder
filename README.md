# Auto Picbreeder

Auto Picbreeder is Picbreeder but LLMs can play the role of humans. In Picbreeder you "breed" pictures: every picture is drawn by a tiny neural network, you pick the ones you like, and the program makes the next generation by randomly changing the picked networks. Repeat this and the pictures drift toward whatever you kept choosing. Auto Picbreeder keeps that loop and adds one switch: an OpenAI vision model can look at the 25 pictures and do the picking instead of you, once per generation or in an automatic loop.

Picbreeder evolves images without any training data using [Compositional Pattern Producing Networks (CPPNs)](https://en.wikipedia.org/wiki/Compositional_pattern-producing_network) evolved by [NEAT (NeuroEvolution of Augmenting Topologies)](https://en.wikipedia.org/wiki/Neuroevolution_of_augmenting_topologies) [[1]](#references)[[3]](#references)[[4]](#references). **CPPNs** are neural networks that take pixel coordinates as input and output colors, using diverse activation functions (sin, cos, gaussian, etc.) to create complex patterns at any resolution. **NEAT** is a genetic algorithm that evolves both the topology and weights of these networks, starting simple and growing more complex over generations.

<img width="440" height="979" alt="image" src="https://github.com/user-attachments/assets/9f6d1a0b-69ee-4809-8d7a-d9d73f39665f" />

This project is a fork of [nbenko1.github.io](http://nbenko1.github.io/), a 2020 Southwestern University remake of Picbreeder [[7]](#references). Its evolution engine is David Ha's JavaScript Picbreeder clone [neurogram](https://blog.otoro.net/2015/07/31/neurogram/) (2015) [[6]](#references). This fork adds LLM-automated mutation selection, evolution history tracking, and automatic image/genome saving.

## At a glance

| | |
|---|---|
| **What** | A browser app for interactive evolution of CPPN images in which the human selector can be replaced by an OpenAI vision-language model. |
| **How** | A 5×5 grid of CPPN images. Each generation one parent (LLM) or 1–5 parents (human) is kept, and the remaining cells are refilled with mutated copies or crossovers of the parents. In LLM mode the 25 thumbnails and a curator prompt go to the OpenAI Chat Completions API, which returns `{"image": k, "reasoning": "..."}`. |
| **Why** | Picbreeder is *interactive evolutionary computation* (IEC): a human's taste replaces the fitness function [[5]](#references). Human fatigue limits how many generations a person will evaluate [[5]](#references). If a model can stand in for the human, the loop can run unattended and be compared against humans and random selection. |
| **What is new here** | An LLM selector added to the original Picbreeder-style UI, switchable per generation, with optional session memory and an auto-continue loop (added to this repo on 2025-12-27, per git history). The idea of replacing Picbreeder's human selectors with VLMs is **not** unique to this repo. Earle et al. [[8]](#references) study it at scale (GECCO '26, arXiv v1 2026-04-01), and AI Co-Artist [[9]](#references) uses GPT-4 for Picbreeder-style shader evolution. This repo is a small, single-user, browser-only implementation. |
| **Status** | Working app, plus one real LLM demo run and a random-selection control, each a single 10-generation run. **No quantitative evaluation yet**: no human comparison, no metric, no repeated seeds. |

## Results so far: what works and what doesn't

Each item says what kind of evidence backs it: **[code]** = read in the source, **[test]** = unit test, **[run]** = the demo runs in [`docs/demo-llm-run.md`](docs/demo-llm-run.md) and [`docs/demo-random-run.md`](docs/demo-random-run.md) (seed 42, 10 generations, one run each), **[manual]** = checked by hand on Windows 11 with Node 24.22.1, **[docs]** = vendor documentation.

**Works**
- Human interactive evolution in the browser: 5×5 grid, pick 1–5 parents, *mutate*, *restart*. [code, run]
- LLM auto-selection. 10 of 10 calls to `gpt-5-nano` returned parseable JSON with `finish_reason: stop`, and the app selected the returned cell and showed the model's reasoning. [run]
- The save server writes the selected parent of each generation as a 90×90 PNG plus genome JSON: 9 pairs per 10-generation run, one per *mutate* click. [run]
- The History page stores sessions in `localStorage` with export/import and can load any saved genome back into the Evolve page. [code]
- Reproducible capture harness: the seeded random-selection control produced the same 10 picks in 3 separate runs ([`results/`](results/)). [run]

**Doesn't work, or limits to know about**
- **The LLM lineage stalled.** In the `gpt-5-nano` run the model chose the same cell (#23) in generations 2–10. The selected parent is kept unchanged in its own cell, so generations 3–10 re-chose an *identical* image: 8 of 9 generation-to-generation transitions, against 2 of 9 for the random control. The lineage strip below shows the result. This is one run, so it shows that stalling *can* happen, not how often. *Hypothesis (untested):* the memory block, which tells the model to "maintain consistency" and quotes past reasoning such as "image 23 …", anchors it on the same cell number. [run]
- **The model's reasoning described a different image than the one it picked.** Generation 1 returned #16, a near-white tile with a small orange spot, but described "a vivid lime-yellow field with a radial ripple motif", which matches #17. Generation 2 returned #23 but described "a vivid, multi-hued burst with sharp color separation and dynamic geometry", which matches #22 (see the contact sheet below). The app sends the 25 images unlabeled in row-major order and maps the answer `k` to cell `k` (`openaiService.js:335-365`), so this looks like the model mis-counting unlabeled images. It happened in 2 of 2 generations where the description could be matched to a cell. [run, code]
- **AI mode is mutation-only.** The model picks exactly one parent (`EvolveGrid.vue:678`), so every child is a mutated copy of that parent and NEAT crossover never runs (`EvolveGrid.vue:446-450`). Humans can pick up to 5 (`EvolveGrid.vue:143`). [code]
- **Silent random fallback.** If the response has no valid image number, a uniformly random cell is selected, with reasoning text "Failed to parse AI response" (`openaiService.js:364`). This would contaminate any LLM-vs-random comparison unless counted separately. [code, test]
- **Explore, image detail, ratings and tags are placeholders** inherited from the 2020 frontend: 24 bundled PNGs, hard-coded "John Doe" and lorem-ipsum text (`EvolvedImage.vue`, `ExploreFilter.vue`). There is no backend and no multi-user collaboration. [code]
- **The *save* button downloads the 320 px preview**, which is only drawn after an AI pick (`EvolveGrid.vue:505-511, 684`). In human mode use the History page or the auto-saved PNGs instead. [code]
- **`npm run dev` does not start both servers on Windows.** npm runs scripts in `cmd.exe` on Windows [[12]](#references), where `&` runs commands one after another [[13]](#references). The save server starts and Vue never does. [manual]
- **The model menu has gone stale.** OpenAI's docs mark `gpt-5`, `gpt-5-mini`, `gpt-5-nano` and `gpt-5.1` as deprecated, and not every model accepts every reasoning effort. For example, the UI labels `xhigh` "GPT-5.1+", but OpenAI's `gpt-5.1` page does not list it [[11]](#references). [docs]
- **The unit tests test a copy.** `npm test` checks a copy of `parseSelectionResponse` and the memory helpers pasted into the test file, not the module itself, so the two can drift apart. [code]

## Demo: real runs

Both runs start from the **same** seeded population (`--seed 42` seeds the page's `Math.random`, so generation 1 is pixel-identical in both) and run 10 generations. They were captured with `npm run demo:capture` in headless Chrome with the GPU disabled. Chrome reported `2d_canvas=unavailable_software, gpu_compositing=disabled_software, rasterization=disabled_software`.

| LLM selection (`gpt-5-nano`, reasoning effort `medium`) | Control: uniform-random selection, 1 parent per generation |
|---|---|
| <img src="docs/images/demo-llm.gif" width="380" alt="5x5 grid over 10 generations with LLM selection; the chosen cell is boxed in green"> | <img src="docs/images/demo-random.gif" width="380" alt="5x5 grid over 10 generations with random selection; the chosen cell is boxed in red"> |
| Chosen cells: #16, then #23 nine times | Chosen cells: #8, #12, #14, #3, #23, #21, #21, #19, #24, #24 |

The image each selector chose, generation 1 → 10 (90 px thumbnails, upscaled with nearest-neighbor):

LLM: ![LLM lineage](docs/images/demo-llm-lineage.png)

Random: ![Random lineage](docs/images/demo-random-lineage.png)

In plain terms: the random selector kept moving to new children, while the LLM settled on one image after generation 2 and kept re-picking it. With one run each, this is an illustration, not a measured difference.

<details>
<summary>All 10 grids of each run (contact sheets) and the Evolve page after the LLM run</summary>

Cells are numbered 1–25 row by row from the top left. LLM run, green box = model's pick:

![LLM run, all generations](docs/images/demo-llm-frames.png)

Random run, red box = random pick:

![Random run, all generations](docs/images/demo-random-frames.png)

The Evolve page after LLM generation 10, with the model's reasoning and the 320 px preview of the chosen image:

<img src="docs/images/evolve-page-llm.png" width="600" alt="Evolve page with AI Auto-Select on, model GPT-5 Nano / Medium, status 'AI selected image #23', the reasoning text, and the enlarged chosen image">

</details>

## Concrete input → output

All text below is copied verbatim from [`results/demo-llm-2026-12-08T23-35-26-743Z.jsonl`](results/demo-llm-2026-12-08T23-35-26-743Z.jsonl). The prompt is built by `buildPrompt` in `src/services/openaiService.js:312-329`.

**Input (generation 2).** The text below plus the 25 grid thumbnails as PNG data URLs, in row-major order. From generation 2 on, the block "Your previous selections …" quotes up to the last 5 reasoning strings:

```text
You are an art curator helping select evolved digital art. You will see 25 abstract images numbered 1 to 25.

Select the ONE image that is the most visually interesting, aesthetically pleasing, and artistically compelling.

Consider:
- Visual complexity and interesting patterns
- Color harmony and contrast
- Unique or unusual features
- Overall aesthetic appeal

Your previous selections in this session (most recent last):
  1. "A vivid lime-yellow field with a radial ripple motif creates strong motion and depth. The bright contrast and subtle color shift toward purple/blue provide a captivating focal point, making the piece feel energetic and inventive."

Use this context to maintain consistency and build upon previous choices.

Respond with JSON only in this exact format:
{"image": <number 1-25>, "reasoning": "<brief explanation>"}
```

**Request shape** (`openaiService.js:194-228`):

```json
{
  "model": "gpt-5-nano",
  "messages": [{ "role": "user", "content": [
    { "type": "text", "text": "<prompt above>" },
    { "type": "image_url", "image_url": { "url": "data:image/png;base64,...", "detail": "low" } }
  ]}],
  "max_completion_tokens": 128000,
  "response_format": { "type": "json_object" },
  "reasoning_effort": "medium"
}
```

(The `image_url` part is repeated 25 times. `reasoning_effort` is omitted when the setting is `none`.)

**Output (generation 2)**, model `gpt-5-nano-2025-08-07`:

```json
{"image": 23, "reasoning": "Image 23 delivers a vivid, multi-hued burst with sharp color separation and dynamic geometry. Its layered hues and high-contrast edges evoke motion and depth, offering strong visual complexity that aligns with the prior preference for energetic, inventive abstract art."}
```

Usage for that call: 498 prompt tokens and 1,862 completion tokens, of which 1,792 were reasoning tokens. Across the run, calls took 5.3–12.1 s, prompts used 429–728 tokens and reasoning used 320–2,496 tokens per call ([`docs/demo-llm-run.md`](docs/demo-llm-run.md)).

**Parsing** (`openaiService.js:335-365`) tries three things in order:
1. Take the first `{…}` in the reply, parse it as JSON and accept `image` if it is between 1 and 25.
2. Otherwise accept the first integer in the text, if it is between 1 and 25.
3. Otherwise pick a uniformly random cell.

**Saved output**: the parent chosen in the last *mutate* of the LLM run, written by the save server:

<img src="docs/examples/llm-run-parent.png" width="90" alt="90x90 cyan tile with a small dark spot"> [`docs/examples/llm-run-parent-genome.json`](docs/examples/llm-run-parent-genome.json), excerpt:

```json
{
  "nodes": [0, 0, 0, 2, 1, 1, 1, 11, "... 287 entries: node types for the whole session"],
  "connections": [[0, 7], [1, 7], [2, 7], [3, 7], "... 660 [from, to] pairs, indexed by innovation number"],
  "nInput": 3, "nOutput": 3, "renderMode": 2, "outputIndex": 4,
  "genome": [{"0": 0, "1": -0.1424, "2": 1}, "... 21 genes: {0: innovation number, 1: weight, 2: enabled}"]
}
```

The genes are `Float32Array`s (`recurrent.js:47-57`), which `JSON.stringify` writes as objects with keys `"0"`, `"1"` and `"2"`. Weights are rounded to 4 decimals and then stored as 32-bit floats, so the file holds values such as `-0.14239999651908875`; they are shown rounded here.

## How it works

### Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser: Vue 2 app (vue-cli-service serve, port 8080 or next free)"]
    UI["Evolve page<br/>EvolveGrid.vue<br/>5x5 grid: restart / mutate / save"]
    NEAT["neat.js<br/>genomes: add node, add connection,<br/>weight mutation, crossover"]
    ART["netart.js + recurrent.js<br/>evaluate CPPN at (x, y, d) to RGB"]
    AI["openaiService.js<br/>prompt + 25 thumbnails,<br/>parse image + reasoning"]
    HIST["historyStorage.js<br/>save selected parents"]
    HP["History page<br/>History.vue: browse, export/import,<br/>load genome into Evolve"]
  end
  OAI[("OpenAI Chat Completions API")]
  LS[("localStorage<br/>history + AI settings")]
  FSA[("Folder chosen via File System<br/>Access API, Chromium only")]
  SRV["server.js<br/>Express on port 3001<br/>POST /api/save-image"]
  DISK[("images/SESSION/ID.png + ID.json")]
  UI --> NEAT --> ART --> UI
  UI -- "AI Auto-Select on" --> AI
  AI <--> OAI
  AI -- "chosen cell" --> UI
  UI -- "mutate click" --> HIST
  HIST --> LS
  HIST --> FSA
  HIST --> SRV --> DISK
  LS --> HP -- "load genome" --> UI
```

### One generation

```mermaid
sequenceDiagram
  autonumber
  participant U as Human or capture script
  participant G as EvolveGrid.vue
  participant N as neat.js + netart.js
  participant L as OpenAI model
  participant S as historyStorage + server.js
  U->>G: restart
  G->>N: 25 new genomes (8 rounds of p=0.5 add-node / add-connection)
  N-->>G: 25 thumbnails, 90 px
  alt AI Auto-Select on
    G->>L: prompt + 25 PNG thumbnails (detail "low")
    L-->>G: {"image": k, "reasoning": "..."}
    G->>G: select cell k (exactly one parent), show reasoning and 320 px preview
  else human
    U->>G: click 1 to 5 cells
  end
  U->>G: mutate (Auto-Continue clicks it after 1 s)
  G->>S: save each selected parent: PNG + genome JSON
  G->>N: keep parents in place, refill the other cells with copy or crossover of random parents, then mutate
  N-->>G: new thumbnails
  Note over G,L: repeat
```

### What happens when you run it

1. `npm run server` starts Express on port 3001 and creates `images/` (`server.js`). `npm run serve` starts the Vue dev server on port 8080; if 8080 is taken it picks the next free port, as 8081 was here.
2. Opening `/#/evolve` calls `N.init({nInput: 3, nOutput: 3})` and draws a random 5×5 population (`EvolveGrid.vue:190, 723-781`).
3. Every image comes from evaluating its CPPN once per pixel on the inputs (x, y, distance from center) plus a bias. The three outputs pass through the session's output function (sigmoid, gaussian or |tanh|) and become R, G, B (`netart.js:255-328`).
4. **Human mode:** hover and click up to 5 cells, which get red boxes, then press *mutate*. **AI mode:** after *restart* or *mutate*, `performAiSelection()` sends the 25 thumbnails to OpenAI, boxes the returned cell in green, shows the reasoning and the 320 px preview, and with Auto-Continue presses *mutate* 1 s later (`EvolveGrid.vue:654-718`).
5. On *mutate*, the selected parents are saved: to `localStorage` (history), to a folder you picked on the History page (Chromium only), and through `POST /api/save-image` to `images/<session-id>/<image-id>.png` + `.json` (`historyStorage.js:91-137, 356-376`).
6. The parents stay in their cells. Every other cell gets a child: a copy if both randomly drawn parents are the same, NEAT crossover otherwise. Then weight mutation, a new node (p = 0.5), a new connection (p = 0.5) and rounding of weights to 4 decimals (`EvolveGrid.vue:407-475`).
7. The browser console logs the full LLM prompt, the raw response and token usage for every call (`openaiService.js:192, 248-254`). `npm run demo:capture` writes the same records to `results/` and `logs/`.

<details>
<summary>Method details: every parameter, with its source line</summary>

| Parameter | Value | Source |
|---|---|---|
| Grid | 5 × 5 = 25 images | `EvolveGrid.vue:134-136` |
| Thumbnail / preview size | 90 px / 320 px (saved PNGs are 90 px) | `EvolveGrid.vue:137, 161` |
| Max parents a human can select | 5 (the code comment saying "4" is stale) | `EvolveGrid.vue:143` |
| Parents per generation in AI mode | 1 | `EvolveGrid.vue:678` |
| CPPN inputs | x, y, d = √(x² + y²), plus a bias node | `EvolveGrid.vue:190`, `netart.js:283-287` |
| Coordinate range | x, y ∈ [−12, 12) (`scale = 24`) | `netart.js:263-284` |
| Outputs | 3 (R, G, B) | `EvolveGrid.vue:190` |
| Output function ("render mode"), drawn once per restart for all 25 images | sigmoid (p = 1/2), gaussian (p = 1/3), tanh then abs (p = 1/6) | `neat.js:142-148`, `netart.js:296-306` |
| Hidden-node activations | sigmoid, tanh, relu, gaussian, sin, cos, add (uniform) | `neat.js:89-94` |
| Initial genome | one `add` node fed by the inputs and bias (weights ~ N(0, 1)), connected to the outputs (weight 1) | `neat.js:194-202, 243-251` |
| Initial complexification | 8 rounds; each round p = 0.5 add node, p = 0.5 add connection, per genome | `EvolveGrid.vue:227-235` |
| Weight mutation | each weight with p = 0.2 gets + N(0, 0.5) | `neat.js:139-140, 274-285` |
| Structural mutation per child | p = 0.5 add node (splits a connection), p = 0.5 add connection | `EvolveGrid.vue:452-456`, `neat.js:287-317` |
| Crossover | genes aligned by innovation number; a gene in both parents comes from either one (p = 0.5); a gene in only one parent is always inherited (standard NEAT takes these from the fitter parent [[4]](#references)); disabled only if disabled in both | `neat.js:429-470` |
| Elitism | selected parents are kept unchanged in their cells | `EvolveGrid.vue:429-437` |
| Weight rounding | to 1e-4 | `neat.js:529-534` |
| Speciation / fitness sharing | none. Standard NEAT uses speciation with explicit fitness sharing [[4]](#references); in interactive evolution the selector replaces fitness. | `neat.js` |
| Default model / reasoning effort | `gpt-5-nano` / `medium` | `openaiService.js:28-29` |
| Image detail sent | `low` (its effect depends on the model; for `gpt-5-nano` OpenAI does not document it [[11]](#references)) | `openaiService.js:207` |
| Memory | last 5 of up to 100 stored reasoning strings; text only, in memory, cleared on restart | `openaiService.js:33-34, 293-307` |
| Auto-Continue delay | 1 s | `EvolveGrid.vue:700-709` |
| History cap | 50 sessions in `localStorage` | `historyStorage.js:2` |
| Save server | port 3001, JSON body limit 50 MB | `server.js:7, 16` |

</details>

## How it compares

**Related systems.** Only facts stated in the cited sources or their published code are listed; `file:line` entries point to that code (neurogram: `src/neurogram.js` in [[6]](#references); Southwestern remake: the built `js/evolve.f8d8b2ad.js` in [[7]](#references)).

| | Picbreeder [[1]](#references)[[2]](#references) | neurogram [[6]](#references) | Southwestern remake [[7]](#references) | Earle et al. [[8]](#references) | **Auto Picbreeder (this repo)** |
|---|---|---|---|---|---|
| Year | 2008 (CHI), 2011 (journal) | 2015 | 2020 | 2026 (GECCO '26) | 2025– |
| Who selects | human users online | human | human | VLM agents (repo lists Gemini and Qwen3-VL models) | human, or an OpenAI model |
| Representation | CPPNs evolved by NEAT | CPPN-NEAT in JavaScript | neurogram code | CPPN + NEAT (Python reimplementation) | neurogram code |
| Runs in | browser (Java applet, per [[6]](#references)) | browser (JavaScript, HTML5 canvas) | browser (Vue) | Python | browser (Vue 2) + Node save server |
| Images per generation | 15 | 25 (5×5, `neurogram.js:39-41`) | 25 (5×5) | 15 | 25 (5×5, `EvolveGrid.vue:134-136`) |
| Parents per generation | "one or more" [[1]](#references); 1–14 [[2]](#references) | up to 4 (`maxSelected = 4`, `neurogram.js:53`) | up to 5 | "one or several" | human 1–5; LLM exactly 1 |
| Crossover between parents | not stated | yes: copy if the two randomly drawn parents are the same, crossover otherwise (`neurogram.js:329-333`) | yes, same rule | yes, "in the case of multiple parents" | same rule as neurogram for human picks (`EvolveGrid.vue:446-450`); never in AI mode |
| Persistence | server database (lineage, authorship, ratings, tags); images and CPPNs on the server filesystem ([[2]](#references) §4) | PNG download; optional publishing of the genome to the author's server and a public gallery | PNG download only (no storage code in the build) | shared archive that agents branch from and publish to | browser `localStorage` history (50 sessions); PNG + genome JSON to local `images/` via Express; optional chosen folder (Chromium); history export/import |
| Collaboration | users branch from each other's images | not stated | placeholder UI in the recovered source | agents share an archive | none (single user, local) |
| Published evaluation | yes | no | no | yes | **no** |

**Human vs LLM selection in this app** [code]:

| | Human | LLM (`openaiService.js`) |
|---|---|---|
| Parents per generation | 1–5 | exactly 1 |
| NEAT crossover | when 2+ parents are selected | never |
| Sees | the grid on screen | 25 separate unlabeled 90 px PNGs, `detail: "low"` |
| Memory | your own | its last 5 reasoning strings (text, no images) |
| Cost per generation | your time | one API call; 429–728 prompt tokens in the demo run |
| Failure mode | fatigue | unparseable reply → silent random pick |

## Glossary (plain language / expert)

| Term | Plain language | Expert |
|---|---|---|
| CPPN | A small neural network that is a formula for a picture: give it a pixel's position, get back its color. | Compositional pattern-producing network: a network with heterogeneous activations (sin, gaussian, …) evaluated as a function of coordinates [[3]](#references). |
| NEAT | A way to evolve neural networks that starts tiny and adds neurons and links over time. | NeuroEvolution of Augmenting Topologies: evolves weights and topology with historical markings (innovation numbers), crossover of aligned genes and speciation [[4]](#references). This repo uses the first two, not speciation. |
| Genome | The "DNA" of one picture: the list of links in its network. | Here, a list of connection genes `[innovation, weight, enabled]` that index session-wide node and connection tables (`neat.js:219-255`). |
| Mutation | A small random change to a picture's network. | Gaussian weight perturbation plus add-node / add-connection structural mutations. |
| Crossover | Mixing two parent networks into a child. | NEAT gene alignment by innovation number (`neat.js:429-470`). |
| Complexification | Pictures can get more detailed because networks only grow. | Monotone growth of the topology through structural mutation. |
| Interactive evolutionary computation (IEC) | Evolution where a person, not a formula, decides who survives. | An evolutionary algorithm whose fitness evaluation is a subjective human judgment [[5]](#references). |
| Render mode | The final squashing step that turns network outputs into colors. | Output nonlinearity (sigmoid / gaussian / \|tanh\|), drawn once per restart for all 25 images. |
| VLM / LLM | An AI model that reads text and can also look at images. | Vision-language model, called through the OpenAI Chat Completions API with image inputs. |
| Reasoning effort | How long the model "thinks" before it answers. | The `reasoning_effort` parameter of OpenAI reasoning models; the supported values vary by model [[11]](#references). |
| JSON mode | Forces the model to answer in a machine-readable format. | `response_format: {"type": "json_object"}`; the messages must contain the word "JSON" [[11]](#references). |
| Image `detail` | A setting for how closely the model looks at each picture. | Per-image input fidelity (`low` / `high` / `auto`); its effect depends on the model [[11]](#references). |

## Features

| Feature | Status |
|---|---|
| **Interactive Evolution**: select images you like to guide evolution | implemented |
| **AI-Assisted Selection**: an LLM selects the most visually interesting mutation, with its reasoning shown | implemented |
| **Auto-Continue**: the LLM keeps selecting and mutating unattended | implemented |
| **Model / reasoning-effort picker and connection test** (⚙ settings) | implemented (model list partly deprecated, see limitations) |
| **Session memory** for the LLM (last 5 reasonings) | implemented |
| **Complexification**: through NEAT, images can become more complex over generations | implemented |
| **Resolution independence**: images are stored as mathematical objects (genomes) and can be re-rendered at any size | genome level only; the app renders 90 px and 320 px |
| **History**: auto-saved evolution history with session tracking, export/import to file, and reloading previous genomes into Evolve | implemented |
| **Auto-save**: selected parents saved as PNG + JSON (genome) via the local server, optionally also to a chosen folder (Chromium) | implemented |
| **Demo capture**: `npm run demo:capture` records LLM or random-control runs (GIF, contact sheet, JSONL, log), CPU-only | implemented |
| **Collaborative**: build upon images evolved by other users | placeholder (no backend) |
| **Explore**: browse images evolved by the community | placeholder (24 static images) |
| **Image View**: detailed view with ratings and tags | placeholder (dummy data) |

## Tech stack

Versions are those locked in `package-lock.json`.

- [Vue.js](https://v2.vuejs.org/) 2.7.16 with [Vue CLI](https://cli.vuejs.org/) 4.5.19 (webpack 4.47.0)
- [Vue Router](https://v3.router.vuejs.org/) 3.6.5
- [Bootstrap](https://getbootstrap.com/docs/4.6/) 4.6.2 / [BootstrapVue](https://bootstrap-vue.org/) 2.23.1
- [Hooper](https://baianat.github.io/hooper/) 0.3.4 (carousel component)
- neurogram's `neat.js` / `netart.js` (NEAT and CPPN rendering, GPL-3.0) on a modified Karpathy [`recurrent.js`](https://github.com/karpathy/recurrentjs) (MIT) [[6]](#references)
- jQuery 1.11.3 (used by `EvolveGrid.vue`)
- [Express](https://expressjs.com/) 5.2.1 + `cors` (dev server for image auto-save)
- [OpenAI Chat Completions API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) (optional, for AI-assisted selection)
- Demo capture only: [puppeteer-core](https://pptr.dev/) 26, [dotenv](https://github.com/motdotla/dotenv) 18, [ffmpeg](https://ffmpeg.org/)

## Development

### Prerequisites

- Node.js **18 or newer** (Express 5 requires it [[14]](#references)). Tested with Node 24.22.1 and npm 12.2.1 on Windows 11. `npm run build` works on Node 24 without `--openssl-legacy-provider`.
- npm
- For `npm run demo:capture` only: Node **22.12+** (puppeteer-core 26), Google Chrome, and `ffmpeg` on `PATH`.

### Setup

```bash
git clone https://github.com/BurnyCoder/auto-picbreeder.git
cd auto-picbreeder
npm install
```

### Configure AI Selection (Optional)

To enable AI-assisted image selection using LLMs, add your OpenAI API key to `.env`:

```bash
VUE_APP_OPENAI_API_KEY=sk-your-api-key-here
```

Alternatively, you can enter the API key directly in the UI via the settings button (⚙) on the Evolve page. A key entered there is kept in the browser's `localStorage` and takes priority over `.env`.

> **Security:** Vue CLI embeds every `VUE_APP_*` variable into the JavaScript bundle at build time [[10]](#references). Never run `npm run build` with a key in `.env` and publish or commit the result. `dist/` is git-ignored for this reason. For a deployed build, enter the key in the UI instead. In every mode the browser calls `api.openai.com` directly with your key.

### Run Development Server

On macOS / Linux:

```bash
npm run dev      # node server.js & vue-cli-service serve
```

On Windows, `npm run dev` only starts the save server (see limitations). Use two terminals instead:

```bash
npm run server   # Image save server only (port 3001)
npm run serve    # Vue dev server only (port 8080, or the next free port)
```

Open `http://localhost:8080/#/evolve`. Tick **AI Auto-Select** (and optionally **Auto-Continue**), then press *restart* or *mutate*. Each *mutate* saves the selected parent images as PNG + genome JSON files to `images/<session-id>/` subfolders.

### Production Build

```bash
npm run build    # writes dist/ (git-ignored)
```

### Tests and diagnostics

```bash
npm test                                         # 22 offline checks of the response parser and memory helpers
node tests/apiConnection.test.js                 # needs VUE_APP_OPENAI_API_KEY: DNS, auth and a minimal API call
node tests/realImageTest.js gpt-5-mini medium    # needs VUE_APP_OPENAI_API_KEY: sends up to 5 PNGs from images/ to the model
```

### Reproduce the demo media

With both servers running (pass the URL the Vue server printed):

```bash
npm run demo:capture -- --mode random --generations 10 --seed 42 --url http://localhost:8080
npm run demo:capture -- --mode llm    --generations 10 --seed 42 --url http://localhost:8080
npm run demo:capture -- --mode llm --sheets-only   # rebuild contact sheet + table from results/, no API calls
```

The LLM mode reads `VUE_APP_OPENAI_API_KEY` (or `OPENAI_API_KEY`) from `.env` and writes it only into the temporary Chrome profile. Outputs:
- `results/demo-<mode>-<timestamp>.jsonl`: raw records, committed.
- `logs/demo-<mode>-<timestamp>.log`: full timestamped log, git-ignored.
- `docs/images/demo-<mode>*.{gif,png}` and `docs/demo-<mode>-run.md`: the generated media and summary table.

Chrome runs with `--disable-gpu --disable-gpu-compositing --disable-gpu-rasterization`. Random mode is fully reproducible for a given seed. LLM mode is not, because the model's answers vary.

## Saved files and local API

```
images/<session-id>/<image-id>.png    # 90x90 RGBA thumbnail of a selected parent
images/<session-id>/<image-id>.json   # its genome: nodes, connections, genome, nInput, nOutput, renderMode, outputIndex
```

- `POST http://localhost:3001/api/save-image` with body `{sessionId, imageId, imageData (PNG data URL), genome}`.
- `GET http://localhost:3001/api/health` returns `{"status": "ok", "imagesDir": "..."}`.

On the History page, any saved image can be loaded back into Evolve (**Load into Evolve**). The loaded genome goes to the center cell and the rest of the grid is filled with its mutants (`EvolveGrid.vue:725-770`). **Export** writes the whole history as one JSON file, and **Import** merges such a file back in (`History.vue:224-262`). A single genome file from `images/` cannot be imported yet.

## Project Structure

```
├── public/
│   └── index.html
├── images/                # Auto-saved PNG + JSON files (session subfolders, git-ignored)
├── server.js              # Express server for auto-saving images
├── scripts/
│   └── capture-demo.mjs   # CPU-only headless capture of LLM / random demo runs
├── results/               # Raw per-generation JSONL records of demo runs
├── docs/
│   ├── images/            # Demo GIFs, contact sheets, lineage strips, page screenshots
│   ├── examples/          # A saved genome JSON + PNG from the LLM demo run
│   └── demo-*-run.md      # Tables generated from results/ by capture-demo.mjs
├── src/
│   ├── assets/              # Images, CSS, SVGs
│   ├── components/          # Vue components
│   │   ├── EvolveGrid.vue       # the evolution loop, AI controls
│   │   ├── EvolveOptions.vue
│   │   ├── ExploreCarousel.vue
│   │   ├── ExploreCategoryOption.vue
│   │   ├── ExploreFilter.vue
│   │   ├── Footer.vue
│   │   ├── NavBar.vue
│   │   └── ThreeColumns.vue
│   ├── lib/                 # Core libraries (from neurogram)
│   │   ├── convnet.js       # Convolutional network (ConvNetJS; not used by the Evolve page)
│   │   ├── jquery-1.11.3.min.js
│   │   ├── neat.js          # NEAT algorithm
│   │   ├── netart.js        # Network art generation (CPPN rendering)
│   │   └── recurrent.js     # Recurrent network / autodiff graph (recurrent.js, MIT)
│   ├── router/              # Vue Router config
│   │   └── index.js
│   ├── services/            # Application services
│   │   ├── historyStorage.js  # LocalStorage history management + auto-save
│   │   └── openaiService.js   # OpenAI API integration for AI selection
│   ├── views/               # Page components
│   │   ├── About.vue
│   │   ├── Evolve.vue
│   │   ├── EvolvedImage.vue
│   │   ├── Explore.vue
│   │   ├── History.vue
│   │   └── Homepage.vue
│   ├── App.vue
│   └── main.js
├── tests/
│   ├── openaiService.test.js  # npm test (offline)
│   ├── apiConnection.test.js  # manual diagnostic, needs a key
│   └── realImageTest.js       # manual test with real images, needs a key
├── babel.config.js
├── vue.config.js
└── package.json
```

## Todo
- save LLM picked imgs as well
- when evolving, also show currently evolved images to the LLM
- better memory for LLMs in sessions
- give llm permission to stop evolving
- save those autoselected by AI with a flag
- menu where you race against ai and random selection
- compare LLMs, humans, random selection images
- write paper
- rewrite backend in python
- maybe there could be more specialized model that could be used instead of LLMs for automatic mutated image picking

Plans that follow from the findings above:
- add a random-selection mode to the app as a control (the capture script already has one)
- number the thumbnails, or send one labeled grid image, to test whether the index/description mismatch disappears
- let the LLM pick several parents so AI mode can use crossover
- ablate the memory block and mark or hide the unchanged parent, to test the stalling hypothesis
- count and flag parse-fallback (random) picks instead of hiding them
- run repeated seeds and report rates with confidence intervals, not single runs
- update the model list and effort options to what OpenAI currently supports
- make `npm test` import the real module; make `npm run dev` cross-platform; move off Vue 2 (end-of-life) and Vue CLI 4 / webpack 4
- import a single genome JSON from `images/` directly on the History page

## Credits

Picbreeder is based on an idea from Jimmy Secretan, originally proposed in a meeting of the [Evolutionary Complexity Research Group (EPlex)](https://en.wikipedia.org/wiki/Kenneth_Stanley) at the University of Central Florida in [Spring 2006](https://x.com/jsecretan/status/1865945596579975478).

### Original Picbreeder Team (2006), authors of [[1]](#references) and [[2]](#references)
- Jimmy Secretan (original concept)
- Nick Beato
- David D'Ambrosio
- Adam Campbell
- Adelein Rodriguez
- Jeremiah T. Folsom-Kovarik
- [Dr. Kenneth Stanley](https://en.wikipedia.org/wiki/Kenneth_Stanley) (supervisor)

### Code this fork builds on
- **neurogram** by David Ha (2015): `neat.js`, `netart.js` and the evolution code in `EvolveGrid.vue` (GPL-3.0) [[6]](#references). It in turn uses a modified [recurrent.js](https://github.com/karpathy/recurrentjs) by Andrej Karpathy (MIT).
- **Picbreeder remake** (Southwestern University Computer Science capstone, Spring 2020): Nicholai Benko, Bennet Leff, Cameron Henkel, Sarah Friday, Jaden Williams, Anna Krolikowski [[7]](#references). The Vue source in this repo was recovered from that site's source maps.

## References

1. J. Secretan, N. Beato, D. B. D'Ambrosio, A. Rodriguez, A. Campbell, K. O. Stanley. "Picbreeder: Evolving Pictures Collaboratively Online." *CHI 2008*, pp. 1759–1768. https://doi.org/10.1145/1357054.1357328 ; archived author copy: https://web.archive.org/web/2019/http://eplex.cs.ucf.edu/papers/secretan_chi08.pdf
2. J. Secretan, N. Beato, D. B. D'Ambrosio, A. Rodriguez, A. Campbell, J. T. Folsom-Kovarik, K. O. Stanley. "Picbreeder: A Case Study in Collaborative Evolutionary Exploration of Design Space." *Evolutionary Computation* 19(3):373–403, 2011. https://doi.org/10.1162/evco_a_00030 ; archived author manuscript: https://web.archive.org/web/2019/http://eplex.cs.ucf.edu/papers/secretan_ecj11.pdf
3. K. O. Stanley. "Compositional pattern producing networks: A novel abstraction of development." *Genetic Programming and Evolvable Machines* 8(2):131–162, 2007. https://doi.org/10.1007/s10710-007-9028-8
4. K. O. Stanley, R. Miikkulainen. "Evolving Neural Networks through Augmenting Topologies." *Evolutionary Computation* 10(2):99–127, 2002. https://doi.org/10.1162/106365602320169811
5. H. Takagi. "Interactive evolutionary computation: fusion of the capabilities of EC optimization and human evaluation." *Proceedings of the IEEE* 89(9):1275–1296, 2001. https://doi.org/10.1109/5.949485
6. D. Ha. "Neurogram." blog.otoro.net, 2015-07-31. https://blog.otoro.net/2015/07/31/neurogram/ ; code: https://github.com/hardmaru/neurogram ; see also "Genetic Art with NEAT and recurrent.js (node.js)", 2015-07-19, https://blog.otoro.net/2015/07/19/genetic-art-with-neat-and-recurrent-js-node-js/
7. N. Benko, B. Leff, C. Henkel, S. Friday, J. Williams, A. Krolikowski. Picbreeder remake (2020). http://nbenko1.github.io/ ; build output: https://github.com/nbenko1/nbenko1.github.io
8. S. Earle, K. Arulkumaran, A. Dai, A. Kumar, J. Togelius, S. Risi. "In Search of the Ingredients of Open-Endedness: Replicating Picbreeder with Large Vision-Language Models." *GECCO '26*, pp. 106–114. https://arxiv.org/abs/2605.23908 , https://doi.org/10.1145/3795095.3805186 ; code: https://github.com/smearle/picbreeder-vlm
9. K. A. Yuksel, H. Sawaf. "AI Co-Artist: A LLM-Powered Framework for Interactive GLSL Shader Animation Evolution." arXiv:2512.08951, 2025. https://arxiv.org/abs/2512.08951
10. Vue CLI, "Modes and Environment Variables". https://cli.vuejs.org/guide/mode-and-env.html
11. OpenAI API docs, checked 2026-12-09:
    - Images and vision (`detail`): https://developers.openai.com/api/docs/guides/images-vision
    - Reasoning models (`reasoning_effort`): https://developers.openai.com/api/docs/guides/reasoning
    - JSON mode: https://developers.openai.com/api/docs/guides/structured-outputs#json-mode
    - Model pages: https://developers.openai.com/api/docs/models
12. npm docs, `script-shell` config (default `cmd.exe` on Windows, `/bin/sh` on POSIX). https://docs.npmjs.com/cli/v12/using-npm/config#script-shell
13. Microsoft, "Command shell overview" (the `&` separator runs commands sequentially). https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-xp/bb490954(v=technet.10)
14. Express, "Moving to Express 5" (requires Node.js 18 or higher). https://expressjs.com/en/guide/migrating-5.html

Related reading: A. Kumar, J. Clune, J. Lehman, K. O. Stanley, "Questioning Representational Optimism in Deep Learning: The Fractured Entangled Representation Hypothesis", arXiv:2505.11581, which studies Picbreeder-evolved CPPNs. https://arxiv.org/abs/2505.11581

## License

GNU General Public License v3.0 or later (GPL-3.0-or-later)

This project is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. The code is distributed WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU GPL for more details.
