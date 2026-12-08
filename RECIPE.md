# Agent processes

A list of the processes and Docker containers that agents in Herdr terminals started, with CPU, memory, running time and ports. An *item* is one row: a process tree or a container. An item is **left over** when nothing uses it any more: its terminal is closed, or it is a `--rm` container without its `docker run` client. Left-over items come first and stop with two clicks. A chip in the status bar shows the left-over memory, gives an alert when it passes 200 MB, and opens the list with the left-over items selected. Three parts: a Python CLI (`mods/agent-procs/bin/agent-procs`) that collects the data and stops items, a view mod (`agent-procs`) and a status-bar chip mod (`agent-procs-chip`). Both mods only call the CLI.

![Agent processes](preview.png)

## What you see

### The view (`agent-procs`)

A popup (dialog overlay, 1000px wide, 0.8 of the window height) or a tab pane. Background `background`, text `foreground`, 12.5px. Top to bottom:

1. **Header row.** 42px high, padding 14px side, 10px gap, bottom border `border`. Left to right:
   - "Agent processes", semibold.
   - "You can free <mem>", 11px `muted`: the memory of all items that are not protected. Tooltip "<n> items in total. Protected containers (<mem>) are not counted."
   - A spacer.
   - Only when items are selected: "<n> selected · <mem>" 11px, a strong bulk button "Stop selected", and a button "Clear" (tooltip "Esc").
   - A status text, 92px wide, right-aligned, 10.5px: "update failed" in `ansi1`; else in `dim`: "loading…" before the first data, "updated now" under 3s, "updated <n>s ago".
   - Button "Include shell terminals": on when `--all` is used. Tooltip "Also show programs you started yourself in shell terminals, e.g. an editor (key: a)".
   - Button "Refresh". Tooltip "Update and sort by memory again (key: r)".
2. **Message lines** (each only when needed), 11px, padding 14px side:
   - "agent-procs: <last line of the error>" in `ansi1`;
   - "Docker is not reachable: containers are not shown." in `dim`;
   - "Not reachable: <sessions>. Their processes are not marked as left over." in `dim`.
3. **List.** Fills the rest, scrolls with a vertical scrollbar, padding 8px, 1px gap. Every row has max width 1240px.
   - **Column heads:** 22px high, padding left 11px, right 6px, 8px gap, 10.5px `dim`. A 14px spacer; "Name" (fills); "Why it is here" (150px); "CPU" (52px), "Memory" (68px), "Running" (60px), right-aligned; a 70px spacer. "Name", "CPU", "Memory" and "Running" are clickable (hover `foreground`). The active one is `foreground` with " ▾". In sorted mode "Name" reads "Name  (back to groups)".
   - **Section head:** 32px high, padding 6px side and 6px top, 8px gap. Title semibold, then a note 11px `dim` (truncated), then an element on the right.
   - **Item row:** 28px high, padding left 8px, right 6px, 8px gap, radius 6px. Left border 3px: `ansi1` if left over, else `selected` if selected, else `background`. Background `selected` if selected, `hover` if under the cursor, else `background`; hover `hover`. The cursor row has a 1px `accent` border. Children:
     - **Box:** 14px, radius 3px, 1px border (`accent` if selected, else `border`), background `accent` if selected else `background`, "✓" in `background`, 10px. Only on items that can stop.
     - **Name** (fills, tooltip with the command, "folder: <cwd>", "pid <pid> + <n> child process(es)", "container <id>" and, for protected items, a protection note): the name, max 260px, truncated, `foreground`, plus " ×<count>" when the item has more than one process; up to 3 port tags ":<port>" (10px, padding 4px, radius 3px, background `raised`, text `accent`); then the detail, `dim`, truncated: context and detail (or folder) joined by "  ·  ".
     - **Why:** 150px, 11px, truncated. "failed: <error>" in `ansi1` (tooltip: the error), else the reason, in `foreground` if left over, else `dim`.
     - **CPU** "<n>%" or "–", **Memory**, **Running**: right-aligned, `muted`; CPU from 50% and memory from 500MB in semibold `foreground`.
     - **Action**, 70px: "protected" (10px `dim`), or "Stopping…" (11px `dim`), or a button 22px high, radius 5px, 11px: "Kill" (process) or "Stop" (container). Background `raised` with `muted` text; `selected` with `foreground` text if left over; when armed: "Sure?", background `ansi1`, text `background`, semibold.
   - **Terminal head:** 30px high, padding 6px side, 8px gap, radius 6px. "<session> · <terminal>" semibold; title or folder in `muted`, truncated; a status tag (10.5px, padding 5px, radius 4px, background `raised`; text `working`, `blocked` or `done` for these statuses, else `dim` (for example `idle`); no tag when the terminal has no status; "session not reachable" for an unreachable session); the agent name 11px `dim`; a bulk button "Stop all but MCP"; the memory sum (68px).
   - **Fold row:** 24px high, padding left 30px, 6px gap, radius 6px, 11px `dim`, hover `hover`. "▸" closed, "▾" open.
   - Empty list: "Nothing is running from agents. All clean." (`dim`). No data yet: "Loading…".
4. **Details panel** (only when a row is under the cursor). Max height 220px, padding 14px × 10px, 4px gap, top border `border`, background `raised`, 11.5px.
   - **First row:** name (12.5px semibold, " ×<count>"), the reason (`ansi1` if left over, else `dim`), a spacer, then the buttons:
     - "Copy command" (tooltip "key: c");
     - "Copy PID" or "Copy ID";
     - "Open folder" (when the item has a folder; tooltip: the path; runs `/usr/bin/open <folder>` on macOS, `/usr/bin/env xdg-open <folder>` on Linux);
     - "Show agent" (when the terminal is live and in this window's session; runs `agent.focus`);
     - "Kill" or "Stop" (background `background`; armed: "Sure?" on `ansi1`);
     - "×" (`dim`, tooltip "Esc"): clears the cursor.
   - **Label lines** (label 72px `dim`, value `foreground`). Lines without a value are left out.
     - Command, in "JetBrains Mono", 11px.
     - Folder.
     - Terminal: "<session> · <terminal> · <title>", or "… · closed, was: <title>".
     - Process: "pid <pid> + <n> child process(es) · started YYYY-MM-DD HH:MM · <kind>" (local time).
     - Container: "<id> · <detail>".
     - Ports: ":<p>  :<p>".
     - Protected: "never stopped from here; see ~/.config/agent-procs/config.json, or use the CLI with --force".
5. **Footer.** 24px high, padding 14px side, 14px gap, top border `border`, 10.5px `dim`: "click a row for details", "↑↓ move", "space select", "x stop (twice to confirm)", "c copy command", "r refresh", "esc clear / close".

**Plain button:** 22px high, padding 8px side, radius 5px, 11px; background `raised` with `muted` text (on: `selected` with `foreground`); hover `hover`. **Bulk button:** the same shape; background `raised` with `muted` text, or `ansi1` with `background` text when strong or armed; armed text: "Sure? Stop <n> items · <mem>", semibold; tooltip: one line "<name> · <mem>" per item. A bulk button is not drawn when none of its items can stop.

**Numbers:** memory "<n> MB" (rounded) or "<n.n> GB" from 1024MB, "–" when unknown. Running time "<d>d <h>h", "<h>h <m>m", "<m>m" or "<s>s".

### The chip (`agent-procs-chip`)

Fills its layout block. Padding 10px side, 6px gap, background `chrome`, top border `border`, 11.8px `muted`, pointer cursor. A 6px round dot: `ansi1` if items are left over, else `blocked` after a failed update, else `dim`. Then a truncated text (hover `foreground`):

- "processes…" before the first data; "processes: error" if the first update failed;
- "<n> left over · <mem>" in `foreground` when items are left over;
- else "processes · <mem>": the memory of all items that are not protected.

Tooltip: "Left over (nothing uses them any more):" plus one line "<name> · <mem>" per item and "Click to open Agent processes with them selected.", or "Memory used by what agents started. Click to open Agent processes."

## How it behaves

### The view

- **Open:** key `cmd-shift-k` (`mod.open:agent-procs` in the `global` section of `keys.json`), the palette entries "Agent processes: show as a popup" (`mod.open`) and "Agent processes: open in a new tab" (`tab.new` with `mod: "agent-procs"`, `name: "Processes"`), the chip, or `herdr-app do mod.open --name agent-procs`. `mod.open` toggles: a second call closes the popup.
- **Props:** `bin` (CLI path), `python` (the Python program), `sort` (`"cpu"`, `"mem"` or `"age"`: start in sorted mode), `show` (an item id: start with the cursor on it and scroll to it).
- **Start:** take the preselect (see the chip) if its `until` is in the future, and clear the shared key. Load at once. Then load every 5s while `window()?.visible !== false`. Focus the view after 300ms. Read this window's session once with `/bin/sh -c 'printf %s "${HC_SESSION-}"'`; empty means `default`.
- **Load:** `<python> <bin> list --json [--all]`, timeout 25s. One load at a time. A load that is asked for during a load runs when that load ends. On exit 0, parse the JSON; after the first good load, select the preselected ids (only items that can stop). Otherwise the error is the last line of stderr (or stdout, or "exit <code>").
- **Groups** (default mode), in this order:
  1. "Left over": all left-over items of all terminals and the left-over containers. Note "<n> items · <mem> · nothing uses them any more". Right: strong bulk button "Stop all left over · <mem>". Row context: "<session> · <terminal> · was: <title>".
  2. "In use" (note "started from Herdr terminals that are still open"), then per terminal its head and the items that are not left over. Helpers below 300MB and below 50% CPU go into a fold row "▸ <n> MCP servers / helpers · <mem>". The bulk button "Stop all but MCP" takes every item of the terminal except kind `helper`. If the terminal is live and in this window's session, the head is clickable (tooltip "Show this agent") and runs `agent.focus` with its terminal id; another live terminal has the tooltip "Open the <session> window to go to this terminal".
  3. "Other containers" (note "not started from a Herdr terminal", right: the memory sum): containers that are not left over. Protected ones go into a fold row "▸ <n> protected containers · <mem> · largest: <name> <mem>".
- **Row order:** in groups, a row keeps the place it got first (first seen in order of memory, largest first). Refresh (button or `r`) forgets the places, so the rows sort by memory again.
- **Sorted mode:** a click on CPU, Memory or Running shows the section "Everything, by <CPU|memory|running time>" (note "<n> items · click Name to group again") and all items, largest first, with context "<session> · <terminal>" or "container". A click on the active head or on Name goes back to groups.
- **Cursor and details:** a row click moves the cursor to it, or clears it if it is there already. The details panel shows the cursor row. A cursor id that is no longer in the data is cleared (except the `show` prop's id). Only key moves scroll the list.
- **Select:** the box or `space` toggles an item that can stop. Protected items cannot be selected. Selected and failed ids that are no longer in the data are dropped.
- **Confirm:** a stop needs two activations of the same target within 4s. The first one arms it: one target at a time, and a timer clears the armed look after 4s. Targets: an item id, "selected", "leftover-all" or "all-<terminal key>".
- **Stop:** `<python> <bin> reap <spec>...`, timeout 90s; spec `p<pid>@<start>` for a process, `c<id>` for a container. Items that cannot stop or are already stopping are skipped. During the call the row shows "Stopping…". After it: a failed item shows "failed: <error>"; a stopped item stays hidden until a list with `at` later than the stop arrives. A notification: success "Stopped <name | n items>", body "About <mem> freed" plus " · <n> needed SIGKILL"; else "Stopped <stopped> of <n>" with the errors, level `warning` (some stopped) or `error`. Then load again.
- **Keys** (stop propagation when handled): Down/`j` and Up/`k` move the cursor (to the first row if there is none); `c` copies the cursor row's command; `space` selects; `x`, `backspace`, `delete` arm or confirm a stop of the selection, or of the cursor row if nothing is selected; `enter` only confirms an armed stop; `r` refreshes; `a` toggles shell terminals and loads; `escape` clears an armed stop and the selection, else the cursor, else closes the overlay (only in a popup).
- In `checking()` mode, run nothing.

### The chip

- **Props:** `bin`, `python`, `alertMb` (default 200), `every` (default 30000 ms).
- **Poll:** at start, then every `every` ms while the window is visible. One poll at a time. `<python> <bin> list --json`, timeout 25s. Left over = all items with `leftover`. A failed poll keeps the last data.
- **Alert:** after each good poll, run `claim` with the ids of the left-over items if their memory is `alertMb` or more, else with no ids. If `claim` returns new ids: write the preselect, then notify with title "Agents left <mem> running", body "<up to 3 names of the new items>[ and <n> more]. Nothing uses them any more.", level `warning`, timeout 15000, action `mod.open` with `{name: "agent-procs"}`.
- **Click:** if items are left over, write the preselect. Then run `mod.open` with `{name: "agent-procs"}`.
- **Preselect:** shared key `agent-procs.preselect` = `{ids, until: now + 60000}`. `mod.open` takes no props, so the ids go through shared state.

## Built from

- **Files:** `mods/agent-procs/bin/agent-procs` (Python 3, standard library only, executable); `mods/agent-procs/mod.json` and `main.js`; `mods/agent-procs-chip/mod.json` and `main.js`; `keys.json` with `{"global": {"cmd-shift-k": "mod.open:agent-procs"}}`.
- **mods/agent-procs/mod.json:** `"place": "none"`, `"title": "Agent processes"`, `"overlay": {"kind": "dialog", "width": 1000, "height": 0.8}`, and two `palette` entries with the words "processes procs agents running kill stop docker containers memory cpu resources leftover": "Agent processes: open in a new tab" (command `tab.new`, args `{"mod": "agent-procs", "name": "Processes"}`) and "Agent processes: show as a popup" (command `mod.open`, args `{"name": "agent-procs"}`).
- **mods/agent-procs-chip/mod.json:** `{"place": "none", "title": "Agent processes chip"}`. It shows only in a layout block `{"id": "agent-procs-chip", "type": "block", "size": {"px": 160}, "content": {"mod": "agent-procs-chip"}}` in the status row.
- **View main.js:** a `View` subclass (default export). Imports: `View`, `div` from `gpui-kit`; `v_flex`, `h_flex`, `Scrollbar`, `ScrollHandle` from `gpui-base`; `exec`, `home`, `theme`, `props`, `run`, `notify`, `checking`, `closeOverlay`, `window`, `shared`, `setShared` from `herdr`. State: data, error, loading and again flags, `all`, load time, open folds, armed target and its timer, busy ids, stopped ids with time, failed ids with error, selection (id → item), row places, cursor, visible rows, session, sort, scroll handle, focus handle. Rows are direct children of the scroll area, so `scroll_to_item` can reach them; a `WeakMap` maps a row element to its item id.
- **Chip main.js:** a `View` subclass. Imports: `View`, `div` from `gpui-kit`; `h_flex` from `gpui-base`; `exec`, `home`, `theme`, `props`, `run`, `notify`, `checking`, `window`, `setShared` from `herdr`. State: left-over count, memory and items; free memory; failed; busy.
- **CLI paths:** state `${XDG_STATE_HOME:-~/.local/state}/herdr-core`; config `~/.config/agent-procs/config.json` (`protected`: list of `fnmatch` patterns on the container name, default `[]`; `protect_compose`, default `true`); cache `~/.cache/agent-procs/`: `docker-stats.json` (max age 30s), `terminals.json` (last title, folder and agent of each `<session>/<terminal>`, kept 14 days), `notified.json`. `PATH` for child programs: `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, `/bin`, `/usr/sbin`, `/sbin` (the app gives mods a minimal `PATH`).
- **CLI commands:** `list [--json] [--all] [--no-docker]` (also the default); `watch [--all]` (table every 3s); `kill <pid> [--start <epoch>]`; `stop <container> [--force]`; `reap <spec>... [--force]`; `claim <id>...`. `kill`, `stop` and `reap` print JSON and exit 1 on failure. Bad usage prints the help and exits 2.
- **Collect** (`list`):
  1. macOS: `ps -x -o pid=,ppid=,pcpu=,rss=,etime=,comm=`; start = now − elapsed time. Linux: every `/proc/<pid>/stat` owned by you; start = boot time (`btime` in `/proc/stat`) + field 22 / clock ticks; CPU = total CPU time / age (a life-time average); RSS = field 24 × page size; comm = the target of `/proc/<pid>/exe`, else the name in the stat line.
  2. Running cores: a running core keeps its `<state>/<name>/core.lock` open. macOS: `lsof -Fn <locks>`. Linux: `readlink` of every `/proc/*/fd/*`. A stopped session gets no live terminals and no `hc ls` call, because `hc ls` starts a stopped core. For each running session: `HC_SESSION=<name> hc ls --json` (timeout 5s). The `terminals` list, by `address`, is the live terminals; a failure maps the session to "not reachable".
  3. For each process (not the CLI and its parent), read argv and the environment. macOS: `sysctl` `{CTL_KERN, KERN_PROCARGS2, pid}` through `ctypes`, 1MB buffer. Parse argc, the exec path, argv, then every later `KEY=value` string (do not stop at empty strings: programs that set their own title overwrite argv with NULs). Linux: `/proc/<pid>/cmdline` and `/proc/<pid>/environ`, split at NUL. Marked = `HC_TERMINAL_ID` is set and `HC_TERMINAL_SOCKET` contains `/herdr-core/`; session = the path part after `/herdr-core/`.
  4. Hidden: basename in `zsh -zsh bash -bash sh fish dash login tmux`, starting with `gitstatusd`, or an agent (comm or argv[0..1] basename in `claude codex gemini opencode pi amp cursor-agent aider`, or "claude-code" in argv[0..1]). Each shown process goes to its highest shown marked ancestor (walk up through marked parents). A detached root that runs from the same bundle (the `.app` on macOS, else the program's folder) as another root of the same terminal joins that root.
  5. Folders and ports. macOS: `lsof -a -d cwd -Fpn -p <roots>` for folders; `lsof -nP -iTCP -sTCP:LISTEN -Fpn` for ports. Linux: `readlink /proc/<pid>/cwd`; ports from `/proc/net/tcp` and `/proc/net/tcp6` rows in state `0A` (LISTEN), matched to `socket:[<inode>]` links in `/proc/<pid>/fd`.
  6. Kind: `detached` (parent is 1, or on Linux a `systemd`/`init` process, for example `systemd --user`), `helper` ("mcp" in comm or argv, or the parent is a marked agent), else `job`. Reason: "terminal closed", "parent exited", "MCP server", "agent helper", "started in terminal".
  7. Docker: `docker ps -q --no-trunc` and `docker inspect`; `docker stats --no-stream --format '{{json .}}'` only when containers run. A `docker run` root (argv[1] = `run`) links the container whose image is one of its argv and whose `Created` is within 20s of its start, nearest first, one container per client. Not linked: left over if `AutoRemove`, not compose and not protected ("client gone (--rm)").
  8. Terminals: live, closed (session reachable, terminal not in `hc ls`) or unknown. Without `--all`, a live terminal whose `agent` is a shell name is dropped. Items sort by memory; terminals sort closed first, then by memory; containers: left over first, protected last, then by memory.
- **Data contract** (`list --json`): `{at, sessions: {<name>: reachable}, docker: true | false | null, terminals: [{key, session, terminal, state: "live" | "closed" | "unknown", agent, status, where, cwd, mem_mb, items}], containers: [item], totals: {items, mem_mb, leftover, leftover_mem_mb, killable_mem_mb, protected_mem_mb}}`. Process item: `{type: "process", kind, reason, id: "p<pid>", pid, start, name, detail, cmd, cwd, ports, cpu, mem_mb, count, age_s, leftover, container?}`. Container item: `{type: "container", kind: "container", id: <12 chars>, name, detail, cmd, reason, ports, cpu, mem_mb, count: 1, age_s, protected, auto_remove, leftover}`. `mem_mb` is the RSS sum; `cwd` starts with `~` under the home folder; `docker` is `null` with `--no-docker`.
- **Reap:** processes first: refuse a pid without the mark (`HC_TERMINAL_ID`, and `/herdr-core/` in `HC_TERMINAL_SOCKET`) or whose start differs by more than 3s; a missing pid is "already gone" (ok). The tree is the pid plus all its descendants by parent id (all own processes, marked or not). `SIGTERM` to every tree at once, wait up to 3s (check every 0.2s), `SIGKILL` the rest, wait 1s, report any pid still alive. Containers: match by id prefix or exact name; skip protected ones without `--force`; one `docker stop -t 5`; delete the stats cache. Result: `{ok, stopped, failed, forced, errors, results: [{spec, ok, error?, note?, forced?}]}`.
- **Claim:** return the ids that are not in `notified.json`, then write exactly the given ids (atomic: temp file and rename).
- **CLI path:** `<bin>` is the `bin` prop, else `${appHome()}/mods/agent-procs/bin/agent-procs`. Both mods use this path.
- **Python:** `<python>` is the `python` prop, else `/usr/bin/python3` on macOS; on Linux (`window().platform === "linux"`) run `/usr/bin/env python3 <bin> …`.
- **Programs run:** mods: `<python>`, `/bin/sh`, `/usr/bin/open` (macOS) or `xdg-open` (Linux); CLI: `hc`, `docker`, and on macOS `ps` and `lsof` (Linux reads `/proc`). No network.

## Watch out

- **`hc ls` starts a stopped core.** Never call it for a session whose `core.lock` is not open, or every poll starts the stopped sessions again.
- **Unreadable `reap` output:** treat every item as failed. Only a result with `ok` for an item proves that it stopped.
- **macOS hides the environment** of its own platform binaries (`/bin/sleep`, `/bin/sh`), so they never carry the mark. Normal programs do. Linux does not hide it.
- **Zombies:** a process in state `Z` counts as stopped (Linux: `/proc/<pid>/stat`; macOS: `ps -o state=`).
- **Bad reap specs:** a spec that is not `p<pid>@<start>` or `c<id>` gives an error result; the other specs still run.
- **PID reuse:** always pass the start time to `reap`. Start times come from `etime`, so allow a few seconds.
- **Two clicks:** the first activation must only arm. Keep the row order fixed between refreshes, or a row can move under the second click.
- **`mod.open` takes no props:** use the shared key for the preselect, with a short `until`.
- **One alert for many windows:** each window runs its own chip; `claim` in a shared file stops duplicate alerts.
- **RSS** counts shared memory once per process, so browsers look larger than they are.
- **Testcontainers** containers have no `docker run` client and are not linked to their Java process.
- **A new mod folder** is found only at app start (`app.restart` keeps terminals running). Each app home needs its own copy or link.
- Herdr's shipped layouts are read-only: the chip needs a cloned layout (`layout.clone`). This package ships no layout: add the chip block to the person's own layout.
- **The CLI lives in the `agent-procs` mod folder,** because an install copies only `mods/<name>/`. If that folder gets another name (a name clash), set the `bin` prop of both mods. To use the CLI in a terminal, link it into `~/.local/bin`.

## Done when

1. `herdr-app check` passes for both mod folders.
2. `cmd-shift-k`, both palette entries and the chip open the view; Esc closes the popup when nothing is selected and no row is under the cursor.
3. A test program that is not a macOS system binary (for example `node -e 'setInterval(()=>{},1e3)' &`), started in a Herdr terminal, shows under "In use" in that terminal. After the terminal closes, it shows under "Left over" with "terminal closed".
4. `docker run --rm <image> sleep 600` (in the foreground, so the client stays) from a Herdr terminal shows the container as "docker run (pid …)" in that terminal. A `docker run --rm -d` container has no client after the start, so it shows as "client gone (--rm)".
5. Kill asks "Sure?" and stops only on a second click within 4s; the notification reports the freed memory.
6. A container that matches a `protected` pattern shows "protected", has no box and no button, and `agent-procs stop <name>` refuses it without `--force`.
7. The chip shows "<n> left over · <mem>" with a red dot, gives one alert per new left-over item at 200MB or more (also with several windows), and a click opens the view with those items selected.
