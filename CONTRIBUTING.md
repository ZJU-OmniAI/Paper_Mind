# Contributing to Paper_Mind

Thanks for taking a look. Issues and pull requests are both welcome.

## Development setup

The extension is plain ES modules loaded directly by Chrome, with no build step or server required for core workflows. The optional local CLI backend uses the Node.js bridge in `bridge/`; see the [model guide](docs/local-models.md#english-quick-start).

1. Clone the repo.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, select the `extension/` folder.
3. Enable **"Allow access to file URLs"** for the extension so the manager page can display clipped images from disk.
4. Edit a file, hit the reload button on the extension card, and test.

Which surface reloads how:

| You changed | How to see it |
|---|---|
| `popup.js` / `popup.html` / `popup.css` | close and reopen the popup |
| `manager.js` / `manager.html` / `manager.css` | refresh the manager tab |
| `background.js`, `storage.js`, `clipper.js`, `citations.js`, `clip-archive.js`, `alphaxiv-notes.js` | reload the extension in `chrome://extensions` |
| `highlighter.js`, `highlighter.css`, `annotation-core.js` (content scripts) | reload the extension, then refresh the web pages you test on |
| `manifest.json`, `_locales/*` | reload the extension |
| `bridge/*` | restart `npm run bridge`, or run `npm run bridge:install` again for the macOS background service |

Build the distributable ZIP with:

```bash
npm run package:extension   # writes dist/Paper_Mind-extension.zip
```

## Validation

Install development dependencies with `npm ci`, then run checks relevant to the change:

```bash
npm test                         # logic, storage, bridge and background tasks
npx playwright install chromium
npm run test:ui                  # manager and popup interaction checks
npm run test:e2e                 # the unpacked extension in Playwright's Chromium: highlights on web pages and PDFs
```

With Chrome already installed, use `PW_CHANNEL=chrome npm run test:ui`. The end-to-end tests load `extension/` (and, for PDFs, the LLM_in_PDF reader) with `--load-extension`, which release Chrome no longer allows, so they always use Playwright's Chromium; fake pages are served through request routing. Tests use isolated data and mocked model replies. Also describe manual checks for changes to capture, clipping, highlighting or browser integration.

Documentation changes should keep both root READMEs consistent, retain one video in the page's language, and verify relative links and heading anchors. Detailed screenshot walkthroughs live in `docs/walkthrough.en.md` and `docs/walkthrough.zh-CN.md`. The narrated tours and the feature screenshots of highlights, the Notes page, topic analysis and Deep exploration are produced by `npm run demo:video`; walkthrough screenshots come from `node scripts/capture-readme.mjs`. See [assets/videos/README.md](assets/videos/README.md).

## Code layout

```
extension/
├── manifest.json            # MV3 manifest: popup, manager, service worker, content scripts, shortcuts
├── popup.*                  # the toolbar popup: capture, save, per-page highlighting switch
├── manager.*                # the full library page: browse, search, tags, notes, settings
├── background.js            # service worker: backups, background AI queues, highlight messages, shortcuts, context menu
├── storage.js               # IndexedDB layer (papers, tags, annotations), dedup/merge, model calls, the /api/* router
├── annotation-core.js       # shared by page scripts, pages and tests: page identity, quote anchors, colors, export
├── highlighter.js/.css      # content script: selection toolbar, highlights, margin notes, page notes panel
├── annotations-ui.js        # manager: highlights in paper details and clips, the Notes page, highlight settings
├── alphaxiv-notes.js        # read-only sync of private alphaXiv notes
├── tag-analysis*.js         # per-tag topic analysis: method profiles, synthesis, validation, worker
├── tag-analysis-ui.js       # topic analysis views; tag-compare-ui.js: Compare papers
├── analysis-charts.js       # design-space chart, spectra, heatmap; analysis-visuals.js: local design matrix and similarity
├── research.js / research-ui.js  # Deep exploration: fusion, follow-ups, AutoResearch, reports
├── paper-graph*.js          # paper relation graph under a tag; paper-graph-ui.js: the tag–paper map
├── paper-source.js          # a paper's real identity behind readers and mirrors (arXiv / DOI / OpenReview)
├── paper-metadata.js        # bibliographic lookup by identifier: arXiv, OpenReview, landing pages, DOI
├── bibliography*.js         # authors / year / venue: normalization, page metadata, editor
├── citations.js             # Semantic Scholar citation lookup; citation-state.js: match states
├── library-tools.js         # shared rules: reading status, memory, concept matching, search, quote matching
├── model-backends.js        # backend settings and the loopback bridge client; local-models.js: effort options
├── clipper.js               # web page → Markdown extraction
├── clip-archive.js          # clipped images → files on disk
├── offscreen.*              # offscreen document (blob URLs a worker cannot create)
└── _locales/                # zh_CN and en UI strings
bridge/                      # optional loopback bridge for signed-in Claude Code / Codex, macOS service installer
scripts/                     # packaging, README screenshots, narrated demo videos (scripts/demo/)
tests/                       # node --test units, tests/ui (Playwright), tests/e2e (real extension)
```

## Things to keep in mind

- **Keep library storage local.** Optional model operations can send relevant text to the selected backend, including documented background processing after configuration. New network calls need a clear purpose, appropriate user controls and a mention in `PRIVACY.md`.
- **Protect credentials.** API keys are only for authenticating requests to the configured service. API keys and bridge tokens must not appear in exports, backups, or logs.
- **Don't rename the IndexedDB database** (`paperTagLibrary`) or bump `DB_VERSION` without a migration — that is somebody's whole library.
- **Both locales.** New user-facing strings go into `_locales/en` and `_locales/zh_CN`, or into the bilingual string tables in `manager.js`.
- **Don't break existing clips.** Image paths already written to disk are permanent; changing the folder scheme needs a fallback for older records.
- **Keep highlights anchored.** Stored quotes, context and positions must keep resolving after upgrades; never add a `key` to `manifest.json`, because changing the unpacked extension ID makes an installed library appear empty until it is exported and imported.

## Pull requests

- One focused change per PR.
- Describe the relevant automated and manual validation: which checks passed, which pages you clipped, and which flows you clicked through.
- Commit messages in the conventional style (`feat:`, `fix:`, `docs:`, `chore:`) are appreciated.

## Reporting bugs

Include your Chrome version, what you did, what happened, and what you expected. For clipping problems, the URL of the page you were clipping helps a lot. Errors from the service worker console (`chrome://extensions` → Paper_Mind → **service worker**) are the most useful thing you can attach.
