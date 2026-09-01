#!/usr/bin/env node
/**
 * visual-qa capture script
 *
 * Crawls a running web app, screenshots every discovered page at three
 * viewports, runs cheap DOM heuristics (missing alt text, off-screen
 * interactive elements, horizontal overflow, tiny tap targets, unlabeled
 * inputs, dead links), and safely exercises nav/menu toggles to catch
 * "mobile nav broken" style bugs -- without ever clicking anything that
 * looks destructive (delete/logout/remove/submit-in-a-form).
 *
 * Usage:
 *   node capture.js <baseUrl> [--paths /,/about,/dashboard] [--out DIR]
 *                    [--max N] [--no-crawl]
 *
 * Output: <out>/manifest.json + <out>/*.png
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
];

const DESTRUCTIVE_RE = /delete|remove|logout|log out|sign out|signout|destroy|cancel account|unsubscribe/i;
const TOGGLE_SELECTOR = [
  '[aria-expanded]',
  '[class*="navbar-toggler"]',
  '[class*="hamburger"]',
  '[class*="menu-toggle"]',
  '[class*="menu-button"]',
  '[data-toggle]',
  '[data-bs-toggle]',
].join(', ');

function parseArgs(argv) {
  const args = { paths: null, out: 'visual-qa-output', max: 8, crawl: true };
  const baseUrl = argv[2];
  for (let i = 3; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--paths') args.paths = argv[++i].split(',').map((p) => p.trim());
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--max') args.max = parseInt(argv[++i], 10);
    else if (a === '--no-crawl') args.crawl = false;
  }
  return { baseUrl, ...args };
}

function slugify(p) {
  if (p === '/' || p === '') return 'home';
  return p.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'home';
}

async function discoverLinks(page, baseUrl) {
  const origin = new URL(baseUrl).origin;
  const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
  const found = new Set(['/']);
  for (const href of hrefs) {
    if (!href) continue;
    if (/^(mailto:|tel:|javascript:|#)/.test(href)) continue;
    if (DESTRUCTIVE_RE.test(href)) continue;
    try {
      const u = new URL(href, baseUrl);
      if (u.origin !== origin) continue;
      found.add(u.pathname);
    } catch {
      /* ignore unparsable hrefs */
    }
  }
  return Array.from(found);
}

async function runHeuristics(page) {
  return page.evaluate(() => {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };

    const missingAlt = Array.from(document.querySelectorAll('img'))
      .filter((img) => visible(img) && !img.hasAttribute('alt'))
      .map((img) => img.src.slice(0, 120));

    const interactive = Array.from(
      document.querySelectorAll('a, button, [role="button"], input, select, textarea')
    ).filter(visible);

    const offscreenInteractive = interactive
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right < 0 || r.left > viewportW || r.bottom < 0 || r.top > viewportH;
      })
      .map((el) => (el.textContent || el.outerHTML).trim().slice(0, 60));

    // Only flag real button-like controls, not ordinary inline text links --
    // those are conventionally short and are not a tap-target bug.
    const isButtonLike = (el) => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'button' || tag === 'select' || tag === 'textarea') return true;
      if (tag === 'input') return true;
      if (el.getAttribute('role') === 'button') return true;
      if (tag === 'a') return /\b(btn|button)\b/i.test(el.className || '');
      return false;
    };
    const tinyTapTargets = interactive
      .filter(isButtonLike)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44) &&
          r.top >= 0 && r.top < viewportH;
      })
      .map((el) => (el.textContent || el.outerHTML).trim().slice(0, 60));

    const emptyLinks = Array.from(document.querySelectorAll('a'))
      .filter((a) => visible(a) && (!a.getAttribute('href') || a.getAttribute('href') === '#'))
      .map((a) => (a.textContent || '').trim().slice(0, 60))
      .filter(Boolean);

    const unlabeledInputs = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter((el) => visible(el) && el.type !== 'hidden')
      .filter((el) => {
        const hasLabel = el.id && document.querySelector(`label[for="${el.id}"]`);
        return !hasLabel && !el.getAttribute('aria-label') && !el.getAttribute('placeholder');
      })
      .map((el) => el.outerHTML.slice(0, 80));

    const horizontalOverflow = document.documentElement.scrollWidth > viewportW + 5;

    return { missingAlt, offscreenInteractive, tinyTapTargets, emptyLinks, unlabeledInputs, horizontalOverflow };
  });
}

async function safeToggleInteractions(page, outDir, slug, viewportName) {
  const results = [];
  if (viewportName !== 'mobile') return results;
  const handles = await page.$$(TOGGLE_SELECTOR);
  let clicked = 0;
  for (const handle of handles) {
    if (clicked >= 3) break;
    try {
      const tag = await handle.evaluate((el) => el.tagName.toLowerCase());
      if (tag === 'a') continue; // never click links, they navigate
      const inForm = await handle.evaluate((el) => !!el.closest('form'));
      const type = await handle.evaluate((el) => (el.getAttribute('type') || '').toLowerCase());
      if (inForm && type !== 'button') continue; // could submit a form
      const label = await handle.evaluate((el) => (el.getAttribute('aria-label') || el.textContent || '').trim());
      if (DESTRUCTIVE_RE.test(label)) continue;
      const isVisible = await handle.isVisible();
      if (!isVisible) continue;

      await handle.click({ timeout: 2000 });
      await page.waitForTimeout(300);
      const file = `${slug}__${viewportName}__after-toggle-${clicked + 1}.png`;
      await page.screenshot({ path: path.join(outDir, file), fullPage: false });
      results.push({ label: label.slice(0, 60) || `toggle-${clicked + 1}`, screenshot: file });
      clicked++;
    } catch {
      // element became stale/detached/unclickable -- skip, not a bug in the target app
    }
  }
  return results;
}

async function main() {
  const { baseUrl, paths, out, max, crawl } = parseArgs(process.argv);
  if (!baseUrl) {
    console.error('Usage: node capture.js <baseUrl> [--paths /,/about] [--out DIR] [--max N] [--no-crawl]');
    process.exit(1);
  }
  const outDir = path.resolve(out);
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  const manifest = { baseUrl, generatedAt: null, viewports: VIEWPORTS.map((v) => v.name), pages: [] };

  // Discover pages using the first (desktop) context so relative links resolve correctly.
  let targetPaths = paths;
  if (!targetPaths) {
    const discoverCtx = await browser.newContext({ viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height } });
    const discoverPage = await discoverCtx.newPage();
    try {
      await discoverPage.goto(baseUrl, { waitUntil: 'networkidle', timeout: 20000 });
      targetPaths = crawl ? await discoverLinks(discoverPage, baseUrl) : ['/'];
    } catch (e) {
      console.error(`Failed to load ${baseUrl}: ${e.message}`);
      targetPaths = ['/'];
    }
    await discoverCtx.close();
  }
  targetPaths = targetPaths.slice(0, max);

  for (const p of targetPaths) {
    const slug = slugify(p);
    const pageEntry = { path: p, slug, viewports: {} };
    const url = new URL(p, baseUrl).toString();

    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      const failedRequests = [];
      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300)); });
      page.on('pageerror', (err) => pageErrors.push(String(err.message || err).slice(0, 300)));
      page.on('response', (res) => { if (res.status() >= 400) failedRequests.push({ url: res.url(), status: res.status() }); });

      const entry = { screenshot: null, consoleErrors, pageErrors, failedRequests, heuristics: null, afterInteraction: [], loadError: null };
      try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 20000 });
        await page.waitForTimeout(250);
        const file = `${slug}__${vp.name}.png`;
        await page.screenshot({ path: path.join(outDir, file), fullPage: true });
        entry.screenshot = file;
        entry.heuristics = await runHeuristics(page);
        entry.afterInteraction = await safeToggleInteractions(page, outDir, slug, vp.name);
      } catch (e) {
        entry.loadError = e.message.slice(0, 300);
      }
      pageEntry.viewports[vp.name] = entry;
      await ctx.close();
    }
    manifest.pages.push(pageEntry);
    console.log(`captured ${p}`);
  }

  await browser.close();
  manifest.generatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nDone. ${manifest.pages.length} page(s) x ${VIEWPORTS.length} viewports.`);
  console.log(`Manifest: ${path.join(outDir, 'manifest.json')}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
