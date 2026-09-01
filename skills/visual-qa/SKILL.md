---
name: visual-qa
description: Use when the user runs /visual-qa <url>, or asks to visually test/audit a running web app for broken UX, responsive/layout bugs, overlapping elements, broken mobile navigation, or accessibility issues across pages and screen sizes. Also use for /visual-qa fix to remediate a prior visual-qa report.
---

# Visual QA

## Overview

Drives a headless Chromium browser (Playwright) against a running app, screenshots every page at desktop/tablet/mobile widths, runs cheap DOM heuristics, and safely exercises nav/menu toggles — then Claude reviews the screenshots with vision to find real UX problems (overlaps, cut-off content, broken responsive layouts, unreadable text). Ends with a `VISUAL QA REPORT`. A separate `fix` mode remediates findings from the last report.

## First-time setup (once per machine)

```bash
mkdir -p "${CLAUDE_PLUGIN_DATA}/visual-qa"
cp "${CLAUDE_PLUGIN_ROOT}/package.json" "${CLAUDE_PLUGIN_DATA}/visual-qa/package.json"
(cd "${CLAUDE_PLUGIN_DATA}/visual-qa" && npm install)
```
This installs the local `playwright` package into the plugin's persistent data dir (survives plugin updates/reinstalls) rather than the plugin's own read-only install path. It reuses the machine's existing Chromium download (via `~/Library/Caches/ms-playwright` or platform equivalent) if present; otherwise `npx playwright install chromium` first.

## Workflow: `/visual-qa <url>`

1. **Confirm the app is running** at that URL (don't start dev servers yourself unless asked — ask the user, or use the `run` skill if launching the app is in scope).
2. **Capture**:
   ```bash
   NODE_PATH="${CLAUDE_PLUGIN_DATA}/visual-qa/node_modules" node "${CLAUDE_PLUGIN_ROOT}/scripts/capture.js" <baseUrl> --out .claude/visual-qa/output
   ```
   - No `--paths` flag: it crawls same-origin links from the homepage (up to 8 pages). Pass `--paths /,/dashboard,/checkout` to target specific pages instead — do this when the app requires login to reach most pages, or when the user names specific pages.
   - Never point this at a production URL without the user confirming it's safe — the toggle-interaction pass clicks nav/menu buttons (never links, never anything whose label matches delete/logout/remove/etc., but confirm scope with the user for anything beyond localhost/staging).
   - Output: `manifest.json` (per page, per viewport: screenshot filename, console errors, failed network requests, DOM heuristic findings) + PNG screenshots.
3. **Read `manifest.json`.** Note every `loadError`, `consoleErrors`, `failedRequests`, and heuristic hit (`missingAlt`, `offscreenInteractive`, `tinyTapTargets`, `emptyLinks`, `unlabeledInputs`, `horizontalOverflow`) — these are mechanically-detected, trust them as-is.
4. **Read every screenshot with vision** (the `Read` tool renders PNGs). For each page, compare desktop/tablet/mobile and look for: overlapping elements, text/buttons cut off or pushed off-screen, misaligned or broken layout, illegible contrast, empty/placeholder states, broken images. For pages with `afterInteraction` entries, compare the before/toggle screenshot to the base screenshot for that viewport — if they look identical, the toggle did nothing (e.g. mobile nav that doesn't open).
5. **Synthesize one report**, grouped by page, one line per finding using ✓/⚠/✗:
   - ✓ working as expected
   - ⚠ works but has a real issue (visual glitch, minor a11y gap, awkward layout)
   - ✗ broken (unusable, hidden, or non-functional)

   ```
   VISUAL QA REPORT

   Homepage
   ✓ Desktop layout working
   ⚠ Hero button overlaps heading at 1280px
   ✗ Mobile navigation broken — menu toggle produces no visible change

   Checkout
   ⚠ Order summary overflows horizontally on tablet/mobile (900px fixed-width container)
   ✓ Payment button visible and reachable
   ```
   Only include a page/line if you actually inspected it — no filler ✓s for things you didn't check.
6. **Persist the report** to `.claude/visual-qa/latest-report.md` alongside the manifest — `fix` mode reads it back.
7. **Issues** (optional, only if asked or if the repo clearly uses GitHub issues for tracking): one `gh issue create` per ✗/⚠ finding, title = the finding, body = screenshot path + repro steps (page, viewport, URL).

## Workflow: `/visual-qa fix`

1. Read `.claude/visual-qa/latest-report.md` and `.claude/visual-qa/output/manifest.json`. If missing, tell the user to run `/visual-qa <url>` first.
2. For each ⚠/✗ finding, locate the responsible source (search views/templates/CSS/components for the matching text, class, or component name — standard code search, not part of this skill).
3. Propose a minimal, targeted fix (CSS/markup/JS) per finding. This is a normal code edit — apply **superpowers:systematic-debugging** / your usual editing discipline; this skill only supplies the QA loop, not a different editing standard.
4. Re-run `capture.js` scoped to just the affected page(s) (`--paths /affected-page`) and re-read the new screenshot to confirm the fix actually resolves it visually before claiming done.
5. Update the report line to ✓ only after visual re-verification. Do not mark fixed from reading the diff alone — a CSS fix that looks right can still fail to render correctly.
6. Leave commits to the user unless they've asked you to commit.

## Heuristic reference (from manifest.json)

| Field | Meaning |
|---|---|
| `missingAlt` | `<img>` with no `alt` attribute |
| `offscreenInteractive` | clickable element rendered fully outside the viewport at that width |
| `tinyTapTargets` | button/input/role=button under 44×44px, mobile-unfriendly |
| `emptyLinks` | `<a>` with no `href` or `href="#"` — dead link |
| `unlabeledInputs` | form field with no `<label>`, `aria-label`, or `placeholder` |
| `horizontalOverflow` | page scrolls horizontally at that viewport — near-certain sign of a fixed-width element breaking responsive layout |
| `consoleErrors` / `pageErrors` / `failedRequests` (4xx/5xx) | real runtime errors, always worth a report line |

These are mechanical and cheap — trust them without re-deriving. Vision review is for what they can't catch: actual overlap, visual hierarchy, whether something *looks* broken.

## Common mistakes

- **Treating every ⚠ candidate as confirmed without looking at the screenshot.** `tinyTapTargets` and `horizontalOverflow` are strong signals but the report line should describe what you *saw*, not just restate the heuristic name.
- **Clicking through forms/links manually to "test" them.** Don't drive the browser interactively for this — the capture script's toggle pass is intentionally narrow (nav/menu-style controls only) to avoid firing real form submissions or destructive actions. If deeper interaction testing is needed, say so explicitly and get confirmation before scripting it.
- **Re-running full-site crawl for a one-page fix check.** Use `--paths` to scope re-verification after a fix.
