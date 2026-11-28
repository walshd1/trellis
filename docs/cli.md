# Trellis on the command line

`trellis` reads and changes your Trellis tasks from a terminal, Taskwarrior style, and has a full-screen view
(`trellis tui`) in the manner of taskwarrior-tui. It talks to your Trellis Sync Server, so it works on any machine you can
SSH into. It is part of the server package (`server/src/cli.js`), needs Node 22 or later and has no dependencies. The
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
trellis completed | waiting | someday | projects | tags | all
trellis export > tasks.json                                # Taskwarrior's export format
trellis --json next | jq '.[].title'
```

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
