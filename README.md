# @threespot/visual-regression

Playwright-based cross-browser visual regression testing for Threespot client sites.

Runs locally on demand — not in CI. Compares two live URLs (e.g. local vs. production, or staging vs. production). No reference screenshots are committed to the repo; the deployed site is the implicit baseline.

## Why Playwright

- **Cross-browser by default.** Chromium, Firefox, and WebKit (Safari's engine) run from one config — same matrix Threespot QAs against.
- **Same tool covers future E2E needs.** If functional tests are added later, no second tool to adopt.
- **Active development.** Microsoft is actively investing in Playwright.

See the architecture doc for the longer rationale (BackstopJS was considered and rejected).

## Package manager

This package is pinned to **Yarn 4** (via Corepack's `packageManager` field). Consumer sites are expected to use Yarn 4 as well. Enable Corepack once per machine:

```sh
corepack enable
```

After that, `yarn` resolves to the version pinned in each repo's `package.json`.

## Per-site setup

Install as a dev dependency:

```sh
yarn add --dev github:threespot/visual-regression#v0.1.0
```

Add scripts to the site's `package.json`. The package only reads URLs from `process.env` — it does not load a `.env` file — so the simplest way to get `yarn vrt:test` working out of the box is to bake both URLs into the script. Update the placeholders below to match your site's environments:

```json
{
  "scripts": {
    "vrt:test": "VRT_BASELINE_URL=https://fixme.org VRT_TEST_URL=http://fixme-site.lndo.site vrt test",
    "vrt:report": "vrt report"
  }
}
```

Either URL can still be overridden on the command line for one-off runs (see [Running tests](#running-tests) below).

Add the report directories to `.gitignore`:

```
visual-regression/playwright-report/
visual-regression/test-results/
```

Create `visual-regression/scenarios.js` — see `example/scenarios.js` in this package for a starting point:

```js
module.exports = [
  { label: 'Homepage', path: '/' },
  { label: 'Block Reference', path: '/block-reference/' },
  // 10–20 paths covering all templates and key components
];
```

Install the Playwright browsers once per machine:

```sh
yarn playwright install
```

## Running tests

With both URLs set in the `vrt:test` script, the everyday invocation is just:

```sh
yarn vrt:test
```

Override either URL on the command line for one-off comparisons:

```sh
# Staging review: swap the baseline for a multidev
VRT_BASELINE_URL=https://staging-fixme.pantheonsite.io yarn vrt:test

# Change verification: production vs. multidev (no local server needed)
VRT_BASELINE_URL=https://fixme.org \
VRT_TEST_URL=https://staging-fixme.pantheonsite.io \
yarn vrt:test
```

Both `VRT_BASELINE_URL` and `VRT_TEST_URL` are required. The recommended pattern is to bake them into `vrt:test` and override on the command line when needed.

### Narrowing scope

```sh
yarn vrt:test                                                  # full matrix
yarn vrt:test --browser=chrome                                 # only Chromium
yarn vrt:test --browser=firefox
yarn vrt:test --browser=safari                                 # WebKit
yarn vrt:test --browser=chrome,firefox                         # multiple browsers
yarn vrt:test --viewport=phone                                 # only mobile viewport
yarn vrt:test --scenario=Homepage                              # only one scenario
yarn vrt:test --browser=chrome --viewport=desktop --scenario=Homepage
```

Flags compose. Unknown values error with the list of valid options. (Yarn 4 forwards extra args to the script without the `--` separator npm requires.)

### Opening the report

```sh
yarn vrt:report
```

## Logged-in scenarios (storageState)

A scenario can run logged in by pointing `storageState` at a [Playwright storage-state file](https://playwright.dev/docs/auth). The runner adds the file's cookies to the browser before the page's first load. The path is resolved from the site's working directory. Only `cookies` is used; `origins` (localStorage) is ignored.

```js
module.exports = {
  // Optional: appended to the error when the file is missing, e.g. how to create it
  storageStateHint: 'Run: yarn auth:save',
  // Optional: a default for every scenario
  // storageState: '.auth/member.json',
  scenarios: [
    { label: 'Homepage', path: '/' },
    { label: 'Dashboard', path: '/dashboard/', storageState: '.auth/member.json' },
    // With a site-wide default, opt a scenario out:
    // { label: 'Homepage, logged out', path: '/', storageState: null },
  ],
};
```

The file must hold cookies for both hosts in a run: the baseline's and the test's. Cookies are scoped by domain, so one file can carry a cookie for each. Keep the file out of git; it holds a live session.

Each capture uses only the file's live cookies for that capture's host: expired cookies and cookies for other hosts are skipped. If none are left (the session expired, or the file has no cookie for that host), the scenario fails with `storageState file has no live cookie for <hostname>: <path>.`, followed by `storageStateHint`.

A missing or unreadable file fails that scenario with `storageState file not found: <path>.`, followed by `storageStateHint`.

## HTTP Basic Auth (Pantheon "Lock Icon" environments)

Most Pantheon environments are publicly accessible, but pre-production environments (dev, test, multidev) can be protected with Pantheon's [Security: Lock Environment](https://docs.pantheon.io/guides/secure-development/security-tool) feature, which puts the whole site behind HTTP Basic Auth. When that's enabled, every request — page loads, image requests, and the warm-up fetches the runner does at the start — needs to send an `Authorization: Basic …` header or it gets a 401 and the test fails.

The package supports this via environment variables. The feature is dormant unless both are set:

```sh
VRT_BASELINE_URL=https://fixme.org \
VRT_TEST_URL=https://staging-fixme.pantheonsite.io \
VRT_HTTP_USER=pantheon \
VRT_HTTP_PASS='the-shared-password' \
yarn vrt:test
```

When set, credentials are forwarded to both Playwright (via [`httpCredentials`](https://playwright.dev/docs/api/class-testoptions#test-options-http-credentials)) and the warm-up `fetch()` calls.

### Restricting auth to one environment

The common Pantheon case is "production is open, staging is locked." Sending the multidev password to production is harmless but feels wrong. Set `VRT_HTTP_ORIGIN` to restrict credentials to a single origin:

```sh
VRT_BASELINE_URL=https://fixme.org \
VRT_TEST_URL=https://staging-fixme.pantheonsite.io \
VRT_HTTP_USER=pantheon \
VRT_HTTP_PASS='the-shared-password' \
VRT_HTTP_ORIGIN=https://staging-fixme.pantheonsite.io \
yarn vrt:test
```

Credentials are only sent when the request URL's origin matches `VRT_HTTP_ORIGIN`. Production fetches go unauthenticated.

### Pantheon sandbox "Deterrence" warning

Pantheon shows a one-time interstitial ("This website is hosted in a sandbox environment…") on `*.pantheonsite.io` URLs before letting the user through. Clicking the button sets a `Deterrence-Bypass=1` cookie. Without it, the very first page load — i.e. every Playwright test — would screenshot the warning page instead of the real one.

The runner pre-seeds that cookie automatically on any URL whose hostname ends in `.pantheonsite.io`. No configuration needed; custom production domains are untouched.

### Stashing the credentials in `package.json`

Don't commit passwords to git. The pragmatic pattern: keep credentials in a per-developer `.env` file (gitignored) and source it before running, or put them in the shell's keychain integration. A second `vrt:test-locked` script with the env vars baked in is fine if the password isn't sensitive — but Pantheon's Lock Icon credentials usually are.

```jsonc
{
  "scripts": {
    "vrt:test": "VRT_BASELINE_URL=https://fixme.org VRT_TEST_URL=http://fixme-site.lndo.site vrt test"
    // For sites with the Pantheon Lock Icon enabled on the test environment,
    // pass credentials via env vars at the command line, e.g.:
    //
    //   VRT_HTTP_USER=pantheon VRT_HTTP_PASS=… yarn vrt:test
    //
    // Or use a wrapper script that reads from .env / 1Password / your keychain.
  }
}
```

Opens the HTML report from the last run. Failed scenarios show baseline, test, and diff images side by side as attachments.

## Standard viewports

| label    | width | height |
|----------|-------|--------|
| phone    | 375   | 812    |
| tablet   | 768   | 1024   |
| desktop  | 1440  | 900    |

Override in `scenarios.js` for unusual cases (kiosk displays, etc.).

## WordPress defaults

Applied automatically before every screenshot:

- Animations and transitions disabled
- WordPress admin bar hidden
- Wait for web fonts to load (`document.fonts.ready`)
- Lazy images (`loading="lazy"`) switched to eager, so images below the fold load before the screenshot
- Wait for all images to finish loading
- Layout-settling delay (500 ms)

Use `masks` (site-wide or per-scenario) for dynamic content that survives the defaults — relative timestamps, rotating quotes, random featured posts:

```js
module.exports = {
  masks: ['.relative-time', '.rotating-quote'],
  scenarios: [
    { label: 'Homepage', path: '/', masks: ['.featured-posts'] },
    { label: 'News Archive', path: '/news/' },
  ],
};
```

For setup steps such as dismissing a banner, use `beforeScreenshot`. To log in, use [`storageState`](#logged-in-scenarios-storagestate) instead:

```js
module.exports = {
  beforeScreenshot: async (page) => {
    await page.locator('.cookie-banner .dismiss').click().catch(() => {});
  },
  scenarios: [ /* ... */ ],
};
```

## When to run

Documented here so the tool actually gets used:

- After significant CSS or template changes
- Before merging branches that touch shared components
- Before deploying to staging for client review
- After updating any of the shared `@threespot/*` packages
- After WordPress core or major plugin updates
- After a deploy — verify production matches local expectations

## Caveats worth knowing

- **WebKit on Linux/macOS ≠ Safari proper.** Playwright bundles WebKit, the rendering engine; not Safari itself. Catches most Safari layout issues but real Safari QA still belongs in manual review.
- **Heights within 2px are compared, not failed.** Full-page captures of the same page can differ in height by a pixel from sub-pixel rounding (seen in Firefox). When the widths match and the heights differ by 2px or less, the shared area is compared. Larger differences still fail as a size mismatch.
- **Network warm-up adds time.** The package hits every URL once at the start of a run to wake sleeping Pantheon environments; subsequent requests are fast.
- **Content parity matters.** If local has fixtures and the baseline has client content, every page will diff. Pull live content via Terminus before testing, or use a dedicated multidev with stable test content.
- **Cross-browser cost.** 3 browsers × 3 viewports × 15 scenarios = 135 screenshots per run. Parallelized but slow. Use `--browser=chrome` during iteration; full matrix before deploys.

## Output

- `visual-regression/playwright-report/` — HTML report (gitignored)
- `visual-regression/test-results/` — per-test artifacts (gitignored)

## Configuration reference

### `scenarios.js`

Exports either an array of scenarios or an object:

```js
module.exports = {
  scenarios: [ /* required */ ],
  viewports: [ /* optional — overrides the standard three */ ],
  masks: [ /* optional — selectors masked on every scenario */ ],
  beforeScreenshot: async (page, { scenario, viewport }) => { /* optional */ },
  storageState: '.auth/member.json', // optional: default storage-state file for every scenario
  storageStateHint: 'Run: yarn auth:save', // optional: appended to storageState errors
};
```

Site-wide only: `storageStateHint` (a string appended to every `storageState` error, e.g. how to create the file). `storageState` can be set here as a default or per scenario.

Per-scenario fields:

| field              | type                                          | notes                                     |
|--------------------|-----------------------------------------------|-------------------------------------------|
| `label`            | string                                        | required, also the test name              |
| `path`             | string                                        | required, joined onto baseline + test URL |
| `masks`            | string[]                                      | selectors masked in addition to shared    |
| `beforeScreenshot` | `async (page, { scenario, viewport }) => {}`  | extra per-scenario setup                  |
| `storageState`     | path to a Playwright storage-state file, or `null` (scenario or site-wide) | log the scenario in (see "Logged-in scenarios") |
| `threshold`        | number                                        | pixelmatch threshold (default 0.1)        |
| `maxDiffPixelRatio`| number                                        | acceptable ratio of differing pixels (default 0.01) |

### Environment variables

| variable             | required        | purpose                                                                |
|----------------------|-----------------|------------------------------------------------------------------------|
| `VRT_BASELINE_URL`   | yes             | baseline environment URL                                               |
| `VRT_TEST_URL`       | yes             | environment under test                                                 |
| `VRT_VIEWPORTS`      | no (set by CLI) | comma-separated viewport filter                                        |
| `VRT_SCENARIOS`      | no (set by CLI) | comma-separated scenario label filter                                  |
| `VRT_HTTP_USER`      | no              | HTTP Basic Auth username (Pantheon "Lock Icon" environments)           |
| `VRT_HTTP_PASS`      | no              | HTTP Basic Auth password — required alongside `VRT_HTTP_USER`          |
| `VRT_HTTP_ORIGIN`    | no              | restrict auth to a single origin (e.g. only the multidev, not prod)    |
| `VRT_TIMEOUT`        | no              | per-test timeout in milliseconds (default 90000)                       |
