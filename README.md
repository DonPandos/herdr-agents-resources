# herdr-agents-resources

Two mods for the Herdr desktop app and one small command line tool. They show the processes and Docker containers that agents in Herdr terminals started, how much CPU and memory they use, and which of them nothing uses any more. You can stop them from the list.

![Agent processes](preview.png)

The picture shows made-up data.

## What problem it solves

Agents start a lot of programs: dev servers, MCP servers, test runs, `docker run` containers, browsers. Often these programs keep running after the agent is done. When you close a terminal, some of them also keep running, because they detached from the terminal. After a day of work, these programs can hold many gigabytes of memory, and `ps` or Activity Monitor does not tell you which agent started them.

This repo answers two questions:

- **What did my agents start, and what does it cost?** One list with CPU, memory, running time and ports, grouped by terminal.
- **What is left over?** An *item* is **left over** when nothing uses it any more: its terminal is closed, or it is a `--rm` container whose `docker run` client is gone. Left-over items come first, and you can stop all of them with two clicks.

## Features

- Finds every process that was started in a Herdr terminal, also after the process detached or the terminal closed.
- Groups processes by herdr-core session and terminal. One *item* is a program plus all its child processes. CPU and memory are the sum for the whole group.
- Links a `docker run` container to the `docker run` client process that started it.
- Marks left-over items in red and puts them in their own section.
- Stops one item, a selection, all left-over items, or all items of one terminal. A stop needs a second click within 4 seconds.
- Never stops Docker Compose containers or containers whose name matches your own patterns.
- Shows CPU, memory, running time, listening TCP ports, command line and folder of each item.
- Sorts everything by CPU, memory or running time.
- Opens as a popup (`cmd-shift-k`), or as a tab from the command palette.
- A status-bar chip shows the left-over memory and gives an alert when it passes 200 MB.
- A command line tool, `agent-procs`, gives the same data as a table or as JSON.

## Requirements

- **macOS or Linux.** Windows is not supported.
  - macOS: the tool reads process environments with `sysctl` (`KERN_PROCARGS2`) and uses `ps` and `lsof`.
  - Linux: the tool reads everything from `/proc`. It does not need `ps`, `lsof` or `ss`. The Linux support was tested only in a container, not with a real Herdr Linux window.
- **Python 3.9 or newer.** The tool uses only the standard library.
  - macOS: `/usr/bin/python3`. It comes with the Xcode Command Line Tools.
  - Linux: the first `python3` in `PATH` (the mods run `/usr/bin/env python3`).
  - The `python` prop overrides this on both systems (see [Props](#props)).
- **Herdr desktop app.** Tested with herdr-app 0.1.20.
- **herdr-core** (`hc`). Tested with hc 0.1.23. The Herdr app installs it.
- **Docker** (optional). Without Docker, the list shows only processes.

## Install

The repo has three parts:

| Part | Path | What it is |
| --- | --- | --- |
| CLI | `mods/agent-procs/bin/agent-procs` | The Python tool. It collects the data and stops items. The mods cannot work without it. It is in the view's mod folder, so it is installed with the mod. |
| View | `mods/agent-procs` | The "Agent processes" list, as a popup or a tab. |
| Chip | `mods/agent-procs-chip` | The status-bar item. It is optional. |

### A. Ask the Herdr agent

In the Herdr app, ask its agent:

> Add the mod herdr.dev/mods/DonPandos/herdr-agents-resources

The agent reads the files and tells you what the mods do. Then it installs them as in B. The CLI comes with the `agent-procs` mod folder.

### B. Install by hand

1. Clone the repo:

   ```sh
   git clone https://github.com/DonPandos/herdr-agents-resources ~/herdr-agents-resources
   ```

2. Link (or copy) the two mods into the `mods` folder of your app home. The default app home is `~/.config/herdr-app`. `HERDR_APP_HOME` selects another one.

   ```sh
   ln -s ~/herdr-agents-resources/mods/agent-procs ~/.config/herdr-app/mods/agent-procs
   ln -s ~/herdr-agents-resources/mods/agent-procs-chip ~/.config/herdr-app/mods/agent-procs-chip
   ```

3. Add the key. Open `~/.config/herdr-app/keys.json` and add this line to the `"global"` section:

   ```json
   "cmd-shift-k": "mod.open:agent-procs",
   ```

   If `cmd-shift-k` already does something for you, choose another key. Note: Herdr keeps an edited `keys.json` as yours. After an edit, Herdr does not add its new default keys to it any more.

4. Check the mods:

   ```sh
   herdr-app check ~/.config/herdr-app/mods/agent-procs
   herdr-app check ~/.config/herdr-app/mods/agent-procs-chip
   ```

   `herdr-app` is the app's program. On macOS it is `/Applications/Herdr.app/Contents/MacOS/Herdr` or `~/Applications/Herdr.app/Contents/MacOS/Herdr`. On Linux, use the path where you installed the app.

5. Restart the app. Herdr finds a new mod folder only when the app starts. `app.restart` keeps your terminals running:

   ```sh
   herdr-app do app.restart
   ```

6. Test the CLI:

   ```sh
   ~/.config/herdr-app/mods/agent-procs/bin/agent-procs list
   ```

   The mods run this file with `/usr/bin/python3` on macOS and with `/usr/bin/env python3` on Linux. To use the CLI in a terminal, link it into your `PATH`:

   ```sh
   mkdir -p ~/.local/bin
   ln -s ~/herdr-agents-resources/mods/agent-procs/bin/agent-procs ~/.local/bin/agent-procs
   ```

   To keep the CLI in another place, give its path to the mods with the `bin` prop (see [Props](#props)).

7. Optional: add the chip to your layout (see [Add the chip to the status bar](#add-the-chip-to-the-status-bar)).

**More than one app home.** Each Herdr window has its own app home. For example, the session picker mod uses one app home per herdr-core session. Do steps 2 to 5 in each app home where you want the mods. Each app home uses the CLI in its own `agent-procs` mod folder.

### Add the chip to the status bar

The chip is a layout *block*: a part of the window that a layout file defines. Herdr's shipped layouts are read-only. So you make your own copy of a layout and add the block to it.

1. Clone the shipped `main` layout. This makes `layouts/my-main.json` in your app home and shows it:

   ```sh
   herdr-app do layout.clone --name main --as my-main
   ```

   `herdr-app commands` lists the arguments of every command.

2. Open `<app home>/layouts/my-main.json` and find the block with `"id": "status"`. Its content is `{"mod": "workspace-status"}`.

   - **If `status` is a single block** (28 px high, in the `work` column), replace it with a row that holds the status block and the chip:

     ```json
     {
       "id": "status-row", "type": "row", "size": {"px": 28}, "resizable": false,
       "children": [
         {"id": "status", "type": "block", "size": {"weight": 1}, "content": {"mod": "workspace-status"}},
         {"id": "agent-procs-chip", "type": "block", "size": {"px": 160}, "content": {"mod": "agent-procs-chip"}}
       ]
     }
     ```

   - **If `status` is already in a row** with other blocks (for example a usage block), add the chip block directly after the `status` block:

     ```json
     {"id": "agent-procs-chip", "type": "block", "size": {"px": 160}, "content": {"mod": "agent-procs-chip"}}
     ```

3. Save the file. Look at the status bar. If the status hint on the left is cut off, change the `weight` values of the blocks next to the chip, or make the chip narrower.

If the window does not show the new layout, run `herdr-app do layout.switch --name my-main` or restart the app.

## User guide

### Open the list

- Press `cmd-shift-k`. This opens the list as a popup (a dialog, 1000 px wide, 80% of the window height). Press the key again to close it.
- Or open the command palette and type "Agent processes". There are two entries:
  - **Agent processes: open in a new tab** opens the list in a tab called "Processes".
  - **Agent processes: show as a popup** opens the popup.
- Or click the chip in the status bar.
- Or from a terminal: `herdr-app do mod.open --name agent-procs`.

### The sections

When you open the list, it shows the items in groups:

1. **Left over.** Items that nothing uses any more. The note says how many items there are and how much memory they use. The red button **Stop all left over** stops all of them. Each row also says which terminal started the item, and what that terminal was ("was: …").
2. **In use.** Items from terminals that are still open. Each terminal has a heading line:
   - session and terminal id, then the terminal's title or folder;
   - the agent's status (for example `working`, `blocked`, `done`) and the agent's name;
   - **Stop all but MCP**: stops all items of this terminal except the helpers (MCP servers and other programs that the agent itself started);
   - the memory of all items of the terminal.

   If the terminal is in the session of this window, click its heading to go to the agent. Small helpers (below 300 MB and below 50% CPU) are folded into one line "▸ N MCP servers / helpers". Click that line to show them.
3. **Other containers.** Running containers that the tool did not link to a Herdr terminal. Protected containers are folded into one line "▸ N protected containers". Click that line to show them.

By default, the list hides open terminals that run only a shell and no agent. Click **Include shell terminals** (or press `a`) to show them too. Then you also see, for example, an editor that you started yourself.

### What a row shows

| Column | What it shows |
| --- | --- |
| Box | Click it to select the item. Protected containers have no box. |
| Name | The program name, for example `java app.jar` or `node vite`. "×3" means the item has 3 processes. Then up to 3 listening ports (`:5173`), then the command details or the folder. |
| Why it is here | Why the item is in the list (see below). After a failed stop, it shows the error in red. |
| CPU | The sum for all processes of the item. Bold from 50%. |
| Memory | The sum for all processes of the item. Bold from 500 MB. |
| Running | How long the item runs, for example `2h 15m`. |
| Button | **Kill** for a process, **Stop** for a container, "protected" for a protected container. |

A red line on the left side of a row marks a left-over item.

The texts in "Why it is here":

| Text | Meaning |
| --- | --- |
| terminal closed | The terminal that started it is closed. The item is left over. |
| client gone (--rm) | A `--rm` container without a `docker run` client. The item is left over. |
| parent exited | The process lost its parent (its parent is now process 1). The terminal is still open. |
| MCP server | The command line contains "mcp". |
| agent helper | The agent process started it directly. |
| started in terminal | Any other program from the terminal. |
| docker run (pid N) | A container that the `docker run` process N started. |
| compose `<project>` | A Docker Compose container. |
| protected | A container that the tool never stops from the list. |
| not linked | A container that the tool could not link to a terminal. |

### Details

Click a row to show its details under the list. Click it again, click **×** or press `Esc` to close them. The details show the full command, the folder, the terminal, the process id and start time, the container id and the ports. The buttons:

- **Copy command** and **Copy PID** (or **Copy ID** for a container).
- **Open folder** opens the item's folder in Finder (macOS) or with `xdg-open` (Linux).
- **Show agent** goes to the agent's terminal. It shows only when that terminal is open and is in the session of this window.
- **Kill** or **Stop**.

### Stop items

A stop cannot be undone. So each stop button needs two clicks:

1. The first click changes the button to **Sure?** (red) for 4 seconds.
2. A second click within these 4 seconds stops the item.

To stop many items at once:

- Click the boxes (or press `space`), then click **Stop selected** at the top. The top line shows how many items you selected and their memory. **Clear** removes the selection.
- Click **Stop all left over** in the Left over section.
- Click **Stop all but MCP** in a terminal's heading.

While a stop runs, the row shows "Stopping…". Then Herdr shows a message, for example "Stopped 3 items. About 1.2 GB freed". If a process needed `SIGKILL`, the message says so. If a stop fails, the row stays and shows the error.

### Sort

Click the column heading **CPU**, **Memory** or **Running**. The list then shows all items in one list, largest first. Click **Name** (or the same heading again) to go back to the groups.

In the groups, rows keep their place when the list updates. This prevents a row from moving between your first and your second click. **Refresh** (or `r`) sorts the rows by memory again.

### Keys

These keys work when the list has the keyboard focus.

| Key | What it does |
| --- | --- |
| Down or `j` | Moves the cursor to the next row. |
| Up or `k` | Moves the cursor to the row before. |
| `space` | Selects or clears the row under the cursor. |
| `x`, Backspace or Delete | Stops the selection, or the row under the cursor if nothing is selected. Press it two times within 4 seconds. |
| Enter | Confirms a stop after `x`. It does not start a stop by itself. |
| `c` | Copies the command of the row under the cursor. |
| `r` | Updates the list and sorts the rows by memory again. |
| `a` | Shows or hides shell terminals. |
| Esc | Cancels a stop and clears the selection. If there is none, it closes the details. If there are no details, it closes the popup. |

### The chip

The chip shows a dot and a short text:

- **processes · 1.4 GB** (dot in the `dim` color): the memory of all items that you can stop. Nothing is left over.
- **2 left over · 850 MB** (red dot): the number of left-over items and their memory.
- **processes: error** (dot in the `blocked` color): the CLI failed.

Point at the chip to see the left-over items. Click the chip to open the popup with all left-over items already selected. Then click **Stop selected** two times.

**Alerts.** When the memory of the left-over items is 200 MB or more, the chip shows an alert "Agents left … running" with the names of the new items. The alert has a button that opens the popup with the left-over items selected. You get one alert for each new left-over item, also when several Herdr windows are open. When the left-over memory drops below 200 MB, the chip forgets which items it showed. So if the same items pass 200 MB again later, you get a new alert.

### Props

Props are optional settings that a layout or a command gives to a mod.

| Mod | Prop | Default | What it does |
| --- | --- | --- | --- |
| both | `bin` | `<app home>/mods/agent-procs/bin/agent-procs` | Path of the CLI. |
| both | `python` | `/usr/bin/python3` (macOS), `python3` from `PATH` (Linux) | Path of the Python program that runs the CLI. |
| agent-procs | `sort` | none | `"cpu"`, `"mem"` or `"age"`: opens the sorted list. |
| agent-procs | `show` | none | An item id (for example `p12345`): opens with the cursor on this item. |
| agent-procs-chip | `alertMb` | `200` | The left-over memory in MB that gives an alert. |
| agent-procs-chip | `every` | `30000` | How often the chip updates, in milliseconds. |

Example: a tab sorted by memory:

```sh
herdr-app do tab.new '{"mod": "agent-procs", "name": "Processes", "props": {"sort": "mem"}}'
```

Example: a chip with a 500 MB alert, in the layout:

```json
{"id": "agent-procs-chip", "type": "block", "size": {"px": 160}, "content": {"mod": "agent-procs-chip", "props": {"alertMb": 500}}}
```

### The CLI

```text
agent-procs                      table of agent terminals and left-over items
agent-procs list [--json] [--all] [--no-docker]
agent-procs watch [--all]        the table, again every 3 s
agent-procs kill <pid> [--start <epoch>]
agent-procs stop <container> [--force]
agent-procs reap <p<pid>@<start> | c<container>>... [--force]
agent-procs claim <id>...
```

- `list` prints a table. `--json` prints the data that the mods read. `--all` includes shell terminals. `--no-docker` skips Docker.
- `watch` prints the table every 3 seconds until you press `ctrl-c`.
- `kill` stops one process tree. With `--start`, it stops the process only if it still has that start time.
- `stop` stops a container by id prefix or by name. `--force` also stops a protected container.
- `reap` stops many items at once. This is what the mods use.
- `claim` is for the chip's alerts. It prints the ids that it did not get the last time.

**The CLI does not ask before it stops.** Only the mods ask for a second click.

### Protect containers

Make `~/.config/agent-procs/config.json`:

```json
{
  "protected": ["postgres*", "redis", "*-keep"],
  "protect_compose": true
}
```

- `protected`: name patterns in `fnmatch` style (`*`, `?`, `[abc]`). A container whose name matches is never stopped from the list.
- `protect_compose`: when `true` (the default), Docker Compose containers are protected too.

Only `agent-procs stop <name> --force` (or `reap … --force`) stops a protected container.

## How it works

1. **Find the processes.** Each process that starts in a Herdr terminal gets two environment variables from it: `HC_TERMINAL_ID` and `HC_TERMINAL_SOCKET`. Their child processes get them too, also after they detach. The socket path contains the herdr-core session name. The CLI lists your own processes and reads the environment of each one. On macOS it uses `ps -x` and `sysctl` (`KERN_PROCARGS2`). On Linux it reads `/proc/<pid>/stat`, `cmdline` and `environ`. A process with both variables has the *Herdr mark*.
2. **Find open terminals.** Each folder in `${XDG_STATE_HOME:-~/.local/state}/herdr-core` is one session. A session whose `core.lock` is open has a running core. On macOS the CLI checks this with `lsof`. On Linux it looks through `/proc/*/fd`. For each running session, the CLI runs `HC_SESSION=<session> hc ls --json`. A terminal that `hc ls` does not list is closed. A stopped session has no open terminals. Everything that a closed terminal started is left over. The CLI does not run `hc ls` for a stopped session, because `hc ls` would start its core.
3. **Make items.** Shells, `gitstatusd` and the agent itself (for example `claude`, `codex`, `gemini`, `opencode`, `aider`) belong to the terminal. The CLI hides them. The programs that they start are the items. An item is the top process plus all its marked child processes. Chrome starts its crash handlers as detached processes. The CLI puts them into the same item as the browser that runs from the same `.app`.
4. **Add folders and ports.** The CLI finds the folder of each item and the TCP ports that its processes listen on. On macOS it uses `lsof`. On Linux it reads `/proc/<pid>/cwd`, `/proc/net/tcp` and `/proc/net/tcp6`.
5. **Link containers.** The CLI reads `docker ps` and `docker inspect`. A container belongs to a `docker run` process when this process has the same image in its command line and started within 20 seconds of the container. Then the container is in the same terminal group, and it is left over when that terminal is closed. A `--rm` container without a `docker run` process is left over too: such containers (for example MCP servers that run with `docker run --rm -i`) normally stop with their client. CPU and memory come from `docker stats`.
6. **Remember terminals.** The CLI saves the last known title and folder of each terminal for 14 days. So a closed terminal can still say what it was.
7. **Stop.** `reap` first checks each process again. It refuses a process without the Herdr mark. It refuses a process whose start time changed by more than 3 seconds, because then the process id now belongs to another process. Then it sends `SIGTERM` to all process trees at once. It waits up to 3 seconds. It sends `SIGKILL` to the processes that still run, and checks again after 1 second. It reports each process that did not stop. A zombie process (it ended, but its parent did not collect it yet) counts as stopped. A bad spec gives an error in the results, and the other specs still run. Containers stop with one `docker stop -t 5` call.

The view runs `agent-procs list --json` every 5 seconds. The chip runs it every 30 seconds. Both skip the update while the window is hidden.

## Security

The mods and the CLI run programs on your computer and can stop processes. Read `mods/agent-procs/bin/agent-procs` (about 760 lines), `mods/agent-procs/main.js` (about 440 lines) and `mods/agent-procs-chip/main.js` (about 90 lines) before you install them.

- **Programs it runs:**
  - The mods run the CLI with `/usr/bin/python3` (macOS) or `/usr/bin/env python3` (Linux). They run `/bin/sh` to read `HC_SESSION`. For "Open folder" they run `/usr/bin/open` (macOS) or `xdg-open` (Linux).
  - The CLI runs `hc` and `docker`. On macOS it also runs `ps` and `lsof`. On Linux it reads `/proc` instead.
- **What it reads:** the process list, and the command line and environment of your own processes. Environments can contain secrets. The CLI uses only `HC_TERMINAL_ID` and `HC_TERMINAL_SOCKET`. It does not save or show other variables. But the list shows the full command line of each item, and a command line can contain a secret. It also reads `hc ls`, `docker ps`, `docker inspect`, `docker stats`, the folder names in `~/.local/state/herdr-core`, and `~/.config/agent-procs/config.json`.
- **Files it writes:** only in `~/.cache/agent-procs/`: `docker-stats.json`, `terminals.json` (titles and folders of your terminals, kept 14 days) and `notified.json`. The mods also keep the key `agent-procs.preselect` in Herdr's shared state.
- **What it can stop:** only processes with the Herdr mark, together with all their child processes, and containers that are not protected. In the mods, each stop needs a second click. The CLI stops at once, and `--force` also stops protected containers.
- **Network:** none. Docker uses its local socket.

## Limits

- macOS and Linux only. The Linux support was tested only in a container, not with a real Herdr Linux window.
- On Linux, CPU % is the average over the full life of the process, not the current load. On macOS it is the value from `ps`.
- On Linux, a detached process can have `systemd --user` as its parent instead of process 1. The CLI treats both as detached.
- The CLI does not know about `HC_SOCKET` or a `socket` setting in the core config. It finds sessions only as folders in `${XDG_STATE_HOME:-~/.local/state}/herdr-core`.
- macOS hides the environment of its own system programs (for example `/bin/sleep` and `/bin/sh`). These never have the Herdr mark, so the list does not show them. Normal programs, for example `java`, `node`, Chrome and `docker`, have the mark. Linux does not hide the environment of your own processes.
- Processes that you started outside Herdr terminals are not in the list. Their `docker run` containers are not linked to a terminal.
- A `--rm` container needs a `docker run` process with the Herdr mark. If another program started it (for example an IDE, another terminal app, or a library that talks to the Docker API), the list calls it left over, also while it is in use.
- Memory is RSS (resident memory). Memory that processes share is counted once for each process. So programs with many processes, for example browsers, show more memory than they really use.
- The link between a container and its `docker run` process is a guess from the image and the start time. Two `docker run` calls with the same image within 20 seconds can be linked the wrong way.
- Testcontainers containers are not linked to the Java process that started them. They show under "Other containers".
- Only this computer. Remote machines are not covered.
- If `hc ls` fails for a session, the list shows "Not reachable: …". The tool then calls nothing in that session left over.
- The view updates every 5 seconds, and the chip every 30 seconds. Both skip updates while the window is hidden. `docker stats` values can be up to 30 seconds old.
- Container names that Docker made up (for example `quirky_hopper`) show the image name instead. A name of your own with the same form (lowercase letters, one `_`, lowercase letters) shows the image name too.
- Herdr writes `jsconfig.json` and `gpui-kit.d.ts` into a mod folder. They help your editor and are not part of the mod. `.gitignore` excludes them.

## Troubleshooting

**The list shows "agent-procs: … No such file or directory".**
- The CLI is not at `<app home>/mods/agent-procs/bin/agent-procs`. This happens when the `agent-procs` mod folder has another name, or the `bin` file is missing. Give the CLI path in the `bin` prop of both mods.

**"update failed" at the top.**
- Run `~/.config/herdr-app/mods/agent-procs/bin/agent-procs list` in a terminal and read the error.
- macOS: check that `/usr/bin/python3` works. On a new Mac, it asks you to install the Command Line Tools.
- Linux: check that `python3` is in the `PATH` that the Herdr app gives to mods. If it is not, give its full path in the `python` prop.

**"Docker is not reachable: containers are not shown."**
- Docker Desktop (or your Docker engine) does not run, or `docker` is not in `~/.local/bin`, `/opt/homebrew/bin` or `/usr/local/bin`.

**A program is not in the list.**
- It was started outside a Herdr terminal, or it is a macOS system program (see [Limits](#limits)).
- It is in a shell terminal without an agent. Click **Include shell terminals**.
- It is a shell, `gitstatusd` or an agent. The list hides these.

**"process … was not started in a Herdr terminal" or "is a different process now".**
- The process id now belongs to another process. Click **Refresh** and try again.

**"… is protected".**
- The container matches a pattern in `~/.config/agent-procs/config.json`, or it is a Compose container. Use `agent-procs stop <name> --force`.

**`cmd-shift-k` does nothing.**
- Check the line in the window's `keys.json`. Each app home has its own `keys.json`.
- Restart the app. Herdr finds a new mod folder only when the app starts.
- Use the command palette instead.

**The chip does not show.**
- Check that the layout has the chip block and that the window shows this layout.
- Run `herdr-app check <app home>/mods/agent-procs-chip`.

## Uninstall

1. Delete the mod links (or folders) in each app home:

   ```sh
   rm ~/.config/herdr-app/mods/agent-procs ~/.config/herdr-app/mods/agent-procs-chip
   ```

2. Remove the line `"cmd-shift-k": "mod.open:agent-procs"` from your `keys.json`.
3. Remove the `agent-procs-chip` block from your layout. If you added a `status-row`, you can put the single `status` block back.
4. Delete the CLI link (if you made one), the cache and the config:

   ```sh
   rm -f ~/.local/bin/agent-procs
   rm -r ~/.cache/agent-procs ~/.config/agent-procs
   ```

5. Delete the clone: `rm -rf ~/herdr-agents-resources`.

## License

MIT. See [LICENSE](LICENSE).
