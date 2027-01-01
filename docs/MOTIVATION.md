# What helps people get things done, and how Trellis uses it

Check-ins, rewards and the coach ask for your attention, so each should rest on something better than taste. This page
lists the evidence they use, how strong it is, what was built from it, and what is not known. Effect sizes are standard
ones: about 0.2 is small, 0.5 medium, 0.8 large.

## The evidence

| Finding | How strong | What Trellis does with it |
|---|---|---|
| Deciding when and where to do something ("If it is 9:00 and I have my coffee, then I will open the report") helps people do it. | Strong: 94 tests, d = 0.65 ([Gollwitzer and Sheeran 2006](https://kops.uni-konstanz.de/entities/publication/2e749bfb-8533-437c-8203-7e788c910c5f)) | When you keep opening a task without changing it, a check-in offers a plan in two short fields. One hidden reward is for finishing a task that had such a plan. |
| Keeping track of progress helps reach a goal, more so when it is written down. | Good: 138 studies, 19,951 people, d = 0.40 ([Harkin and others 2016](https://eprints.whiterose.ac.uk/87431)) | Check-ins keep the list true with one press; the Garden page shows what was done. |
| Messages batched three times a day left people more attentive and in a better mood than messages as they come. None at all made people anxious. | One field experiment, 237 people ([Fitz and others 2019](https://scholars.duke.edu/publication/1402953)) | At most three check-ins a day unless you choose more. Work seen outside Trellis is asked about when you come back to Trellis, unless you choose "right away". |
| An interruption at a natural break costs less than one in the middle of something. | Laboratory and field studies ([Iqbal and Bailey](https://experts.illinois.edu/en/publications/effects-of-intelligent-notification-management-on-users-and-their/)) | Never while you type, in a dialog or in a focus session; after a finished task, a change of page or a pause. |
| Points, badges and the like have small positive effects on motivation, and the effect varies a lot. | Moderate: g = 0.36 for motivation, less stable in the better studies ([Sailer and Homner 2020](https://link.springer.com/article/10.1007/s10648-019-09498-w)) | Rewards are optional and off by default. |
| Rewards that are promised for doing a task can lower the interest people had in it for its own sake. | 128 studies, d between −0.28 and −0.40 ([Deci, Koestner and Ryan 1999](https://pubmed.ncbi.nlm.nih.gov/10589297/)); disputed ([Cameron and others 2001](https://link.springer.com/doi/10.1007/BF03392017)) | No reward is announced before a task. A card says what you did well in words and shows no points. Nothing is bought, unlocked or withheld. |
| A habit takes about 66 days on average (18 to 254), and missing one day makes no real difference. | One study of 96 people ([Lally and others 2010](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit)) | No streaks, and nothing is lost on a day off. One hidden reward is for coming back after a week away. |

## What is a guess

- That rewards which come as a surprise avoid the harm of promised ones is plausible and often said. We found no source
  good enough to count on it, so treat it as a guess.
- The exact numbers (a surprise within eight tasks, three check-ins a day, a pause of ten seconds) are choices, not findings.
- None of these studies tested Trellis. If a feature here does not help you, switch it off.

## Rewards cannot be farmed

A reward should follow work, or it means nothing. So:

- a task counts once. Undo, unticking or reopening takes back all that its completion gave, and ticking it again gives
  exactly that again, never a new surprise;
- a task finished less than two minutes after it was made does not count, nor does one that had been finished before;
- no more than ten tasks count in ten minutes, and no more than forty in a day;
- what does not count is passed over in silence. Clearing ten old tasks at once is good; it is only not ten surprises.

Someone who really wants to can still fool it, for example by inventing tasks the day before. There is no ranking and
nobody else sees the garden, so the only person fooled is the one who did it.

## What check-ins look at

Inside Trellis: when you last pressed a key (never which), minutes of writing, which tasks you opened, the timer, and
calendar events that ended. This stays in memory and is not synced.

Outside Trellis, only in the desktop app and only for the kinds of work you choose (e-mails you answer, documents, calls):
the title of the window in front. Other titles are dropped before they reach the part of the app that draws the page;
private browser windows are never looked at; and nothing inside a window is read. The title stays in memory on that computer and is
forgotten as soon as you answer, or at the end of the day if you do not. A task's notes then say "answered an e-mail", not
which; a new task keeps only the name you save. The details are in [SECURITY-MODEL.md](SECURITY-MODEL.md).

What it cannot know: whether an e-mail was really sent. In a mail program, a reply window that was open and closed counts as
answered. Gmail and other mail in a browser show only which e-mail is open, so there the question says "You spent
time on an e-mail".
