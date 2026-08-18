# swarm-skill

A [Claude Code](https://claude.com/claude-code) plugin that runs a parallel "swarm" of
specialized subagents over a codebase — security, performance, tests, architecture, and
dead-code — then synthesizes their raw findings into one deduplicated, severity-ranked
action plan. Optionally executes fixes for approved findings.

## Install

Add this repo as a plugin marketplace, then install the plugin:

```
/plugin marketplace add Zintellix/Claude-Skills
/plugin install swarm-skill
```

## Usage

- `/swarm audit [path]` — run a full multi-agent audit (default path: repo root)
- `/swarm status` — show the last audit summary from persisted state
- `/swarm execute <severity|id>` — fix findings matching a severity tier
  (`critical`/`high`/`medium`/`low`) or a specific finding id
- `/swarm show <id>` — show full detail for one finding

Findings persist to `.claude/swarm-audit.json` so `/swarm execute` and `/swarm status`
can run in later sessions without re-auditing.

## How it works

1. Five read-only subagents (`skills/swarm/agents/*.md`) scan the codebase in parallel,
   each scoped to one category of issue.
2. A synthesizer agent deduplicates overlapping findings, assigns severity, and orders
   the list by impact-weighted-by-effort.
3. Results are persisted and summarized for you — top ~10 issues inline, the rest via
   `/swarm show`.
4. `/swarm execute` fixes approved findings one at a time (serially, with tests run
   after each fix), so audit and edit phases stay cleanly separated.

See `skills/swarm/SKILL.md` for the full behavior spec.

## License

MIT — see [LICENSE](./LICENSE).
