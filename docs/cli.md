# Trellis on the command line

`trellis` reads and changes your Trellis tasks from a terminal, Taskwarrior style, and has a full-screen view
(`trellis tui`) in the manner of taskwarrior-tui. It talks to your Trellis Sync Server, so it works on any machine you can
SSH into. It is part of the server package (`server/src/cli.js`), needs Node 24 or later and has no dependencies. The
full reference is in [server/README.md, "Command line"](../server/README.md#command-line-trellis).

## Start

```bash
npm i -g ./server                          # from the Trellis checkout; or run node server/src/cli.js
trellis login https://sync.example.com     # the token is asked for without echo and saved in ~/.config/trellis (0600)
trellis                                    # what to do next, most urgent first
```

Over SSH: `ssh me@host trellis`, `ssh me@host trellis list +home`, `ssh -t me@host trellis tui`.

## Everyday commands

```bash
trellis add Call the plumber tomorrow priority:H +house    # quick add, plus Taskwarrior modifications
trellis list project:Home due.before:fri                   # filters: project:, +tag, -tag, due., priority:, status:, words
trellis 3 done                                             # numbers come from the last report
trellis 2 modify due:eom -house +errand
trellis 2 annotate "asked for a quote"
trellis 4 start      # … later …   trellis 4 stop          # minutes go to the task's tracked time
trellis 5 edit                                             # opens $EDITOR
trellis undo                                               # reverts the client's last change
trellis completed | waiting | someday | projects | tags | all | count
trellis export > tasks.json                                # Taskwarrior's export format
trellis --json next | jq '.[].title'
```

## Filters instead of ids

Like Taskwarrior, a filter before the command and no ids changes every task it matches:

```bash
trellis +home modify priority:M         # every open task tagged home
trellis project:Home.Garden done
trellis +errand annotate "on the way back"
```

More than 3 tasks ask first ("This command will change 5 tasks. Proceed?"); `--yes` or `rc.confirmation=off` skips the
question, `rc.bulk=<n>` (or `trellis config bulk <n>`) moves the limit, `bulk=0` never asks. Ids and filter words together
keep the ids the filter matches. `project:A.B` reuses `A` and creates `B` under it when they don't exist.

## More commands

```bash
trellis count                     # how many tasks (not deleted) match; trellis +home count
trellis 3 append today            # "Read book" → "Read book today";  trellis 3 prepend Really
trellis 3 duplicate due:fri +copy # a copy with changes; undo removes it
trellis 7 delete && trellis 7 purge --yes   # purge: a deleted task, for good (asks on a terminal; needs --yes otherwise)
trellis import tasks.json         # Taskwarrior JSON (an array or one task per line), also `trellis import - < file`
```

`import` uses the web app's own Taskwarrior importer (nested projects, annotations, dependencies, repeating series as one
task). A task whose uuid was imported or exported before is updated instead of added again.

`undo` also covers append, prepend, duplicate and denotate (the note comes back with its own id and time); undo walks back
through this client's own changes in order, and still refuses to overwrite a task changed elsewhere meanwhile.

## Dates and durations

`trellis calc` works out the date words and arithmetic that `due:`, `wait:` and the filters take, as Taskwarrior's
`task calc` does:

```bash
trellis calc eom+2d               # 2027-01-02 (Sat)          a date, in local time
trellis calc now+1wk              # 2026-12-18 10:15 (Fri)    a time when the expression has one
trellis calc 2h30min              # PT2H30M (2h 30min)        a duration: ISO 8601, then a short reading
trellis calc 1d+4h --json         # {"type":"duration","seconds":100800,"iso":"P1DT4H",…}
```

A month counts 30 days, a quarter 91 and a year 365 in durations. An expression that is neither exits with status 2 and
the usage.

## Taskwarrior uuids

`trellis 3 info` shows the task's Taskwarrior uuid (the one `export` writes, or the uuid an imported task had). Its first 8
or more hex digits name the task anywhere an id goes, and in `uuid:` filters (in the app's filter box too):

```bash
trellis 3f2a91bc done
trellis list uuid:3f2a91bc-1d2e
```

A prefix that matches more than one task is refused with the count; type more of it.

## Contexts

Contexts are the app's Taskwarrior contexts (Settings → Taskwarrior), stored with your library, so the app and the command
line share them. Which one is active is per machine, as in the app.

```bash
trellis context define work +work or project:Job
trellis context list
trellis context work              # reports, count and filter commands show only matching tasks; add gets +work
trellis rc.context=none list      # everything, for one command
trellis context none
trellis context delete work
```

## Reports

```bash
trellis calendar                  # this month and the next two; today >, due *, overdue !  (calendar 2027, calendar 2026-12)
trellis summary                   # per project (with sub-projects): open, average age, % complete
trellis burndown.daily            # also .weekly (the default) and .monthly
trellis history                   # added / completed / deleted per month; also .daily, .weekly, .annual
trellis stats
```

Every report takes a filter (`trellis +work summary`) and `--json`.

## Time intervals

`start` / `stop` record a time interval (with the time per day, as the app's timer does). Enter or correct one by clock
time afterwards, Timewarrior style:

```bash
trellis 3 track 9:00 - 10:30               # today
trellis 3 track 2026-11-15 23:30 - 0:30    # an end before the start runs past midnight
trellis 3 info                             # lists Interval @1, @2 …
trellis 3 track @2 9:15 - 10:00            # correct interval 2
trellis 3 untrack @1                       # remove interval 1 (undo brings it back)
```

The app shows the same intervals in a task's details (Time intervals), where each one can be changed or deleted too.

## Shell completion

```bash
eval "$(trellis completion bash)"                               # in ~/.bashrc
source <(trellis completion zsh)                                # in ~/.zshrc, after compinit
trellis completion fish > ~/.config/fish/completions/trellis.fish
```

Tab completes command words (and your aliases), `project:<path>` (dotted paths such as `Home.Garden`) and `+tag` / `-tag`
from your data; the scripts call `trellis _commands`, `trellis _projects` and `trellis _tags`, which you can use yourself.

## Settings and aliases

`rc.<name>=<value>` (or `rc.<name>:<value>`) on any command line sets something for that command only. For good, use
`trellis config <name> <value>`, which writes the rc file `~/.config/trellis/trellisrc` (or `$TRELLISRC`; `name=value`
lines, `#` comments, `include <file>`); `trellis config <name>` removes a setting and `trellis config` lists them.

| Setting | Meaning |
| --- | --- |
| `defaultwidth=100` | table width when output is piped |
| `color=off` | colours off (`--color` / `--no-color` win) |
| `bulk=5` | ask before changing more than 5 tasks (0: never) |
| `confirmation=off` | never ask |
| `default.command=list` | what `trellis` alone runs |
| `context=work` / `none` | the context for this run |
| `alias.rm=delete`, `alias.od=list +OVERDUE` | your own command names (built-in commands can't be replaced) |

The rc file is refused when other users can change it.

## What to know

- **IDs** are numbered by each report and stay the same until the next report, as in Taskwarrior.
- **Urgency** is the app's urgency score (due date, priority, Focus, age, tags, project, blocking, waiting …).
- **Changes are safe against other devices:** each change carries the version it read (`If-Match`); if the task changed
  elsewhere meanwhile, the client refuses instead of overwriting.
- **Encrypted sync** works: with sync encryption on, the client asks for the passphrase (or reads `TRELLIS_PASSPHRASE`),
  decrypts, changes and re-encrypts the data the way the app does. `--store-key` remembers the derived key, never the
  passphrase.
- **On the server host**, `trellis --data-dir /path/to/data list` reads the server's files directly (read-only).
- **Safety:** the token is never accepted on the command line, config files readable by others are refused, plain
  `http://` is refused except to the same machine, and task text can't send escape codes to your terminal.
- Colours turn off for pipes, with `NO_COLOR` or `TERM=dumb`; tables fit narrow terminals.
