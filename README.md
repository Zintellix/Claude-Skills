# Swarm-Skill

A [Claude Code](https://claude.com/claude-code) plugin that runs a parallel swarm of specialized subagents over a codebase - security, performance, tests, architecture, and dead code - then synthesizes their findings into one deduplicated, severity-ranked action plan. Optionally executes fixes for approved findings.

## Features

- **Parallel audit agents** - five read-only specialists scan at the same time: security, performance, tests, architecture, and dead code
- **Synthesized plan** - overlapping findings are merged, severity is normalized, and work is ordered by impact weighted by effort
- **Session persistence** - results live in `.claude/swarm-audit.json` so later sessions can inspect or fix without re-auditing
- **Serialized fixes** - `/swarm execute` applies one finding at a time, runs tests after each change, and records `fixed` or `failed`
- **Read-only audits** - audit agents cannot write files; edits happen only during execute

## Prerequisites

- [Claude Code](https://claude.com/claude-code)
- A git checkout of the repository you want to audit

## Installation

Add this repo as a plugin marketplace, then install the plugin:

```bash
/plugin marketplace add Zintellix/Claude-Skills
/plugin install swarm-skill
```

## Usage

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

## How it works

1. Five read-only subagents (`skills/swarm/agents/*.md`) scan the scoped path in parallel.
2. A synthesizer agent (`skills/swarm/agents/synthesizer.md`) deduplicates findings, applies `references/severity-rubric.md`, and assigns stable ids (`SEC-01`, `PERF-03`, …).
3. Output is written to `.claude/swarm-audit.json` (previous run kept as `.claude/swarm-audit.prev.json`).
4. You get a short summary in chat (top ~10 items). Use `/swarm show` for the rest.
5. `/swarm execute` spawns a fix agent per finding, serially, and runs the project’s test command after each edit.

Audit and edit stay separated: a bad audit cannot change the repo.

## Project structure

```text
Claude-Skills/
├── .claude-plugin/
│   ├── marketplace.json    # marketplace listing
│   └── plugin.json         # plugin metadata
├── skills/swarm/
│   ├── SKILL.md            # command and workflow spec
│   ├── agents/             # security, performance, tests, architecture, dead-code, synthesizer, fix-agent
│   └── references/         # output schema and severity rubric
├── LICENSE
└── README.md
```

## Configuration

No runtime config file. Behavior is defined in `skills/swarm/SKILL.md`. Findings always persist under the **audited repo’s** `.claude/` directory, not this plugin repo.

## Development

This plugin is markdown skills and agent prompts - there is no build or test suite.

1. Clone the repo and edit `skills/swarm/`.
2. Load it locally in Claude Code as a marketplace/plugin from this path.
3. Run `/swarm audit` on a small sample project to verify agent output matches `references/output-schema.md`.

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
