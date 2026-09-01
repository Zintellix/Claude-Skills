# dev-skills

A growing toolkit of [Claude Code](https://claude.com/claude-code) skills for everyday
development workflows. Currently includes:

- **[swarm](#swarm)** - a parallel swarm of specialized subagents that audits a codebase
  (security, performance, tests, architecture, dead code) and synthesizes their findings
  into one deduplicated, severity-ranked action plan. Optionally executes fixes for
  approved findings.
- **[visual-qa](#visual-qa)** - drives a headless browser against a running web app,
  screenshots every page across desktop/tablet/mobile, and reviews them with vision to
  catch broken layouts, overlaps, and responsive bugs.

## Prerequisites

- [Claude Code](https://claude.com/claude-code)
- A git checkout of the repository you want to audit or QA

## Installation

Add this repo as a plugin marketplace, then install the plugin:

```bash
/plugin marketplace add Zintellix/Claude-Skills
/plugin install dev-skills
```

This installs every skill in the toolkit at once (they ship as one plugin).

## swarm

### Features

- **Parallel audit agents** - five read-only specialists scan at the same time: security, performance, tests, architecture, and dead code
- **Synthesized plan** - overlapping findings are merged, severity is normalized, and work is ordered by impact weighted by effort
- **Session persistence** - results live in `.claude/swarm-audit.json` so later sessions can inspect or fix without re-auditing
- **Serialized fixes** - `/swarm execute` applies one finding at a time, runs tests after each change, and records `fixed` or `failed`
- **Read-only audits** - audit agents cannot write files; edits happen only during execute

### Usage

| Command | What it does |
| --- | --- |
| `/swarm audit [path]` | Full multi-agent audit (default path: repo root) |
| `/swarm status` | Summary of the last persisted audit |
| `/swarm execute <severity\|id>` | Fix findings at a severity tier (`critical` / `high` / `medium` / `low`) or a single id |
| `/swarm show <id>` | Full detail for one finding |

### Audit a repo

```text
/swarm audit
/swarm audit src/
```

On large repos (roughly 150+ files), the skill asks you to confirm scope before scanning the whole tree.

### Inspect and fix

```text
/swarm status
/swarm show SEC-01
/swarm execute critical
/swarm execute high
/swarm execute medium
/swarm execute SEC-01
```

The first execute in a session, or a batch larger than about five findings, asks for confirmation before editing.

### How it works

1. Five read-only subagents (`skills/swarm/agents/*.md`) scan the scoped path in parallel.
2. A synthesizer agent (`skills/swarm/agents/synthesizer.md`) deduplicates findings, applies `references/severity-rubric.md`, and assigns stable ids (`SEC-01`, `PERF-03`, …).
3. Output is written to `.claude/swarm-audit.json` (previous run kept as `.claude/swarm-audit.prev.json`).
4. You get a short summary in chat (top ~10 items). Use `/swarm show` for the rest.
5. `/swarm execute` spawns a fix agent per finding, serially, and runs the project’s test command after each edit.

Audit and edit stay separated: a bad audit cannot change the repo.

See `skills/swarm/SKILL.md` for the full behavior spec.

## visual-qa

Drives a headless Chromium browser (Playwright) against a running app, screenshots
every page at desktop/tablet/mobile widths, runs cheap DOM heuristics, and safely
exercises nav/menu toggles - then Claude reviews the screenshots with vision to find
real UX problems (overlaps, cut-off content, broken responsive layouts, unreadable
text). Ends with a `VISUAL QA REPORT`. A separate `fix` mode remediates findings from
the last report.

### First-time setup (once per machine)

```bash
mkdir -p "${CLAUDE_PLUGIN_DATA}/visual-qa"
cp "${CLAUDE_PLUGIN_ROOT}/package.json" "${CLAUDE_PLUGIN_DATA}/visual-qa/package.json"
(cd "${CLAUDE_PLUGIN_DATA}/visual-qa" && npm install)
```

This installs Playwright into the plugin's persistent data directory (survives plugin
updates/reinstalls) rather than the plugin's own read-only install path.

### Usage

| Command | What it does |
| --- | --- |
| `/visual-qa <url>` | Crawl and screenshot a running app, then report visual/UX issues |
| `/visual-qa fix` | Remediate findings from the last visual-qa report |

### How it works

1. `capture.js` crawls same-origin pages (or a `--paths` list you supply) and screenshots each at desktop/tablet/mobile widths, recording console errors, failed requests, and DOM heuristics (missing alt text, tiny tap targets, horizontal overflow, etc.) into `manifest.json`.
2. Claude reads every screenshot with vision, comparing viewports and before/after toggle states, and produces a `VISUAL QA REPORT` grouped by page (✓/⚠/✗ per finding).
3. The report is persisted to `.claude/visual-qa/latest-report.md`.
4. `/visual-qa fix` reads that report back, proposes a minimal fix per finding, and re-captures the affected page to visually confirm the fix before marking it resolved.

See `skills/visual-qa/SKILL.md` for the full behavior spec.

## Project structure

```text
Claude-Skills/
├── .claude-plugin/
│   ├── marketplace.json    # marketplace listing
│   └── plugin.json         # plugin metadata
├── skills/
│   ├── swarm/
│   │   ├── SKILL.md        # command and workflow spec
│   │   ├── agents/         # security, performance, tests, architecture, dead-code, synthesizer, fix-agent
│   │   └── references/     # output schema and severity rubric
│   └── visual-qa/
│       ├── SKILL.md        # command and workflow spec
│       ├── package.json    # Playwright dependency for one-time setup
│       └── scripts/        # capture.js (screenshot/crawl driver)
├── LICENSE
└── README.md
```

## Configuration

No runtime config file. Behavior is defined in each skill's `SKILL.md`. Swarm findings
always persist under the **audited repo's** `.claude/` directory, not this plugin repo;
visual-qa reports and screenshots persist the same way, under `.claude/visual-qa/`.

## Development

This plugin is markdown skills and agent prompts - there is no build or test suite.

1. Clone the repo and edit the relevant skill under `skills/`.
2. Load it locally in Claude Code as a marketplace/plugin from this path.
3. Run `/swarm audit` on a small sample project to verify agent output matches `references/output-schema.md`, or `/visual-qa <url>` against a running local app to verify the report.

## Contributing

1. Open an issue describing the change.
2. Keep audit agents read-only and fix agents serial.
3. Stay within each agent’s category; do not mix security findings into the performance agent.
4. Match the JSON schema in `skills/swarm/references/output-schema.md`.

## License

MIT - see [LICENSE](./LICENSE).

## Author

Zintellix

- GitHub: [Zintellix/Claude-Skills](https://github.com/Zintellix/Claude-Skills)
