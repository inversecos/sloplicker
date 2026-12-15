/* Sloplicker — engine/patterns.js
 * The phrase-pattern catalogue. Each entry is a *family* of phrasings written
 * as a tolerant regular expression (optional apostrophes, intensifiers,
 * spelling variants) rather than an exact string.
 *
 * Fields:
 *   id     stable identifier (also the analytics key)
 *   cat    excitement | exclusivity | formulaic | farming
 *   w      base weight in raw points
 *   label  human-readable explanation shown to the user
 *   re     global RegExp, run against normalised (lower-case) text
 *   max    how many repeats count (default 1)
 *   linear repeats add the full weight each (default: +50% each)
 *   raw    run against the original-case text instead
 *   zone   'hook' = only counts in the opening, 'tail' = only in the ending
 *   hook   false = never receives the opening-hook bonus
 *   amp    true = weak signal; discounted unless a stronger phrase also fires
 *
 * To extend the engine, append to SF.PATTERNS — nothing else needs to change.
 */
(function (root) {
  'use strict';
  const SF = (root.SF = root.SF || {});

  // Intensifiers that can sit between "this is" and "insane", incl. censored swearing.
  const INT = "(?:actually|literally|absolutely|genuinely|legitimately|legit|completely|totally|truly|really|so|just|straight up|kind of|kinda|beyond|pure|f\\S{0,6}ing|f\\S{0,3}kin'?|freaking|friggin'?|effing|bloody)";
  const r = (src, flags) => new RegExp(src, flags || 'gu');

  const P = [];
  const add = (id, cat, w, label, re, opts) => P.push(Object.assign({ id, cat, w, label, re }, opts || {}));

  /* ───────────── Manufactured excitement ───────────── */
  add('ex.insane', 'excitement', 12, 'Manufactured excitement ("this is insane/crazy/wild")',
    r("\\b(?:this|that|it|what|which)(?:'?s| is| was| looks| feels| seems)(?: " + INT + ")* (?:insane|crazy|wild|nuts|unreal|bonkers|mind[- ]?blowing|unbelievable|huge|massive|scary good|terrifying|nuts)\\b"));
  add('ex.holy', 'excitement', 10, 'Exclamatory opener ("holy shit", "I\'m speechless")',
    r("\\bholy (?:shit|sh[*!1]t|crap|moly|cow|smokes|hell|f\\S{0,6})|\\bomfg\\b|\\bwhat the (?:actual )?f\\S{0,5}|\\bi(?:'?m| am) (?:speechless|shook|shaking|losing my mind|not ok(?:ay)?)\\b|\\bmy jaw (?:dropped|is on the floor|just dropped|hit the floor)\\b|\\bjaw[- ]dropping\\b|\\bi can'?t believe (?:this|what i|how)\\b"));
  add('ex.changes', 'excitement', 15, 'Grand claim ("this changes everything")',
    r("\\b(?:chang(?:es|ed|ing)|will change|going to change|about to change|gonna change) (?:absolutely |literally )?(?:everything|the game|it all|the world)\\b|\\bgame[- ]?changer\\b|\\bnothing will (?:ever )?be the same\\b|\\bwill never be the same\\b"));
  add('ex.notready', 'excitement', 16, 'Vague foreboding ("we\'re not ready for what\'s coming")',
    r("(?:\\bnot|n'?t|\\bnobody is|\\bno one is|\\bnobody'?s|\\bno one'?s|\\bnone of us (?:is|are)) (?:even |remotely )?(?:ready|prepared) for (?:this|that|it|what(?:'?s| is| comes| happens)? (?:coming|next|about to|happening|ahead))\\b"));
  add('ex.breaking', 'excitement', 10, 'Headline-style opener ("BREAKING:", "HUGE:")',
    r("^\\W{0,4}(?:breaking|just in|huge|big|massive|insane|wild|crazy|wow)(?: news)?\\s*[:!\\u{1F6A8}]"), { zone: 'hook' });
  add('ex.dead', 'excitement', 7, 'Declaring something dead or over',
    r("\\b(?:rip|r\\.i\\.p\\.?) [a-z@][\\w.]+|\\b(?:is|are) (?:officially |now |basically |about to be )?(?:dead|over|cooked|finished|obsolete)(?:[.!\\n]|$)"));
  add('ex.justdropped', 'excitement', 5, '"X just dropped / killed / ended Y" framing',
    r("\\bjust (?:dropped|killed|ended|destroyed|broke the internet|changed the game|went nuclear|declared war)\\b"), { amp: true });

  add('fa.authority', 'farming', 12, 'Borrowed-authority quote bait ("an engineer at X puts it bluntly")',
    r("\\b(?:an?|the|this|one) (?:[a-z0-9.&'-]+ ){0,4}(?:engineer|developer|researcher|scientist|professor|founder|ceo|cto|insider|employee|exec(?:utive)?|investor|billionaire|vc|economist|whistleblower)s?(?: puts? it bluntly| (?:just |finally )(?:said|revealed|admitted|explained|leaked|confirmed|exposed|broke down|shared)| said the quiet part|:\\s*\\n)|\\b(?:said|saying|says) the quiet part out ?loud\\b"));

  add('fa.gains', 'farming', 16, 'Overnight-gains bait ("I gave it $85. By 7am it was $4,276")',
    r("\\b(?:turned|flipped|grew) \\$[\\d,.]+k? into \\$[\\d,.]+k?|\\b(?:gave|handed|funded|loaded|started (?:it )?with|put) (?:[a-z0-9 ]{0,24} )?\\$[\\d,.]+k?[^$]{0,80}?\\b(?:it was|it'?s|it hit|it had|it made|i had|was at|now at|sitting at|turned into|woke up to) \\$[\\d,.]+k?|\\bwoke up to \\$[\\d,.]+k?|\\b\\d+ wins?[.,] \\d+ loss(?:es)?\\b|\\b(?:zero|no|0) (?:clicks|effort|work|input|coding|experience) (?:from me|needed|required|on my end)\\b|\\bon (?:full )?autopilot\\b|\\bwhile (?:i|you) (?:slept|sleep|was asleep|were asleep)\\b"));
  add('xc.whynot', 'exclusivity', 16, '"Why isn\'t everyone doing this?" framing',
    r("\\b(?:don'?t|do not|can'?t|cannot) (?:understand|believe|get|see) why (?:everyone|everybody|more people|people|no ?one|nobody) (?:isn'?t|aren'?t|is not|are not|is|are)\\b|\\bwhy (?:isn'?t|aren'?t) (?:everyone|everybody|more people) (?:doing|using|talking|building|trying|on)\\b|\\bwhy (?:everyone|everybody) isn'?t (?:doing|using|talking)\\b"));
  add('fm.honest', 'formulaic', 9, 'Staged-candour beat ("That\'s the honest part.")',
    r("\\bthat'?s the (?:honest|scary|crazy|wild|real|interesting|important|hard|ugly|beautiful|whole|best|worst|fun) (?:part|truth|bit)\\b|\\b(?:here'?s|this is) the (?:honest|uncomfortable|brutal|hard|ugly) (?:part|truth)\\b|\\bi went to bed expecting\\b"));

  add('ex.opener', 'excitement', 14, 'Stand-alone hype opener ("This is f*cking insane." / "HOLY FCK")',
    r("^\\W{0,6}(?:(?:this|that|it) is (?:[a-z*]+ ){0,2}(?:insane|wild|crazy|nuts|huge|unreal)|holy [a-z*!]{2,8}(?:,? this is (?:[a-z*]+ ){0,2}(?:insane|wild|crazy|nuts))?|i can(?:'?t|not) believe [^.!\\n]{3,60})(?:[.!…]+(?: |\\n)|\\n)"));
  add('fa.quotecard', 'farming', 12, 'Quote-card template (name and title, colon, then a quote)',
    r("^[^\\n]{0,220}(?:engineer|developer|researcher|scientist|professor|founder|ceo|cto|insider|contractor|employee|conference[^\\n]{0,20}|\\bat [a-z0-9 ]{2,20}|[a-z]+ [a-z]+)\\s?:\\s*\\n\\s*\\n?\\s*\""));
  add('fa.talk', 'farming', 14, 'Talk-summary bait ("In 38 minutes, he breaks down…")',
    r("\\bin (?:just |this |only |under )?(?:free )?\\d+[- ]?(?:minutes?|mins?|hours?|hrs?)(?:[- ](?:talk|workshop|lecture|video|interview|session|masterclass|keynote))?,? (?:s?he|they|the (?:man|woman|guy)[^,.\\n]{0,40})(?: [a-z]+)? (?:breaks? down|reveals?|shows?|explains?|walks? through|teaches|lays? out|covers?)\\b"));
  add('fa.readbelow', 'farming', 12, 'Funnel to a linked article ("then read the guide below ↓")',
    r("\\b(?:read|watch|grab|copy|steal|get|see|find) (?:the |it |this |how |my |our )[^.\\n]{0,70}(?:below|[↓👇⬇])|\\b(?:article|guide|prompt|thread|link|video|breakdown)s? (?:is |are )?below\\b|\\bbelow ?[↓👇⬇]|[↓👇⬇]\\s*$|\\bsave this,? (?:then|and)\\b|\\bbookmark (?:it|and)\\b|\\bswipe (?:right|left|through)\\b|\\b(?:drop|paste|copy|send|feed) (?:this|the|that|last) (?:prompt|article link|link|article|photo|image|screenshot)[^.\\n]{0,30}(?:into|to) (?:the chat|chatgpt|claude|gpt|your ai|your agent|grok)\\b"));
  add('fa.course', 'farming', 14, 'Course comparison ("most $3,000 bootcamps teach less than this")',
    r("\\$[\\d,.]+k? (?:[a-z]+ ){0,2}(?:courses?|bootcamps?|programs?|masterclass(?:es)?|degrees?|mbas?|cohorts?)\\b[^.\\n]{0,50}?(?:don'?t|doesn'?t|teach(?:es)? less|won'?t|can'?t|never|cover less)\\b|\\brealized i was (?:only )?using (?:roughly |about |only |maybe )?\\d+ ?%"));
  add('fa.dontread', 'farming', 13, 'Reverse-psychology bait ("do not send this to your AI")',
    r("\\b(?:do not|don'?t|never) (?:send|show|read|try|open|use|touch|run|give) (?:this|[^.\\n]{0,40} (?:again )?without this)\\b|\\bfor the love of god\\b|\\b(?:don'?t|do not) (?:comfort|sugarcoat|flatter)[^.\\n]{0,40}(?:just|only) tell me\\b"));
  add('xc.fewdo', 'exclusivity', 12, '"Almost nobody does this" framing',
    r("\\balmost (?:everyone|everybody|nobody|no ?one) (?:[a-z]+s|[a-z]+)\\b|\\bonly \\d{1,2} ?% (?:of [a-z]+ )?(?:build|know|use|do|understand|get|realize|realise)\\b|\\bmost people (?:skip|miss|use|try|still|never|just|think|keep)\\b|\\bthat'?s the part (?:most|nobody|no one|everyone)\\b|\\banyone can [^.\\n]{3,40}\\. (?:almost )?(?:nobody|no one|few)\\b|\\bthe (?:age|era) of [a-z ]{2,30} is (?:really |finally |officially |already )?here\\b"));

  /* ───────────── Manufactured exclusivity ───────────── */
  add('xc.nobody', 'exclusivity', 18, 'Manufactured exclusivity ("nobody is talking about this")',
    r("\\b(?:no ?one|nobody|not enough people|hardly anyone|almost no ?one|few people|why is no ?one|why is nobody|why (?:isn'?t|aren'?t) (?:anyone|more people|people))(?:'?s| is| are)?(?: (?:really|actually|even))? (?:talking|speaking|posting|tweeting|paying attention|discussing)(?: (?:about|to))?\\b"));
  add('xc.mostpeople', 'exclusivity', 13, '"Most people don\'t realise…" framing',
    r("\\b(?:most|99 ?% of|9\\d ?% of|the majority of|the average) (?:people|folks|founders|developers|devs|creators|marketers|investors|traders|men|women|students|engineers|users|teams|companies|person|of you|of us)(?: (?:still|just|simply|will|completely))? (?:don'?t|do not|doesn'?t|won'?t|will never|never|have no idea|has no idea|have no clue|fail to|aren'?t|are not|miss|overlook|ignore|get (?:this|it) wrong|sleep on|underestimate)\\b|\\bwhat most (?:people|\\w+) (?:miss|don'?t|get wrong|overlook)\\b|\\bthe top (?:1|0\\.1|0\\.01) ?%|\\b99(?:\\.9+)? ?% of (?:people|folks|founders|developers|devs|creators|marketers|investors|traders|users|teams|companies)\\b"));
  add('xc.sinkin', 'exclusivity', 18, '"Let that sink in."',
    r("\\blet (?:that|this|it) (?:really |truly |just )?(?:sink in|marinate|land)\\b"));
  add('xc.readagain', 'exclusivity', 18, '"Read that again."',
    r("\\b(?:read|say) (?:that|this|it) (?:again|twice|one more time|back|slowly|out loud)\\b|\\bread that (?:last )?(?:line|sentence|part) again\\b"));
  add('xc.theydont', 'exclusivity', 14, '"What they don\'t tell you" framing',
    r("\\b(?:what|things|something|the thing|the secret|the truth|secrets?) (?:they|nobody|no one|school|schools|college|gurus?|experts?|the media|your boss) (?:don'?t|doesn'?t|won'?t|will not|never|didn'?t) (?:want you to |want to )?(?:tell|teach|know|show|told|taught|share|say|admit|mention)s?\\b|\\b(?:nobody|no one) (?:tells|told|warns|warned|teaches|taught|prepares|prepared) you\\b"));
  add('xc.truth', 'exclusivity', 11, 'Promised hidden truth ("the uncomfortable truth")',
    r("\\b(?:the|a|an|one|some) (?:hidden|dirty|little[- ]known|uncomfortable|brutal|harsh|hard|ugly|inconvenient) (?:secret|truth|reality|fact)s?\\b|\\bhard pill to swallow\\b|\\bbest[- ]kept secret\\b"));
  add('xc.hottake', 'exclusivity', 5, '"Unpopular opinion / hot take" opener',
    r("\\bunpopular opinion\\b|\\bhot take\\b|\\bcontroversial (?:take|opinion)\\b"), { amp: true });
  add('xc.stop', 'exclusivity', 12, 'Attention command ("stop scrolling", "you\'re doing it wrong")',
    r("\\bstop scrolling\\b|\\bthis (?:will|might|could|may) be the most important (?:thread|post|thing)\\b|\\byou(?:'?re| are) (?:probably |still |all )?(?:doing|using|thinking about) (?:it|this|[a-z]+) (?:all |completely )?wrong\\b|\\bpay attention[.!:]"));
  add('xc.think', 'exclusivity', 8, '"Think about that."',
    r("(?:^|[.!?\\n]\\s*)think about (?:that|it|this)(?: for a (?:second|moment|minute|sec))?(?:[.!\\n]|$)"));

  /* ───────────── Formulaic AI-style writing ───────────── */
  add('fm.contrast', 'formulaic', 15, 'Contrast formula ("It\'s not X. It\'s Y.")',
    r(
      // "it's not X. it's Y" / "this isn't X — it's Y"
      "(?:\\b(?:is|are|was|were|it'?s|that'?s|this is|they'?re|we'?re|he'?s|she'?s) not|\\b(?:is|are|was|were)n'?t) (?:just |only |about |really |merely |simply |even |a |an |the )*[^.!?\\n]{2,70}?(?:[.!;,]|\\s[\\u2014\\u2013-]|\\u2014|\\u2013)\\s*(?:it|this|that|they|he|she)(?:'?s| is|'?re| are| was| were) (?!not\\b)" +
      // "X isn't the problem. Y is."
      "|\\b(?:isn'?t|is not|aren'?t|are not|wasn'?t|was never|is never) (?:the|your|a|an|about) [^.!?\\n]{2,50}[.!]\\s+[^.!?\\n]{2,50} (?:is|are|was)(?:[.!\\n]|$)" +
      // "not because X. because Y"
      "|\\bnot because [^.!?\\n]{2,60}[.,;\\u2014\\u2013-]+\\s*(?:but )?because\\b" +
      // "less about X, more about Y" / "stop X. start Y."
      "|\\b(?:less about|isn'?t about|not about) [^.!?\\n]{2,50}[.,;\\u2014\\u2013-]+\\s*(?:and )?(?:more about|it'?s about|but about|about)\\b" +
      "|\\bstop [^.!?\\n]{2,40}[.!]\\s*start [a-z]+" +
      // "X won't replace you. Y will."
      "|\\b(?:won'?t|will not|didn'?t|doesn'?t|don'?t) [^.!?\\n]{2,50}[.!]\\s+[^.!?\\n]{2,50} (?:will|did|does|do)(?:[.!\\n]|$)"
    ), { max: 3 });
  add('fm.notjust', 'formulaic', 7, '"Not just X, but Y" construction',
    r("\\bnot (?:just|only|merely) [^.!?\\n]{2,60}?(?:,|\\u2014|\\u2013| -)? but\\b"), { amp: true });
  add('fm.realquestion', 'formulaic', 14, 'Reframing device ("the real question isn\'t…")',
    r("\\bthe (?:real|actual|bigger|true|only|important|right|deeper|more interesting|uncomfortable) (?:question|problem|issue|story|lesson|takeaway|secret|winner|opportunity|risk|moat|shift|unlock|bottleneck|danger|threat|game|value|magic|work|challenge|skill|answer)s? (?:here )?(?:isn'?t|is not|is|was|wasn'?t|will be|starts|comes|happens|lies)\\b"));
  add('fm.interesting', 'formulaic', 16, 'Transition formula ("here\'s where it gets interesting")',
    r("\\b(?:here'?s|here is|this is|that'?s|now here'?s|but here'?s|and here'?s) where (?:it|things|this|the story) gets? (?:really |even |truly |actually )?(?:interesting|wild|crazy|weird|good|scary|fun|spicy|fascinating|insane|better|worse|dark|tricky)\\b|\\b(?:it|this|things?) gets? (?:even )?(?:better|crazier|wilder|worse|weirder)[.:!\\n]"));
  add('fm.selfq', 'formulaic', 15, 'Self-answered question ("And the best part?")',
    r("(?:^|[.!?\\n:]\\s*)(?:and |but |so )?(?:the|my|their|its|his|her|your) (?:[a-z'-]+ ){0,2}[a-z'-]+\\?(?=\\s|$)|\\bwant to know (?:the|how|why|what)\\b[^.!?\\n]{0,40}\\?|(?:^|[.!?\\n]\\s*)(?:guess what|sound familiar|the result|the catch|the kicker|plot twist|the reason|why)\\?(?=\\s|$)"),
    { max: 2 });
  add('fm.shift', 'formulaic', 13, 'Epochal framing ("we\'re witnessing a fundamental shift")',
    r("\\b(?:we'?re|we are|you'?re|you are|i'?m|the world is) (?:all )?(?:now )?(?:witnessing|living through|entering (?:a|an|the) (?:new|golden)|(?:watching|seeing) (?:the|a) (?:shift|rise|birth|death|end|beginning|dawn|collapse)|at the (?:dawn|cusp|edge) of|on the (?:cusp|verge|brink) of)\\b|\\b(?:fundamental|paradigm|seismic|tectonic|profound|generational|once[- ]in[- ]a[- ][a-z]+) (?:shift|change|transformation|opportunity|moment)\\b|\\b(?:a|the) new (?:era|age|paradigm|chapter|reality) (?:of|for|in|is|has)\\b|\\bthe future (?:of [a-z ]{2,30} )?is (?:here|now|already here)\\b"),
    { max: 2 });
  add('fm.heresthe', 'formulaic', 12, 'Pivot phrase ("here\'s the thing / the kicker")',
    r("\\b(?:here'?s|here is) the (?:thing|kicker|truth|catch|deal|reality|problem|twist|secret|key|crazy part|wild part|best part|brutal truth|uncomfortable truth|harsh truth|real story|part nobody|part no one)\\b|\\bhere'?s what (?:nobody|no one|most people|they|everyone)\\b"));
  add('fm.hereswhy', 'formulaic', 12, 'Teaser lead-in ("Here\'s why:" / "Here\'s how 👇")',
    r("\\bhere(?:'?s| is| are) (?:exactly )?(?:why|how|what (?:happened|i learned|i found|you need|it means|that means|we know)|the (?:full )?(?:breakdown|playbook|story|framework|blueprint|list|proof)|everything|my [a-z]+|\\d+)\\b[^.!?\\n]{0,50}(?:[:\\u{1F447}\\u{1F9F5}\\u2193\\u2B07]|\\.{3})"));
  add('fm.letme', 'formulaic', 9, 'Explainer scaffolding ("let me explain", "let\'s break it down")',
    r("\\blet me (?:explain|break (?:it|this) down|show you|tell you (?:why|how|what))\\b|\\blet'?s (?:break (?:it|this) down|dive in|unpack (?:this|it)|get into it)\\b"));
  add('fm.vocab', 'formulaic', 5, 'Stock AI vocabulary ("delve", "tapestry", "ever-evolving"…)',
    r("\\b(?:delv(?:e|es|ing)|tapestry|testament to|in today'?s (?:fast[- ]paced|digital|rapidly|ever)|ever[- ](?:evolving|changing)|rapidly evolving|navigat(?:e|ing) the (?:complex|landscape|world|future)|the [a-z]+ landscape|unlock(?:s|ing)? (?:the|your|new|true|full)|harness(?:ing)? the power|revolutioni[sz](?:e|es|ing)|supercharge|seamless(?:ly)?|it'?s (?:important|worth) (?:to note|noting)|in conclusion|double[- ]edged sword|imagine a world|embark|foster(?:s|ing)?|pivotal|groundbreaking|unleash|elevate your|transformative|level up your|unprecedented|in the realm of|a game of|stands as a)\\b"),
    { max: 4, linear: true, hook: false });
  add('fm.triad', 'formulaic', 10, 'Staccato triad ("Faster. Cheaper. Better.")',
    r("(?:^|\\s)(?:[A-Z][\\w'-]{1,14}[.!] ){2,}[A-Z][\\w'-]{1,14}[.!]", 'gmu'), { raw: true });
  add('fm.nono', 'formulaic', 10, '"No X. No Y. Just Z." cadence',
    r("\\bno [a-z-]+(?: [a-z-]+)?[.,] no [a-z-]+(?: [a-z-]+)?[.,] (?:and )?(?:no|just|only|pure) "));
  add('fm.simple', 'formulaic', 6, 'One-word emphasis sentence ("Simple." / "Period.")',
    r("(?:^|[.!?\\n]\\s*)(?:simple|period|full stop|that'?s it|that'?s the (?:tweet|post|whole game|secret)|it'?s that simple|wild|insane|crazy|unreal)[.!](?=\\s|$)"),
    { max: 2 });
  add('fm.conclusion', 'formulaic', 10, 'Generic closing line',
    r("\\b(?:the future (?:is|belongs)|the choice is yours|adapt or (?:die|get left behind|be left behind)|the (?:game|world|rules?) (?:has|have) changed|the possibilities are endless|only time will tell|this is (?:just|only) the beginning|we'?re (?:just|only) getting started|those who [a-z]+ (?:now |early )?will (?:win|thrive|survive|lead)|start (?:today|now)|your move|the rest is history|and that'?s (?:powerful|beautiful|the point|the lesson)|the question is[,:]? (?:are|will) you|it'?s (?:just )?a matter of time|buckle up|stay curious|keep building|choose wisely)\\b"),
    { zone: 'tail', hook: false });
  add('fm.replybot', 'formulaic', 7, 'Generic praise opener ("Great point!", "This really resonates")',
    r("^\\W{0,3}(?:great|excellent|fantastic|interesting|insightful|brilliant|amazing|awesome|powerful|fascinating|solid|important) (?:point|post|thread|insight|take|share|perspective|breakdown|reminder|question|observation)s?\\b|^\\W{0,3}(?:love this|well said|spot on|couldn'?t agree more|this (?:really )?resonates|so true|absolutely[!.,]|this is (?:so |such an? )?(?:spot on|true|important|insightful|underrated|powerful)|thanks for sharing)"),
    { zone: 'hook', hook: false });
  add('fm.replybot2', 'formulaic', 8, 'Summarising-reply phrasing ("really highlights…", "a great reminder that…")',
    r("\\b(?:really |truly |perfectly )(?:highlights|captures|resonates|speaks to|showcases|illustrates)\\b|\\b(?:is |as )?a (?:great|powerful|good|timely|important) reminder (?:that|of|to)\\b|\\bit'?s (?:fascinating|interesting|exciting|inspiring) (?:to see|how)\\b|\\b(?:such )?(?:valuable|incredible|amazing|great) (?:insights?|content|value)\\b"),
    { hook: false });

  /* ───────────── Engagement farming ───────────── */
  add('fa.research', 'farming', 13, 'Effort flex ("I spent 100 hours researching…")',
    r("\\bi(?:'?ve| have)? (?:just )?(?:spent|wasted|invested|read|studied|analy[sz]ed|tested|tried|reviewed|watched|went through|interviewed|researched|scraped|audited) (?:over |more than |almost |nearly |the (?:last|past) )?(?:\\$?[\\d,.]+k?\\+?|hundreds of|thousands of|countless|a hundred|a thousand) ?\\+? ?(?:hours?|hrs?|days?|weeks?|months?|years?|books?|papers?|tools?|prompts?|threads?|posts?|tweets?|podcasts?|videos?|startups?|landing pages?|dollars|k|ai tools?|founders?|pitch decks?|accounts?|studies|courses?)\\b"));
  add('fa.soyoudont', 'farming', 16, '"…so you don\'t have to"',
    r("\\bso (?:that )?you don'?t have to\\b|\\bso you (?:can|could) skip\\b|\\b(?:save|saved|saves) you (?:\\d+|hundreds of|thousands of|countless) (?:hours|days|weeks|months|years|dollars)\\b"));
  add('fa.listicle', 'farming', 10, 'Numbered-list bait ("10 things / tools / lessons…")',
    r("\\b\\d{1,3}\\+? (?:[a-z'-]+ ){0,3}(?:things|tips|lessons|ways|tools|prompts|rules|habits|mistakes|secrets|hacks|websites|books|steps|reasons|ideas|frameworks|principles|signs|truths|skills|resources|strategies|apps|sites|facts|quotes|tricks|templates|formulas|side hustles|businesses|use cases|laws|concepts|mental models|questions)\\b"));
  add('fa.needtoknow', 'farming', 12, 'Obligation hook ("you need to know", "thank me later")',
    r("\\b(?:you|everyone|every [a-z]+) (?:need|needs|must|should|have|has|ought) to (?:know|read|see|try|learn|bookmark|master|steal|hear|understand (?:this|that|one thing))\\b|\\bthat will (?:change|make you|save you|blow|10x|transform|supercharge|put you ahead)\\b|\\byou(?:'?ll| will) (?:wish|regret|thank me|never (?:need|look))\\b|\\bthank me later\\b|\\bworth (?:more than )?(?:a |an )?\\$?[\\d,.]+k? ?(?:mba|degree|course)\\b"));
  add('fa.bookmark', 'farming', 13, '"Bookmark this" prompt',
    r("\\b(?:bookmark|save) (?:this|it|that|these|for later)\\b|\\bbookmark(?:[.!\\n\\u{1F516}]|$)"));
  add('fa.deleted', 'farming', 16, 'False scarcity ("before it gets deleted")',
    r("\\bbefore (?:it|this|they|he|she|x|twitter|elon)(?:'?s| is| gets?| get| are| goes)? ?(?:deleted?|taken down|gone|removed|banned|censored|patched|nerfed|paywalled|goes (?:away|viral|mainstream))\\b"));
  add('fa.thread', 'farming', 8, 'Thread bait ("a thread 🧵")',
    r("\\b(?:a|quick|mega|short|long|must[- ]read) thread\\b|\\bthread\\s*[:\\u{1F447}\\u{1F9F5}\\u2193]|\\(thread\\)|\\u{1F9F5}"));
  add('fa.cta', 'farming', 13, 'Engagement call-to-action (follow / repost / comment / DM)',
    r("\\b(?:follow me|follow @\\w+|give (?:me|us) a follow|follow (?:for|if|to)|rt (?:this|if|to|for|and)|retweet (?:this|if|to|the first)|repost (?:this|if|to|the first)|like (?:and|&|\\+) (?:rt|retweet|repost|comment|follow|bookmark)|drop (?:a|an|your) [\\w\"' ]{1,20}(?:below|in the (?:comments|replies))|(?:comment|reply) (?:with )?[\"']?\\w+[\"']? (?:and|below|to (?:get|receive)|for)|dm me|link in (?:my )?(?:bio|comments|replies|the (?:comments|replies))|i'?ll (?:send|dm) (?:it|you|them|the)|must be following|turn on (?:post )?notifications|share this with|tag (?:a|someone|your)|if you (?:found|enjoyed|liked) this|join [\\d,.]+k?\\+? (?:others|people|readers|subscribers|founders)|subscribe (?:to|for|here)|sign up (?:here|for free|now))\\b"),
    { max: 2 });
  add('fa.money', 'farming', 9, 'Money / freebie bait ("for free", "$10k/month", "passive income")',
    r("\\b(?:100% free|completely free|totally free|absolutely free|costs? (?:you )?(?:\\$0|nothing)|free for (?:the next )?\\d+ ?(?:hours|hrs|h|days)|(?:charging|charge|paid|pay|cost me|worth) \\$[\\d,.]+k?)|\\$[\\d,.]+k?\\+? ?(?:\\/|a |per ) ?(?:mo|month|day|week|year|yr|hour)\\b|\\b(?:passive income|side hustle|financial freedom|quit (?:my|your) (?:job|9[- ]5|9 to 5)|[67][- ]figures?|six[- ]figures?|seven[- ]figures?|millionaire|get rich)\\b"),
    { max: 2 });
  add('fa.curiosity', 'farming', 13, 'Curiosity gap ("you won\'t believe…", "what I found shocked me")',
    r("\\bthe (?:results?|answer|reason|numbers?|data) (?:will|might|may|is going to|are going to) (?:shock|surprise|scare|blow)|\\bwhat (?:i|we|they) (?:found|discovered|learned|saw) (?:shocked|surprised|blew|changed|was (?:shocking|insane|wild))|\\byou won'?t believe\\b|\\bwhat happened next\\b|\\bi was (?:shocked|stunned|floored|blown away)\\b|\\bblew my mind\\b|\\bblow your mind\\b|\\bmind (?:=|is) blown\\b|\\bnobody saw (?:this|it) coming\\b|\\bit'?s not what you think\\b|\\bwait (?:till|until) you see\\b|\\band then (?:this|it) happened\\b"));
  add('fa.behind', 'farming', 14, 'Fear of falling behind ("if you\'re not using X, you\'re behind")',
    r("\\b(?:if you(?:'?re| are) not|if you aren'?t|if you don'?t|if you(?:'?re| are) still) [^.!?\\n]{2,50}(?:you(?:'?re| are) (?:already )?(?:behind|falling behind|losing|missing out|ngmi|cooked|wasting)|you(?:'?ll| will) (?:be left|get left|fall) behind)\\b|\\b(?:don'?t|do not) (?:get|be) left behind\\b|\\byou(?:'?re| are) (?:already )?(?:falling |getting left )behind\\b|\\bngmi\\b|\\b(?:will|going to|gonna|is coming to) (?:replace|take) (?:you|your job)\\b"));
  add('fa.steal', 'farming', 10, 'Giveaway framing ("steal my…", "I\'ll show you exactly how")',
    r("\\b(?:steal|copy|swipe) (?:this|my|these|it|them)\\b|\\bi'?ll (?:show|teach|give) you (?:how|exactly|the|my)\\b|\\bhere'?s (?:the|my) (?:exact|full|entire|complete) [a-z]+"));
  add('fa.urgency', 'farming', 9, 'Artificial urgency ("before it\'s too late")',
    r("\\bbefore it'?s too late\\b|\\blast chance\\b|\\bdon'?t miss (?:this|out)\\b|\\b(?:only|just) \\d+ (?:spots?|seats?|copies|hours?) left\\b|\\bact (?:now|fast)\\b|\\bthe window is closing\\b|\\bwhile you still can\\b"));
  add('fa.exaggeration', 'farming', 8, 'Exaggerated claim ("10x", "in just 5 minutes", "replaces your team")',
    r("\\b\\d{2,4}x (?:your|my|faster|more|better|cheaper|growth|returns?|output|productivity)\\b|\\b10x(?:'?d|ed)? (?:your|my|engineer|developer)\\b|\\bin (?:just|only|under|less than) \\d+ ?(?:seconds?|secs?|minutes?|mins?|hours?|days?|clicks?|prompts?)\\b|\\b(?:overnight|effortlessly|on autopilot|while you sleep|without (?:writing )?a single line of code|zero (?:effort|experience|coding))\\b|\\b(?:replaces?|replaced|fired|kills?|killed|destroys?|crushes?) (?:my |your |an? |the )?(?:entire |whole )?(?:\\$[\\d,.]+k?|team|agency|employees?|department|developers?|designers?|analysts?|consultants?|chatgpt|photoshop|google|mckinsey)\\b"),
    { max: 3 });
  add('fa.questionbait', 'farming', 8, 'Reply bait closer ("Thoughts?" / "Agree?")',
    r("(?:^|[.!?\\n]\\s*)(?:thoughts|agree|agreed|what do you think|what would you add|am i wrong|who else|which one(?: is your favou?rite| are you)?|what(?:'?s| is) yours|did i miss (?:any|anything|something)|what did i miss|are you ready|ready)\\?\\s*\\W*$"),
    { zone: 'tail', hook: false });

  SF.PATTERNS = P;
  SF.PATTERN_INDEX = {};
  for (const p of P) SF.PATTERN_INDEX[p.id] = p;

  /** Labels for non-regex indicators (structure, custom, feedback, AI). */
  SF.EXTRA_LABELS = {
    'st.linebreaks': { cat: 'formulaic', label: 'One-sentence-per-line formatting' },
    'st.questions': { cat: 'formulaic', label: 'Repeated rhetorical questions' },
    'st.bullets': { cat: 'formulaic', label: 'Emoji / arrow bullet list' },
    'st.emoji': { cat: 'excitement', label: 'Hype emoji (🚨🔥🚀🤯👇)' },
    'st.shouting': { cat: 'excitement', label: 'Shouting (ALL CAPS / repeated "!")' },
    'st.dashes': { cat: 'formulaic', label: 'Heavy em-dash use' },
    'st.hookbreak': { cat: 'formulaic', label: 'Short hook line followed by a break' },
    'user.slop': { cat: 'feedback', label: 'You marked this post as slop' },
    'user.ok': { cat: 'feedback', label: 'You marked this post as not slop' },
    'ai.local': { cat: 'ai', label: 'On-device AI model estimate' }
  };

  SF.describeIndicator = function (id) {
    if (SF.PATTERN_INDEX[id]) return { cat: SF.PATTERN_INDEX[id].cat, label: SF.PATTERN_INDEX[id].label };
    if (SF.EXTRA_LABELS[id]) return SF.EXTRA_LABELS[id];
    if (id.indexOf('custom:') === 0) return { cat: 'custom', label: 'Your custom phrase #' + (Number(id.slice(7)) + 1) };
    return { cat: 'other', label: id };
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
