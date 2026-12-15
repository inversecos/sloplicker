# sloplicker for x 🍭

cleanin ur x timeline of ai slop. warning...i used slop to combat slop, so the heuristics might not make sense.

by [@inversecos](https://x.com/inversecos)

<!-- VIDEO GOES HERE: on github.com, edit this file, delete the "watch the demo" line below, and drag docs/demo.mp4 into this spot -->
[▶ watch the demo](docs/demo.mp4)

## why

ok so my feed turned into this:

> "This is f\*cking insane. An engineer at [big lab] puts it bluntly:"
>
> "Nobody is talking about this."
>
> "In 38 minutes he breaks down how to use it better than 99% of people"
>
> "Bookmark this, then read the article below ↓"

the kind of posts i hate (no offence if u r here.. or maybe offence intended cuz wtf):

![a collage of ai slop posts from my timeline](docs/slop-collage.png)

## what it does

- reads the posts on your timeline (home, following, search, profiles)
- gives each one a slop score from 0 to 100
- anything suspicious gets covered up with a big pink **AI CONTENT** button
- click **reveal** if youre nosy and want to see it anyway (no judgement)
- or switch to hide mode and they just vanish

## the three modes

| mode | what happens |
|---|---|
| monitor | nothing changes, it just counts. for the curious |
| heuristic | sloppy posts get covered, you can reveal them |
| hide | sloppy posts get folded away into one line, or removed completely |

## install (takes like a minute)

its not on the chrome store so you load it yourself

1. download this repo (green **code** button, then **download zip**) and unzip it
2. open `chrome://extensions` (or `brave://extensions` if youre a brave girlie)
3. turn on **developer mode** in the top right
4. click **load unpacked** and pick the `extension` folder
5. go to x.com and scroll. thats it

pin the lollipop icon so you can get to the settings

## making it yours

- **sensitivity slider** if its catching too much or not enough
- **your own phrases**, for when you find a new flavour of slop
- **trusted accounts**, for people who just talk like that but you love them anyway
- click the score next to a post and tell it **not slop** or **it is slop**. it actually learns from this
- right click any post to mark it, even ones it missed

theres also a dashboard with charts of how much of your feed is slop. mine was depressing

## keep these in mind too...

- its pattern matching, not magic. it scores how a post is *written*, it cant actually know who or what wrote it
- so sometimes a real person who just types like a growth hacker gets covered. sorry to them
- and well written ai posts with none of the usual tells will slip through
- english only for now
- x changes their website all the time. if it suddenly stops working open the **diagnostics** tab and yell at me

## for the nerds

- [how the scoring works](docs/METHODOLOGY.md)
- [the long boring technical readme](docs/DETAILS.md)
- tests run in headless chrome and brave, no node needed:

```powershell
powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1 -Report
```

## found slop it missed?

open an issue and paste the post text. the more examples the better it gets

ok bye 💕
