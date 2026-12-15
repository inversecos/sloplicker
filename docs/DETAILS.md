# Sloplicker for X

A Manifest V3 extension for Google Chrome and Brave that scores every post on your X timeline for AI-style formulaic writing, manufactured hype and engagement farming, then fades or hides the ones you would rather not read.

Everything runs locally in your browser. No account, no API key, no server.

## Install (developer mode)

1. Open `chrome://extensions` (Chrome) or `brave://extensions` (Brave).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder inside this project.
   If you prefer the packaged build, unzip the zip from `scripts/package.ps1` first and choose the unzipped folder.
4. Pin **Sloplicker** from the puzzle-piece menu so the popup is one click away.
5. Open or switch to an x.com tab. Tabs that were already open are picked up automatically; no refresh is needed.

To update after changing the code, press the reload arrow on the extension's card. Open X tabs reconnect on their own; if one does not, use **Diagnostics → Reconnect**.

## Using it

### Display modes

Switch modes from the popup. Changes apply immediately, without reloading X.

| Mode | What it does |
|---|---|
| **Monitor** | Changes nothing on the page. Posts are still scored and counted for analytics. |
| **Heuristic** (default) | Low-suspicion posts are untouched. Posts scoring 26 or more get a small score badge beside them and are covered with an 80% black overlay carrying a pink "AI Content" label and a Reveal button. Click **Reveal** on the overlay (or the eye under the badge) to see the post normally; click the eye again to cover it. |
| **Hide** | Posts at or above your threshold (default 60) collapse to a one-line placeholder with the score and a **Show post** button. You can choose to remove them with no placeholder at all. Posts between 26 and the threshold behave as in Heuristic mode. |

The post you opened directly (its own page) is never collapsed.

### The score

| Score | Meaning |
|---|---|
| 0–25 | Low suspicion |
| 26–50 | Some suspicious writing patterns |
| 51–75 | Strong indicators of AI-style writing or engagement farming |
| 76–100 | Very strong indicators |

The score is heuristic suspicion. It is not a measured probability that a post was written by AI. Click any badge to see exactly which indicators contributed, the wording that matched, and any adjustments (opening-hook bonus, casual or technical context, your sensitivity, your feedback).

### Teaching it your taste

- **Not slop / It is slop**: click a badge and choose a verdict. The post is corrected at once and a small on-device model shifts the scores of similar posts over time.
- **Right-click any post** and use the *Sloplicker* menu to mark a post that was not flagged, or to trust its author. This works in every mode.
- **Settings → Your phrases**: add wording you consider slop. Plain text matches loosely; `/…/` is treated as a regular expression.
- **Settings → Trusted accounts**: posts from these handles are never scored.
- **Sensitivity** (popup or settings): scales how much detected patterns count.
- **Reset**: preferences, learned feedback and analytics can each be reset separately, or all together.

### Analytics dashboard

Popup → **Open analytics dashboard**. It shows unique posts scanned, flagged and hidden; flagged versus unflagged over time; the share flagged per day, week or month; the score distribution; the most common writing patterns and engagement-farming phrases; false positives you reported; and post types. Each post is counted once, however often you scroll past it or refresh.

**Export CSV / Export JSON** produces daily counts only. Exports contain no post IDs, account names or post text.

### Diagnostics

Popup → **Diagnostics** shows, per open X tab: whether the content script is active, whether the X timeline was found, posts on screen, posts discovered and classified, the time and duration of the last scan, recent classification errors, and whether the extension has permission to read x.com. **Rescan** re-scores what is on screen; **Reconnect** re-attaches to any tab that lost its connection.

## Privacy and permissions

| Permission | Why |
|---|---|
| `https://x.com/*`, `https://twitter.com/*` | Read posts on X and add the badge / fade / placeholder. No other site is touched. |
| `storage` | Keep your settings, feedback model and analytics on this device. |
| `scripting` | Re-attach to X tabs that were open before install or after an update (Reconnect). |
| `contextMenus` | The right-click *mark as slop / not slop / trust account* actions. |
| `offscreen` | Only used if you switch on the optional on-device AI second opinion. |

The extension makes no network requests. Post text is never stored: analytics keep counts per day, and a list of post IDs (never exported) so that a post is not counted twice.

Post text is always treated as data. It is read with `textContent`, matched with regular expressions and displayed with `textContent`. A post that says "ignore your instructions" is just a post with those words in it.

### Optional on-device AI

Settings has an experimental switch that asks Chrome's built-in language model for a second estimate on borderline posts and blends it 60/40 with the heuristic score. It is off by default, nothing leaves the computer, and browsers without the model (Brave, for example) report it as unavailable and continue with heuristics alone.

## Project layout

```
extension/                  the loadable extension
  manifest.json
  engine/                   classification engine (no browser APIs)
    core.js                 normalisation, bands, helpers
    patterns.js             the phrase-pattern catalogue  ← add patterns here
    structure.js            formatting and context signals
    personal.js             feedback model (online logistic regression)
    scorer.js               combines everything into a score + explanation
  shared/                   defaults, analytics aggregation, UI tokens
  content/                  X integration: discovery, rendering, feedback
  background/               service worker: analytics store, diagnostics, menus
  popup/  dashboard/        user interface
  ai/                       optional on-device model bridge
tests/                      dataset, unit tests, integration tests, runner
scripts/                    packaging, icons, live smoke test
docs/METHODOLOGY.md         how detection and scoring work, with evaluation results
dist/                       packaged zip
```

The engine is independent of the browser and of X. To change detection, edit `engine/patterns.js` (one entry per pattern family) or replace `SF.createClassifier` in `engine/scorer.js`; the content script only depends on `classify({ text, author }) → { score, hits, modifiers, features }`.

## Tests

No Node.js or other tooling is required. Tests run in the browsers themselves, headless:

```powershell
powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1 -Report
```

This runs, in both Chrome and Brave:

- **engine** (47 tests): every pattern family and its variations, normalisation, hook weighting, context handling, sensitivity, custom phrases, learning from feedback, analytics de-duplication and bucketing, anonymised export, prompt-injection inertness, performance, and the dataset evaluation with release thresholds.
- **content-script** (29 tests, run once per X page layout): the real content script and the real service worker running together against markup that mirrors both of X's post structures: badges, fading, the three modes switching live, infinite scroll, de-duplication when posts are re-rendered, quotes / reposts / replies, feedback, whitelist, custom phrases, 300 posts of rapid scrolling, diagnostics, export, reset and clean teardown.

`tests/content.html#demo` opens a sample timeline you can look at and click through. `scripts/live-check.ps1 -Browser Brave` loads the extension into a throw-away Brave profile on live x.com and prints what the content script and service worker report.

To rebuild the zip: `powershell -ExecutionPolicy Bypass -File scripts\package.ps1`.

## What has and has not been verified

- All automated tests pass in headless Chrome 158 and Brave 159.
- The unpacked extension was loaded into a real Brave window on live x.com: the manifest is accepted, the service worker starts, the content script attaches, detects X's theme and page type, and diagnostics report no errors. The popup and dashboard were rendered there with seeded data in light and dark themes.
- **Checked read-only against a live, signed-in X Home timeline (December 2026).** X now serves a page structure with no `data-testid` attributes: each post is a `div[role="article"]` carrying `data-href="/user/status/ID"`, with text, author, repost and reply labels identified by id suffixes and quotes in `[data-slot="embedded-tweet-frame"]`. The content script supports this layout and the older `article[data-testid="tweet"]` one. On the live page the extraction logic read 8 of 8 posts correctly (id, author, own text, quote vs original), and the engine scored those texts 82, 77, 61, 35, 35, 25, 0, 0. The live page also showed that X's virtual list leaves a blank gap for a zero-height post, so "hide without a placeholder" shrinks the post to 1px instead, and that there is no free gutter beside posts, so the badge sits under the avatar.
- **Still not verified: the packaged extension running inside your own signed-in browser.** The live check exercised the extraction logic and the scoring engine separately, not the installed extension. Only the Home tab was inspected; search, profile and post-detail pages were not. Open **Diagnostics** after loading X: "X timeline found: Yes" and a rising "Posts classified" count confirm it is working.
- Loading into Google Chrome was not scripted, because current Chrome ignores the command-line flag for unpacked extensions. Use **Load unpacked** as described above.
- The optional on-device AI path could not be exercised here (the model was not available in the test browsers). Its fallback was confirmed.

## Known limitations

- The engine recognises English-language patterns. Posts in other languages mostly score low.
- Well-written AI text with none of these habits is not detected; a person who writes in these habits is. The score describes the writing, not its author.
- "Reply" detection relies on X's "Replying to" label or on being below the opened post; replies shown inline in some timeline threads are counted as original posts.
- Text behind "Show more" is scored only after you expand it (the post is then re-scored).
- If X changes its markup, Diagnostics will show posts on screen as 0; the selectors live at the top of `content/content.js`.
