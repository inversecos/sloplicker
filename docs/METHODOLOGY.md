# Detection methodology

Sloplicker estimates how strongly a post resembles formulaic AI-style writing or engagement farming. It does not try to prove who or what wrote a post. The output is a 0–100 **heuristic suspicion score** with a list of the indicators behind it.

## 1. Pipeline

```
post text ─► normalise ─► phrase patterns ─┐
                       ─► structure signals ├─► raw points ─► context adjustments
                       ─► your phrases     ─┘        │
                                                     ▼
                              sensitivity × ─► + personal model ─► squash to 0–100
                                                     │
                              (optional) blend with on-device AI estimate
                                                     │
                              (optional) your explicit verdict on this post
```

Only the post's own text is scored. A quoted post inside it is excluded, and a repost is scored once under the original post's ID.

## 2. Normalisation

Before matching, text is Unicode-normalised (NFKC, which also folds bold/italic "styled" letters to plain ones), curly quotes are straightened, zero-width characters are removed, spacing is collapsed and the text is lower-cased. Line breaks are kept because several signals are line- or sentence-scoped. Posts are capped at 4,000 characters.

## 3. Phrase patterns

`engine/patterns.js` holds 47 pattern **families** in four categories. Each family is a tolerant regular expression, not an exact string: apostrophes are optional (`dont`, `don't`), intensifiers and censored swearing are allowed between words (`this is f*cking insane`, `that is genuinely wild`), British and American spellings both match, and many phrasings of the same device are grouped.

| Category | Examples of families | Typical weight |
|---|---|---|
| Manufactured excitement | "this is insane / crazy / wild", "holy shit", "this changes everything", "we're not ready for what's coming", "BREAKING:", "X is dead" | 7–16 |
| Manufactured exclusivity | "nobody is talking about this", "most people don't realise", "let that sink in", "read that again", "what they don't tell you", "the uncomfortable truth", "stop scrolling" | 8–18 |
| Formulaic writing | "It's not X. It's Y." and five related contrast forms, "the real question isn't…", "here's where it gets interesting", self-answered questions ("And the best part?"), "we're witnessing a fundamental shift", "here's the thing", stock AI vocabulary ("delve", "tapestry", "ever-evolving"), staccato triads, generic closing lines, generic-praise replies | 5–16 |
| Engagement farming | "I spent 100 hours… so you don't have to", numbered-list bait, "bookmark this", "before it gets deleted", thread bait, follow / repost / comment / DM calls to action, money and freebie bait, curiosity gaps, fear of falling behind, artificial urgency, exaggerated claims, "Thoughts?" closers | 8–16 |

Rules applied to matches:

- **Repeats.** Most families count once. A few (contrast formulas, self-answered questions, calls to action) count repeats at +50% each up to a cap, because repetition is itself the tell.
- **Opening hook.** A match from the excitement, exclusivity or farming categories that falls inside the opening sentence is multiplied by 1.5.
- **Position-limited families.** Generic conclusions and reply-bait closers only count near the end; headline openers only at the start.
- **Mention versus use.** A phrase that appears directly inside quotation marks counts at 40%, since it is usually being discussed.
- **Overlap.** If two families in the same category match the same words, only the stronger is kept.

## 4. Structure signals

`engine/structure.js` looks at shape rather than wording: one-sentence-per-line formatting with blank lines between, a short hook line standing alone, repeated rhetorical questions, emoji or arrow bullet lists, hype emoji, shouting, and heavy em-dash use. These are **weak signals**: on their own they count at 40% of their weight, and at full weight only when at least one phrase pattern has also fired. Plenty of people use line breaks.

## 5. Context adjustments

These exist so that a person who happens to use a trigger phrase is not treated as slop.

| Adjustment | Condition | Effect |
|---|---|---|
| Several families | Phrase hits from 2+ of the four categories | +6 points per extra category |
| Short reaction | Only excitement hits, at most two, in a post of 16 words or fewer | −65% |
| Single pattern | Exactly one phrase hit in a post of 45 words or fewer | −40% |
| Casual register | Slang ("lol", "tbh", "ngl"…), mostly lower-case sentence starts | −15% per signal, up to −45% |
| Technical substance | Code, flags, version numbers, units, technical terms, links to code or papers | −4 points per signal, up to −12 |

So "holy shit the eclipse was unreal" scores in single figures, while the same opener followed by "this changes everything" and a list of ten tools does not.

## 6. From points to a score

```
score = round( 100 × (1 − e^(−points / 42)) )
```

The curve saturates: the first indicators move the score a lot, later ones progressively less, and it can never exceed 100. Roughly, 13 points ≈ 26 (the flag threshold), 30 points ≈ 51, 60 points ≈ 76.

**Sensitivity** (0–100, default 50) multiplies the points by 0.5× to 1.5× before the curve.

## 7. Personalisation

`engine/personal.js` is a small online logistic-regression model, trained only by your own verdicts and stored only in your browser.

- Features of a post: which indicators fired, up to 40 content words, and the author's handle.
- Each "It is slop" or "Not slop" verdict performs one gradient step.
- When scoring, the model's output is converted to a bounded adjustment of at most ±40 points, added before the curve.

Effects: reporting a false positive lowers similar posts a little, and repeated reports lower them further; marking posts from one account or on one theme as slop gradually raises others like them. The adjustment is shown in every explanation as "Learned from your feedback". A verdict on a specific post also overrides that post's score directly (≥ 90 for slop, ≤ 10 for not slop). Custom phrases and trusted accounts are applied exactly as written and are not learned.

## 8. Optional on-device AI estimate

Off by default. When enabled and available, posts scoring 15–80 with at least 60 characters are also sent to the browser's built-in language model, running locally. The final score is `0.6 × heuristic + 0.4 × AI`. The post is passed as quoted data, the reply is constrained to a single integer, and only that integer is read. Where the model is unavailable the extension uses heuristics alone.

## 9. Evaluation

`tests/dataset.js` contains 125 labelled posts written for this project: 59 that should be flagged (AI-style hype, formulaic writing, generic reply-bots, engagement farming) and 66 that should not (casual posts, technical posts, genuine reactions and news, opinion and discussion). The human set deliberately includes hard cases, such as real people using "holy shit", "this is actually crazy", "nobody is talking about…" and "the real problem is…".

Results at default sensitivity (identical in Chrome 158 and Brave 159):

| Threshold | Recall (slop caught) | False-positive rate | Precision |
|---|---|---|---|
| ≥ 26 (flag, badge + fade) | 100% (59/59) | 3.0% (2/66) | 96.7% |
| ≥ 40 | 93.2% | 0% | 100% |
| ≥ 51 | 83.1% | 0% | 100% |
| ≥ 60 (default hide threshold) | 76.3% | 0% | 100% |
| ≥ 76 | 35.6% | 0% | 100% |

Mean score by kind: farming 76, AI-style hype 70, formulaic 65, reply-bot 44, opinion 11, genuine reactions 8, casual 7, technical 3.

The two remaining false positives both score 32 (light fade, never hidden):

- "Nobody is talking about the bus cuts in the county budget…" A sincere use of a phrase that is slop nearly everywhere else.
- "Let that sink in is the worst phrase on this website…" A post about the phrase, without quotation marks.

Both are left in the dataset as known limits of a pattern-based approach.

Changes made because of the evaluation: a discount for a single pattern in a short post; a discount for quoted phrases; de-duplication of overlapping matches (a reading-list post was being counted as both "effort flex" and "numbered list"); "X is dead" no longer restricted to the opening line (a missed consulting-is-dead post); extra variants for "ready for what comes next", "the top 1%" and "nobody tells you".

### Thresholds chosen

- **Flag at 26**: catches everything in the slop set while keeping false positives to mild, low-scoring cases that are only lightly faded and easy to restore.
- **Hide at 60 by default**: no human post in the dataset reaches it, and about three quarters of the slop set does. Hiding is the more intrusive action, so it gets the stricter bar.

The test suite fails if a change pushes recall at the flag threshold below 90%, the false-positive rate above 6%, or lets any human post reach the hide threshold.

### How far to trust these numbers

The dataset is small, synthetic, in English, and was written by the same process that wrote the rules, so these figures are optimistic. Expect lower recall on a real timeline, where slop is more varied than any list of examples, and expect some false positives on people who genuinely write in this style. That is what the sensitivity control, the false-positive button and the personal model are for. Adding real examples you have judged to `tests/dataset.js` is the most useful way to improve the engine.

## 10. Performance

Classification averages about 0.03 ms per post and is cached per post. The content script batches DOM changes into one scan at most every 120 ms; a scan of a full timeline window takes well under a millisecond once posts are cached. Analytics are sent to the service worker in one-second batches.

## 11. Extending the engine

- **New phrase family**: add one `add(id, category, weight, label, regex, options)` line to `engine/patterns.js`, add its variations to `tests/engine.test.js`, and run the tests.
- **New structural or context signal**: add it in `engine/structure.js`; anything it returns in `hits` is scored and explained automatically.
- **A different classifier**: anything exposing `classify({ text, author }) → { score, band, hits, modifiers, features }` can replace `SF.createClassifier`. The content script, analytics and UI need no changes.
