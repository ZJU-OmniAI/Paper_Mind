<div align="center">

<img src="assets/logo.png" height="88" alt="Paper_Mind logo">

<h1>Paper_Mind</h1>

<h3>Find your papers through the concepts you remember.</h3>

<p>A lightweight paper manager built around tags and personal memories: save papers with local storage, find them again by narrowing clues, highlight while you read, and let an optional model compare a research direction or fuse ideas across tags.</p>

[![Version](https://img.shields.io/badge/version-1.7.0-0c7d72.svg)](CHANGELOG.md)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4.svg)](extension/manifest.json)
[![License](https://img.shields.io/badge/license-Apache_2.0-0c7d72.svg)](LICENSE)

**English** · [简体中文](README_zh.md)

[Features](#features) · [Quick start](#quick-start) · [Workflow](#workflow) · [Model setup](#model-setup) · [Documentation](#documentation) · [Contributing](#development)

</div>

After reading a paper, its title and method can fade from memory. What remains might be **“something about agent optimization,” “perhaps the OPD algorithm,” or “maybe a paper from team XXX.”**

Paper_Mind captures different aspects of a paper with several tags, alongside one sentence in your own words. When you return, follow the clues you still remember: **rough concept → existing tags → narrower results → your paper**. From there you can keep reading with highlights and notes, compare the papers in one research direction, and fuse principles from different directions into new ideas.

## Demo

English narration · **3:22** · Chinese and English subtitles. The tour follows one paper from saving to finding it again, then highlights it, compares the papers in its research direction and fuses ideas across tags.

https://github.com/user-attachments/assets/00b3ad5a-38e8-494b-b1c4-7bd774dad684

[Download video](assets/videos/paper-mind-intro-en.mp4) · [Subtitles](assets/videos/paper-mind-intro-en.srt) · [Transcript with chapters](assets/videos/transcript.en.md)

## Features

| Feature | What you can do |
| --- | --- |
| **Paper capture and web clipping** | Save papers, blog posts and commentary with titles, abstracts, sources, authors, years and venues. Missing details are filled in from arXiv, OpenReview, DOI or conference identifiers, also for PDFs open in a reader. Keep several supporting materials with one paper. |
| **Recall through concepts** | Search existing tag names, aliases and descriptions. Use optional AI matching when your memory is vague. |
| **Progressive filtering** | Select a tag, see suggestions with exact remaining counts, then combine tags, reading status and ratings to narrow the results. |
| **Personal memory** | Write a one-line memory while saving. See it alongside matching excerpts in search results to recognize the right paper. |
| **Highlights and notes** | Highlight web pages, WeChat articles and PDFs (in the LLM_in_PDF reader) in five colors and add notes, shown on click or in the margins like comments. It stays off until you turn it on for a page. The **Notes** page gathers every highlight by article, and your private alphaXiv notes can be synced in (read-only). |
| **Meaningful tags** | Give each paper several tags, with no count limit. Reuse names and aliases, review merges, and generate AI descriptions from your tags and linked papers. |
| **Topic analysis within each tag** | Compare the design thinking of papers under one tag: a design-space chart, design matrix, design spectra and similarity heatmap show who is alike and where they diverge. Tick a few papers to compare them directly. Runs when you click. |
| **Deep exploration** | Choose 2–4 tags: their design principles are distilled and fused into testable ideas, with a fusion map showing which principles each idea borrows. Ask follow-up questions with source excerpts, or refine an idea through 1–3 automatic research rounds. |
| **Reading and discovery** | Track To read, Reading, Read and Revisit separately. Explore papers with shared tags and the tag–paper map, with optional AI abstract translation and content recommendations. |
| **Research topic packs** | Save inclusion and exclusion rules for a research direction. Newly saved papers appear when they match. |
| **Local data management** | Use English or Chinese, light or dark mode, JSON import/export and scheduled backups. Basic capture and search require no account. |

**Core workflows work without a model.** Optional AI supports concept matching, tag descriptions, topic analysis, semantic search, translation, content recommendations, tag-merge suggestions and Deep exploration.

## Quick start

### 1. Get the project

[Download the project ZIP](https://github.com/ZJU-OmniAI/Paper_Mind/archive/refs/heads/main.zip) and extract it, or clone the repository:

```bash
git clone https://github.com/ZJU-OmniAI/Paper_Mind.git
```

### 2. Load it in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the project's **`extension/` folder**, which contains `manifest.json`.
3. Pin Paper_Mind to the browser toolbar.

**Loading the extension requires no build, npm dependencies or running server.** The local Claude Code / Codex bridge is optional; see [Model setup](#model-setup).

### 3. Save your first paper

Open a paper → click Paper_Mind → check its details → choose tags → add a memory sentence → **Save to library**. Click **Open** in the popup to browse and search your library.

To update an existing installation, update the local project files, click **Reload** for Paper_Mind in `chrome://extensions`, and reopen the manager. Refresh pages that were already open so they get the highlighter. Restart the bridge too if you use a local CLI backend.

## Workflow

### Save clues you can return to

1. **Check the paper's details.** Review its title, abstract, authors, year and venue. Fill gaps manually or look up missing details for an existing record.
2. **Describe it with several tags.** A research direction, method and team can each be a tag. Reuse existing names and read their descriptions.
3. **Write one sentence in your own words.** For example: “Check tool evidence before an agent answers questions about a paper.” Set the reading status to Reading separately.

**One paper can have many tags; one tag can link to many papers.** Tags describe the content, while a separate field tracks reading progress. You can also save without tags and organize the paper later from Unsorted.

### Find it again, one clue at a time

| Step | Action | Result |
| --- | --- | --- |
| Recall a concept | Enter “agent optimization” in **What do you remember?** | Find existing tags with their descriptions and paper counts. |
| Follow one tag | Open its linked papers | See a related group and suggestions for narrowing it further. |
| Add another clue | Add Evaluation and choose match-all | Keep papers that match both tags. |
| Recognize your understanding | Read the memory sentence, matching excerpts and saved notes | Recover the paper and your reason for saving it. |

![Narrowing suggestions with exact counts and personal memory sentences in the results](assets/screenshots/refine-results-en.png)

`Cmd / Ctrl K` focuses search. Full-text search supports space-separated keywords and quoted phrases, and also matches your highlights and notes. Searching never creates new tags.

**[Follow the screenshot walkthrough →](docs/walkthrough.en.md)** Eight steps take the same paper from capture to rediscovery. The [detailed feature guide](docs/features.zh-CN.md) covers highlights, clipping, tags, topic analysis and Deep exploration in Chinese.

> Videos and screenshots use the actual interface with an isolated sample library. Paper details, notes and AI output are demonstration content.

### Highlight as you read

<p align="center"><img src="assets/screenshots/highlights-en.png" width="49%" alt="Highlights in four colors on a paper page, with notes beside the text like margin comments"> <img src="assets/screenshots/notes-page-en.png" width="49%" alt="The Notes page with one folded card per article from web pages, PDFs and alphaXiv"></p>

1. **Turn it on for a page.** On a web page, a WeChat article or a PDF open in the LLM_in_PDF reader, click the Paper_Mind icon and switch on **🖍 Highlights & notes**. Pages you have not turned on stay untouched; pages that already have highlights turn on by themselves. Settings can turn it on for every page instead.
2. **Select text.** A small Paper_Mind icon appears; hover it to pick one of five colors: **Key point, Method, Results, Doubt, Idea** (rename them in Settings), add a note, or copy the quote with its source.
3. **Read your notes in context.** Notes open when you click a highlight, or sit **in the margins** beside their sentences. Highlights come back when you reopen the page, found again by their text and surrounding words even after small edits; any that cannot be placed are listed under “Not found on page”.
4. **Save the page whenever you like.** Pages you have not saved can be highlighted too; saving attaches their highlights to the new paper. Paper details list every highlight by material, and you can keep highlighting inside clipped text.

Shortcuts: `Option/Alt+Shift+H` highlights the selection, `Option/Alt+Shift+N` opens the page's notes and `Option/Alt+Shift+M` switches margin notes on or off; the context menu offers **Highlight** and **Highlight with note**. The **Notes** page shows one folded card per article (a saved paper with all its materials, or an unsaved page) with color, source and tag filters, search, sorting, Markdown export and deleting an article's notes after a confirmation. **Sync alphaXiv notes** reads your private alphaXiv notes through the alphaXiv sign-in already in your browser, changes nothing there, and attaches them to the saved paper with the same arXiv ID. PDF highlighting needs the matching LLM_in_PDF update from LLM_in_Work.

### Understand a research direction through its papers

Open **Tags → a tag → Topic analysis** and click **Generate topic analysis**. At least two papers need saved material.

![Design-space chart of a topic analysis: four papers placed on two design axes](assets/screenshots/topic-analysis-en.png)

- **How it works.** The assistant writes a method profile for each paper under the tag, from its complete saved abstract, personal notes, memory sentence and every clip's Markdown, without character-based truncation. It then synthesizes the set. Profiles keep source excerpts and separate paper claims from your own interpretations; your notes get particular attention.
- **Five views.** **Overview** gives the key takeaway, a **design-space chart** that places each paper on two macro design axes (closer papers think more alike), design spectra and a shared-foundation matrix. **Design matrix** has one row per paper and one column per design question; the same color in a column means the same choice, rows are ordered by similarity, and a heatmap shows the most alike and most different pairs. **Compare papers**, **Methods** (a block diagram per paper) and **Ideas** (hypothesis → test) complete the report. **Expand board** gives a wider view.
- **Reading the charts.** Axis positions (−2 to +2) are relative readings of saved material and each needs evidence from that paper; they are not scores or rankings. Structural links imply no chronology or causality, and flow arrows need supporting evidence. Full reasoning and evidence stay one click away.
- **Compare papers.** Tick 2–8 papers of the tag in the matrix, the charts or the picker, optionally state a focus, and choose **Compare** for one-line design stances, a comparison table whose identical choices share a color, design spectra and follow-up questions. Comparisons stay with the tag, download as Markdown and travel with JSON backups.
- **When it runs.** Only when you click generate, update, retry or reanalyze. Adding or editing papers marks the report as not covering the change without calling a model; **Update analysis** refreshes only new or changed profiles and reuses the rest. Started tasks continue in the background and keep completed work if a request fails. Each tag keeps its last successful backend, model and effort. Older reports gain the charts through **Generate design charts**, which reuses saved profiles.

Results stay local and travel with JSON backups. Inspirations are hypotheses with proposed tests, not verified discoveries. Tag descriptions and topic analyses are currently written in Chinese whatever the interface language; Deep exploration follows the interface language.

### Fuse design principles across tags for new ideas

![Fusion map: design principles of two tags on the sides, the ideas that borrow them in the middle](assets/screenshots/deep-exploration-en.png)

1. Configure a model, open **Deep exploration** and choose 2–4 tags to fuse. Optionally describe the kind of inspiration you want.
2. Review the balanced sample of at most eight distinct papers and adjust it if needed.
3. Choose **Start fusing**. The assistant distills 2–3 evidence-backed design principles per tag and combines principles from different tags into testable ideas. The **fusion map** links each principle to the ideas that borrow it, and each idea card reads “principle from A + principle from B → new idea” with how they combine, a hypothesis, source excerpts, assumptions, a minimal experiment and risks.
4. Keep discussing in the same session: up to 20 follow-ups with source excerpts and suggested questions. Or select an idea for 1–3 rounds of automatic critique, revision and experiment design, a separate budget of three rounds per report.

New explorations send each selected paper's complete saved text (abstract and translation, personal notes, memory and every clip's Markdown) plus saved paper information, tags and link previews, without character-based truncation; links are not opened. Tags with a saved topic analysis also send its summary as background, never as evidence. Follow-ups reuse that source snapshot; start a new exploration to include later edits. If the material exceeds the model's context, the request fails visibly instead of cutting sources. Reports, conversations and excerpts are saved locally, download as Markdown and travel with JSON backups. This version analyzes saved library text only: it does not search the web or run experiments, and novelty is unverified. To compare papers within one tag, use that tag's **Compare papers**; earlier comparisons that fit no single tag remain readable in the session list.

## Model setup

Choose a backend in **Manager → Model settings**:

| Backend | What you need | Bridge required? |
| --- | --- | --- |
| **Claude Code / Codex** | Node.js (22 or newer recommended) and the corresponding installed, signed-in CLI | Yes; macOS supports background autostart; other systems can run it manually |
| **Model service API** | Configuration for Qwen, Zhipu GLM, Kimi Code, DeepSeek, or another Chat Completions-compatible service | No |
| **Local model API** | A running local service with a Chat Completions-compatible endpoint | No |

### Local Claude Code / Codex

1. Sign in to your chosen CLI with `claude auth login` or `codex login`.
2. From the **Paper_Mind repository root**, macOS users can install autostart once:

   ```bash
   npm run bridge:install
   npm run bridge:token
   ```

3. Enter `http://127.0.0.1:39321` and the displayed token in model settings. Click **Check local connection**. Existing tokens remain valid.
4. Select the **model** and **reasoning effort**, save the settings, then click **Test model**.

Sign-in and pairing are usually one-time steps. On macOS, the service starts at login and restarts after exit, with no open terminal needed. Use `npm run bridge:status` to check it, or `npm run bridge:uninstall` to disable autostart. After updating bridge code, run `npm run bridge:install` again to refresh the background copy. Stop any manually started bridge before installation.

When several Claude Code or Codex installs exist, the bridge runs the newest one that works, including the Codex CLI bundled with the macOS ChatGPT app, so newly released models show up after a CLI update. Set `PAPER_MIND_CLAUDE_BIN` / `PAPER_MIND_CODEX_BIN` to choose a specific binary.

For Windows / Linux or a temporary session, run `npm run bridge`, keep the terminal open, and use `Ctrl+C` to stop it. Copy the URL and token from its output. Basic capture and local search remain available without the bridge.

### API or local model service

Select a provider or **Compatible API**, enter the base URL, model ID and any required API key, then save and test. Local services without authentication may leave the key empty. Custom endpoints must support **Chat Completions**. JSON mode is off by default.

**[Configuration and troubleshooting →](docs/local-models.md#english-quick-start)** The model guide includes an English quick start; detailed diagnostics and configuration tables are primarily in Chinese.

## Data and privacy

- **Your library stays on your machine.** Papers, tags, memory sentences, reading progress, highlights, topic analyses and research reports live in the extension's IndexedDB. Model settings use browser local storage.
- **Export your backups.** JSON import/export is at the bottom of model settings. Automatic backups are scheduled for 4 PM and require Chrome to be running. API keys and bridge tokens are excluded.
- **Highlights stay on your machine.** The highlighted text, its surrounding words, the page address and your note are stored in the extension's IndexedDB and included in JSON backups. The highlighter script stays idle on pages where highlighting is off; where it is on, it reads only the text you select. It records no browsing history and uploads nothing. alphaXiv notes are read only when you click **Sync alphaXiv notes**.
- **Keep clipped images with your archive.** Images are saved under Chrome's downloads directory. JSON stores their paths, not their bytes. Preserve the image folders when moving your library; enable **Allow access to file URLs** to display local images.
- **AI sends relevant text to your chosen service.** After configuration, tag descriptions, abstract translation and related-paper recommendations may run in the background. Topic analysis requires a click to start; it sends complete abstracts, personal notes, memories and clip Markdown for paper profiles, then synthesizes saved profiles. A local CLI can still call a remote model. Automatic tag descriptions can be disabled in Settings.
- **Research runs start when you request them.** Paper comparisons, cross-tag fusion, chat follow-ups and automatic research send the displayed source selection and its complete saved text, plus your question and relevant earlier analysis or conversation; fusion also sends the saved topic-analysis summaries of the chosen tags. Opening the chat or an existing report does not start a model request.

See the [privacy policy](PRIVACY.md) for details.

## FAQ

<details>
<summary><strong>Can I use it without a model account or API key?</strong></summary>

Yes. Capture, clipping, highlights and notes, tag management, local search, combined filters, reading states, topic packs and JSON backups work immediately. Configure a model when you want the associated AI features.

</details>

<details>
<summary><strong>How do I keep tags manageable?</strong></summary>

There is no tag-count cap. Search names, aliases and descriptions before adding a tag, and reuse existing concepts. Review merge suggestions to consolidate synonyms. AI search only matches existing tags; it does not create tags for each query.

</details>

<details>
<summary><strong>How do I highlight a PDF?</strong></summary>

Open the PDF in the LLM_in_PDF reader (part of LLM_in_Work, updated for Paper_Mind highlights), click the Paper_Mind icon and turn on **Highlights & notes** for that PDF. Highlights keep their page and position, survive reloads and zoom, and are found again by their text in a new version of the same paper. They are stored in Paper_Mind and appear on the Notes page and in the paper's details.

</details>

<details>
<summary><strong>Why are an author, year or venue missing?</strong></summary>

Some pages lack complete academic metadata, and PDFs opened in another extension's reader (such as LLM_in_PDF) cannot be read at all. In those cases the popup looks the paper up by the arXiv ID, OpenReview ID, conference PDF or DOI in the address, and saves the paper's own address as its source. Papers saved before this lookup existed can be completed with **Fill paper details** in the library toolbar; a single record can use **Fill missing details** in its edit view. Lookups only fill empty fields for review. Missing facts are not invented by an LLM.

</details>

<details>
<summary><strong>Why do citation counts differ from Google Scholar?</strong></summary>

Counts come from **Semantic Scholar**, not a combined total across databases. Coverage differs between providers, as its [official explanation](https://webflow.semanticscholar.org/faq/estimated-citations) notes. Click the citation source on a paper card to inspect the matched record; the detail view shows its title and when the count was retrieved.

Matching prefers an arXiv ID / DOI from the paper's source and checks the title. Title search accepts only normalized exact, unambiguous matches, using supplied authors and year to disambiguate. A higher count never determines the match, and arbitrary reference links in notes are not treated as the paper's source. Zero citations, missing records, uncertain matches and failed refreshes have distinct states. A failed refresh retains a previously verified count with a warning. Old cached counts are rechecked after upgrading; **Refresh all citations** also triggers a new lookup.

</details>

## Documentation

| Document | Contents |
| --- | --- |
| [Screenshot walkthrough](docs/walkthrough.en.md) | Save your first paper and find it through tags |
| [Feature reference — Chinese](docs/features.zh-CN.md) | Highlights and notes, topic analysis, Deep exploration, clipping, tags, publication details and data management |
| [Model guide](docs/local-models.md#english-quick-start) | Local CLI and API setup; English quick start with detailed Chinese reference |
| [Changelog](CHANGELOG.md) | Changes by version |
| [Contributing](CONTRIBUTING.md) | Code layout, development conventions and validation |
| [Videos and assets](assets/videos/README.md) | Transcripts, subtitles and how the videos are made |

## Development

Paper_Mind consists of a Chrome MV3 extension written in native JavaScript / ES modules and an optional Node.js bridge. Application code lives in `extension/`, the bridge in `bridge/`, and tests in `tests/`.

```bash
npm ci
npm test                         # logic, storage, bridge and background tasks
npx playwright install chromium
npm run test:ui                  # manager and popup in a browser
npm run test:e2e                 # the real extension in Playwright's Chromium: highlights on web pages and PDFs
npm run package:extension
```

The package is written to `dist/Paper_Mind-extension.zip`. With Chrome installed, use `PW_CHANNEL=chrome npm run test:ui` for browser tests; the end-to-end tests load the unpacked extension and therefore use Playwright's Chromium. Reload the extension after editing to see your changes. `npm run demo:video` rebuilds the narrated tours; see [Videos and assets](assets/videos/README.md).

[Issues](https://github.com/ZJU-OmniAI/Paper_Mind/issues) and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) before getting started.

## License

[Apache License 2.0](LICENSE).
