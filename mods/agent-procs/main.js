// agent-procs: a Herdr tab or popup that lists what agents in Herdr terminals keep running
// (processes, MCP servers, `docker run` containers) with CPU, memory, age and ports, and stops
// it, one by one or in bulk. Left-over work (closed terminals, `--rm` containers without a
// client) comes first. Data comes from the `agent-procs` command (bin/agent-procs in this folder).
// Open it from the palette ("Agent processes"), or `herdr-app do mod.open --name agent-procs`.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { exec, home, appHome, theme, props, run, notify, checking, closeOverlay, window, shared, setShared } from "herdr";

// Ids that agent-procs-chip asks to have selected when this view opens: { ids, until }.
const PRESELECT = "agent-procs.preselect";
const REFRESH_MS = 5000;
const CONFIRM_MS = 4000;
const HEAVY_MB = 300;        // a helper this big is shown outside its fold
const BIG_MB = 500;          // memory shown in bold from here
const LIST_MAX_W = 1240;     // why: in a wide tab the numbers drift far from the names

// why: the CLI ships inside the agent-procs mod folder, so copying mods/ installs it too.
const bin = () => props()?.bin ?? `${appHome()}/mods/agent-procs/bin/agent-procs`;
// why: macOS always has /usr/bin/python3; on Linux the path varies, so env finds python3 on PATH.
// props.python overrides both.
const cli = (args, opts) => {
  const py = props()?.python ?? (window()?.platform === "linux" ? null : "/usr/bin/python3");
  return py ? exec(py, [bin(), ...args], opts) : exec("/usr/bin/env", ["python3", bin(), ...args], opts);
};
const sum = (items) => items.reduce((n, i) => n + (i.mem_mb ?? 0), 0);
const spec = (i) => (i.type === "container" ? `c${i.id}` : `p${i.pid}@${i.start}`);
const stoppable = (i) => !i.protected;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function mem(mb) {
  if (mb == null) return "–";
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function age(s) {
  if (s == null) return "–";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
}

const SORTS = { cpu: (i) => i.cpu ?? 0, mem: (i) => i.mem_mb ?? 0, age: (i) => i.age_s ?? 0 };
const SORT_NAMES = { cpu: "CPU", mem: "memory", age: "running time" };

function when(epoch) {
  const d = new Date(epoch * 1000), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const largest = (items) => items.reduce((a, b) => ((b.mem_mb ?? 0) > (a?.mem_mb ?? 0) ? b : a), null);

export default class AgentProcs extends View {
  init(_props, cx) {
    Object.assign(this, {
      data: null, error: null, loading: false, again: false, all: false, loadedAt: 0,
      open: new Set(), armed: null, armTask: null, busy: new Set(), gone: new Map(), failed: new Map(),
      selected: new Map(), seq: new Map(), nextSeq: 0, cursor: null, visible: [], session: null,
      // Optional props: sort ("cpu" | "mem" | "age") opens the flat view; show (an item id) opens its details.
      sort: SORTS[props()?.sort] ? props().sort : null, scrollTo: Boolean(props()?.show),
    });
    this.cursor = props()?.show ?? null;
    const pre = shared(PRESELECT);
    this.preselect = pre && pre.until > Date.now() ? new Set(pre.ids) : null;
    if (pre && !checking()) setShared(PRESELECT, null);
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.load(cx);
    cx.timer.every(REFRESH_MS, (next) => { if (window()?.visible !== false) this.load(next); });
    cx.timer.after(300, () => this.handle.focus());
    cx.spawn(async (later) => {
      const r = await exec("/bin/sh", ["-c", 'printf %s "${HC_SESSION-}"'], { timeout: 5000 }).catch(() => null);
      this.session = (r?.stdout ?? "").trim() || "default";
      later.notify();
    });
  }

  // One load at a time; a load asked for while one runs starts when it ends, so the list
  // after a stop is never an older one.
  load(cx) {
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    this.again = false;
    cx.spawn(async (later) => {
      const r = await cli(["list", "--json", ...(this.all ? ["--all"] : [])], { timeout: 25000 })
        .catch((e) => ({ code: -1, stdout: "", stderr: String(e) }));
      this.loading = false;
      if (r.code === 0) {
        try { this.data = JSON.parse(r.stdout); this.error = null; this.loadedAt = Date.now(); } catch (e) { this.error = `Unreadable output: ${e}`; }
        if (this.data && this.preselect) {
          for (const i of [...this.data.terminals.flatMap((t) => t.items), ...this.data.containers]) if (this.preselect.has(i.id) && stoppable(i)) this.selected.set(i.id, i);
          this.preselect = null;
        }
      } else {
        this.error = (r.stderr || r.stdout || `exit ${r.code}`).trim().split("\n").pop();
      }
      if (this.again) this.load(later);
      later.notify();
    });
  }

  // why: stopping cannot be undone, so the first click or key only arms; a second within
  // CONFIRM_MS confirms. A timer takes the armed look away when the time is over.
  confirmed(key, cx) {
    if (this.armed?.id === key && Date.now() < this.armed.until) { this.disarm(); return true; }
    this.disarm();
    this.armed = { id: key, until: Date.now() + CONFIRM_MS };
    this.armTask = cx.timer.after(CONFIRM_MS, (later) => { if (this.armed?.id === key) { this.armed = null; later.notify(); } });
    cx.notify();
    return false;
  }

  disarm() {
    this.armed = null;
    this.armTask?.cancel?.();
    this.armTask = null;
  }

  isArmed(key) {
    return this.armed?.id === key && Date.now() < this.armed.until;
  }

  // Stops many items with one `agent-procs reap` call. Stopped rows stay hidden until a list
  // collected after the stop arrives; failed rows show their error inline.
  reap(items, cx) {
    items = items.filter((i) => stoppable(i) && !this.busy.has(i.id));
    if (!items.length) return;
    for (const i of items) { this.busy.add(i.id); this.selected.delete(i.id); this.failed.delete(i.id); }
    cx.notify();
    cx.spawn(async (later) => {
      const r = await cli(["reap", ...items.map(spec)], { timeout: 90000 }).catch((e) => ({ code: -1, stdout: "", stderr: String(e) }));
      let res;
      try { res = JSON.parse(r.stdout); } catch { res = { ok: false, stopped: 0, failed: items.length, errors: [r.stderr.trim() || `exit ${r.code}`], results: [] }; }
      const at = Math.floor(Date.now() / 1000);
      for (const i of items) {
        this.busy.delete(i.id);
        // why: without a result for an item (unreadable output), nothing proves it stopped.
        const mine = (res.results ?? []).find((x) => x.spec === spec(i));
        const err = mine ? (mine.ok ? null : mine.error) : res.errors?.[0] ?? "no result";
        if (err) this.failed.set(i.id, err); else this.gone.set(i.id, at);
      }
      const what = items.length === 1 ? items[0].name : plural(items.length, "item");
      const extra = res.forced ? ` · ${res.forced} needed SIGKILL` : "";
      notify(res.ok
        ? { title: `Stopped ${what}`, body: `About ${mem(sum(items))} freed${extra}`, level: "success" }
        : { title: `Stopped ${res.stopped ?? 0} of ${items.length}`, body: res.errors.join("\n"), level: res.stopped ? "warning" : "error" });
      this.load(later);
      later.notify();
    });
  }

  select(item, cx) {
    this.cursor = item.id;
    if (stoppable(item)) {
      if (this.selected.has(item.id)) this.selected.delete(item.id); else this.selected.set(item.id, item);
    }
    cx.notify();
  }

  toggle(key, cx) {
    if (this.open.has(key)) this.open.delete(key); else this.open.add(key);
    cx.notify();
  }

  // why: rows keep the place they first got, so a refresh never moves a row between the
  // first and the second click. Refresh sorts again by memory.
  ordered(items) {
    for (const i of [...items].sort((a, b) => (b.mem_mb ?? 0) - (a.mem_mb ?? 0))) if (!this.seq.has(i.id)) this.seq.set(i.id, this.nextSeq++);
    return [...items].sort((a, b) => this.seq.get(a.id) - this.seq.get(b.id));
  }

  key(e, cx) {
    const ids = this.visible.map((i) => i.id);
    const at = ids.indexOf(this.cursor);
    const current = this.visible[at];
    const k = e.keystroke;
    if (k === "down" || k === "j") { this.cursor = ids[Math.min(ids.length - 1, at + 1)] ?? ids[0]; this.scrollTo = true; }
    else if (k === "up" || k === "k") { this.cursor = ids[Math.max(0, at - 1)] ?? ids[0]; this.scrollTo = true; }
    else if (k === "c" && current) cx.write_to_clipboard(current.cmd ?? current.name);
    else if (k === "space" && current) return this.select(current, cx);
    else if (k === "x" || k === "backspace" || k === "delete" || k === "enter") {
      // With a selection the keys act on it; otherwise on the row under the cursor.
      const items = this.selected.size ? [...this.selected.values()] : current ? [current] : [];
      const key = this.selected.size ? "selected" : current?.id;
      if (!key || !items.some(stoppable)) return;
      if (k === "enter" && !this.isArmed(key)) return;
      if (this.confirmed(key, cx)) this.reap(items, cx);
      return;
    } else if (k === "r") { this.seq.clear(); this.load(cx); }
    else if (k === "a") { this.all = !this.all; this.load(cx); }
    else if (k === "escape") {
      if (this.armed || this.selected.size) { this.disarm(); this.selected.clear(); }
      else if (this.cursor) this.cursor = null;
      else if (props()?.overlay) closeOverlay(props().overlay);
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  button(id, text, on, action, t, tip) {
    return div().id(id).h(22).px(8).flex_none().flex().items_center().rounded(5).text_size(11).cursor_pointer()
      .bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_click((_e, cx) => action(cx)).child(text);
  }

  // A button that stops a group of items after a confirm click; null when nothing in it can stop.
  bulkButton(key, items, label, t, strong) {
    items = items.filter((i) => stoppable(i) && !this.busy.has(i.id));
    if (!items.length) return null;
    const armed = this.isArmed(key);
    return div().id(key).h(22).px(8).flex_none().flex().items_center().rounded(5).text_size(11).cursor_pointer()
      .bg(armed || strong ? t.ansi1 : t.raised).text_color(armed || strong ? t.background : t.muted)
      .hover((s) => s.bg(armed || strong ? t.ansi1 : t.hover)).when(armed, (el) => el.font_semibold())
      .tooltip(items.map((i) => `${i.name} · ${mem(i.mem_mb)}`).join("\n"))
      .on_click((_e, cx) => { if (this.confirmed(key, cx)) this.reap(items, cx); })
      .child(armed ? `Sure? Stop ${plural(items.length, "item")} · ${mem(sum(items))}` : label);
  }

  num(text, w, t, bold) {
    return div().w(w).flex_none().text_right().text_color(bold ? t.foreground : t.muted).when(bold, (el) => el.font_semibold()).child(text);
  }

  // Column headings; CPU, Memory and Running sort one flat list, Name goes back to groups.
  columns(t) {
    const head = (key, text, w) => {
      const on = this.sort === key;
      return div().id(`sort-${key ?? "groups"}`).when(w != null, (el) => el.w(w).flex_none().text_right()).when(w == null, (el) => el.flex_1())
        .cursor_pointer().text_color(on ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground))
        .tooltip(key ? `List everything by ${SORT_NAMES[key]}, largest first` : "Group by left over / terminal")
        .on_click((_e, cx) => { this.sort = key && this.sort !== key ? key : null; cx.notify(); })
        .child(on ? `${text} ▾` : text);
    };
    return h_flex().h(22).flex_none().pl(11).pr(6).gap(8).items_center().text_size(10.5).text_color(t.dim)
      .child(div().w(14).flex_none()).child(head(null, this.sort ? "Name  (back to groups)" : "Name", null))
      .child(div().w(150).flex_none().child("Why it is here"))
      .child(head("cpu", "CPU", 52)).child(head("mem", "Memory", 68)).child(head("age", "Running", 60))
      .child(div().w(70).flex_none());
  }

  itemRow(i, t, context) {
    this.visible.push(i);
    const picked = this.selected.has(i.id), here = this.cursor === i.id;
    const armed = this.isArmed(i.id), error = this.failed.get(i.id);
    const tip = [i.cmd, i.cwd && `folder: ${i.cwd}`, i.pid && `pid ${i.pid}${i.count > 1 ? ` + ${i.count - 1} child process(es)` : ""}`,
      i.type === "container" && `container ${i.id}`, i.protected && "Protected: never stopped from here (~/.config/agent-procs/config.json; CLI: agent-procs stop <id> --force)"]
      .filter(Boolean).join("\n");
    const box = div().id(`box-${i.id}`).size(14).flex_none().flex().items_center().justify_center().rounded(3).text_size(10)
      .when(stoppable(i), (el) => el.border_1().border_color(picked ? t.accent : t.border).bg(picked ? t.accent : t.background).text_color(t.background).child(picked ? "✓" : "")
        .cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); this.select(i, cx); }));
    const action = i.protected
      ? div().w(70).flex_none().text_size(10).text_color(t.dim).child("protected")
      : this.busy.has(i.id)
        ? div().w(70).flex_none().text_size(11).text_color(t.dim).child("Stopping…")
        : div().id(`act-${i.id}`).w(70).h(22).flex_none().flex().items_center().justify_center().rounded(5).text_size(11).cursor_pointer()
          .bg(armed ? t.ansi1 : i.leftover ? t.selected : t.raised).text_color(armed ? t.background : i.leftover ? t.foreground : t.muted)
          .hover((s) => s.bg(armed ? t.ansi1 : t.hover)).when(armed, (el) => el.font_semibold())
          .on_click((_e, cx) => { cx.stop_propagation(); this.cursor = i.id; if (this.confirmed(i.id, cx)) this.reap([i], cx); })
          .child(armed ? "Sure?" : i.type === "container" ? "Stop" : "Kill");
    const name = h_flex().id(`name-${i.id}`).flex_1().min_w(0).gap(6).items_center().tooltip(tip)
      .child(div().flex_none().max_w(260).truncate().text_color(t.foreground).child(i.name + (i.count > 1 ? ` ×${i.count}` : "")))
      .children((i.ports ?? []).slice(0, 3).map((p) => div().flex_none().px(4).rounded(3).text_size(10).bg(t.raised).text_color(t.accent).child(`:${p}`)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child([context, i.detail || i.cwd].filter(Boolean).join("  ·  ")));
    const why = div().id(`why-${i.id}`).w(150).flex_none().truncate().text_size(11).text_color(error ? t.ansi1 : i.leftover ? t.foreground : t.dim)
      .when(Boolean(error), (el) => el.tooltip(error)).child(error ? `failed: ${error}` : i.reason ?? i.kind);
    const row = h_flex().id(`row-${i.id}`).h(28).flex_none().pl(8).pr(6).gap(8).items_center().rounded(6)
      .border_l(3).border_color(i.leftover ? t.ansi1 : picked ? t.selected : t.background)
      .bg(picked ? t.selected : here ? t.hover : t.background).hover((s) => s.bg(t.hover)).cursor_pointer()
      .when(here, (el) => el.border_1().border_color(t.accent))
      .on_click((_e, cx) => { this.cursor = this.cursor === i.id ? null : i.id; cx.notify(); })
      .child(box).child(name).child(why)
      .child(this.num(i.cpu == null ? "–" : `${i.cpu}%`, 52, t, (i.cpu ?? 0) >= 50))
      .child(this.num(mem(i.mem_mb), 68, t, (i.mem_mb ?? 0) >= BIG_MB))
      .child(this.num(age(i.age_s), 60, t))
      .child(action);
    // why: a property set on the element is read as a style, so the id lives in a WeakMap.
    this.rowIds.set(row, i.id);
    return row;
  }

  // The panel under the list for the row under the cursor: everything the tooltip has,
  // plus copy, open folder, go to agent and stop.
  details(i, t) {
    const term = i.term;
    const mine = term?.state === "live" && term.session === this.session;
    const line = (label, value) => value ? h_flex().gap(10).items_start().child(div().w(72).flex_none().text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(value)) : null;
    const folder = i.cwd?.startsWith("~") ? home() + i.cwd.slice(1) : i.cwd;
    const armed = this.isArmed(i.id);
    return v_flex().flex_none().max_h(220).px(14).py(10).gap(4).border_t(1).border_color(t.border).bg(t.raised).text_size(11.5)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().text_size(12.5).child(i.name + (i.count > 1 ? ` ×${i.count}` : "")))
        .child(div().text_color(i.leftover ? t.ansi1 : t.dim).child(i.reason ?? ""))
        .child(div().flex_1())
        .child(this.button("copy-cmd", "Copy command", false, (cx) => cx.write_to_clipboard(i.cmd ?? i.name), t, "key: c"))
        .child(this.button("copy-id", i.pid ? "Copy PID" : "Copy ID", false, (cx) => cx.write_to_clipboard(String(i.pid ?? i.id)), t))
        .when(Boolean(folder), (el) => el.child(this.button("open-folder", "Open folder", false, () => (window()?.platform === "linux" ? exec("/usr/bin/env", ["xdg-open", folder], { timeout: 5000 }) : exec("/usr/bin/open", [folder], { timeout: 5000 })), t, folder)))
        .when(mine, (el) => el.child(this.button("go-agent", "Show agent", false, () => run("agent.focus", { terminal: term.terminal }), t)))
        .when(stoppable(i) && !this.busy.has(i.id), (el) => el.child(div().id("detail-stop").h(22).px(10).flex().items_center().rounded(5).text_size(11).cursor_pointer()
          .bg(armed ? t.ansi1 : t.background).text_color(armed ? t.background : t.foreground).hover((s) => s.bg(armed ? t.ansi1 : t.hover))
          .on_click((_e, cx) => { if (this.confirmed(i.id, cx)) this.reap([i], cx); })
          .child(armed ? "Sure?" : i.type === "container" ? "Stop" : "Kill")))
        .child(div().id("detail-close").px(6).cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground))
          .tooltip("Esc").on_click((_e, cx) => { this.cursor = null; cx.notify(); }).child("×")))
      .children([
        line("Command", div().font_family("JetBrains Mono").text_size(11).child(i.cmd ?? "")),
        line("Folder", i.cwd),
        line("Terminal", term ? `${term.session} · ${term.terminal} · ${term.state === "closed" ? `closed, was: ${term.where ?? "?"}` : term.where ?? ""}` : null),
        line("Process", i.pid ? `pid ${i.pid}${i.count > 1 ? ` + ${i.count - 1} child process(es)` : ""} · started ${when(i.start)} · ${i.kind}` : null),
        line("Container", i.type === "container" ? `${i.id} · ${i.detail}` : null),
        line("Ports", (i.ports ?? []).length ? i.ports.map((p) => `:${p}`).join("  ") : null),
        line("Protected", i.protected ? "never stopped from here; see ~/.config/agent-procs/config.json, or use the CLI with --force" : null),
      ].filter(Boolean));
  }

  // A row that stands for several hidden rows; clicking it shows them.
  foldRow(key, text, t) {
    return h_flex().id(`fold-${key}`).h(24).flex_none().pl(30).gap(6).items_center().rounded(6).cursor_pointer().text_size(11).text_color(t.dim)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(key, cx)).child(text);
  }

  sectionHead(title, note, t, right) {
    return h_flex().h(32).flex_none().px(6).pt(6).gap(8).items_center()
      .child(div().flex_none().font_semibold().child(title))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(note ?? ""))
      .child(right ?? div());
  }

  leftoverRows(items, t) {
    if (!items.length) return [];
    const where = (i) => i.term ? `${i.term.session} · ${i.term.terminal}${i.term.where ? ` · was: ${i.term.where}` : ""}` : null;
    return [this.sectionHead("Left over", `${plural(items.length, "item")} · ${mem(sum(items))} · nothing uses them any more`, t,
        this.bulkButton("leftover-all", items, `Stop all left over · ${mem(sum(items))}`, t, true)),
      ...this.ordered(items).map((i) => this.itemRow(i, t, where(i)))];
  }

  terminalRows(term, items, t) {
    const mine = term.state === "live" && term.session === this.session;
    const status = term.state === "unknown" ? "session not reachable" : term.status ?? (term.agent ? "" : "");
    const head = h_flex().id(`term-${term.key}`).h(30).flex_none().px(6).gap(8).items_center().rounded(6)
      .when(mine, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Show this agent").on_click(() => run("agent.focus", { terminal: term.terminal })))
      .when(!mine && term.state === "live", (el) => el.tooltip(`Open the ${term.session} window to go to this terminal`))
      .child(div().flex_none().font_semibold().child(`${term.session} · ${term.terminal}`))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(term.where ?? term.cwd ?? ""))
      .when(Boolean(status), (el) => el.child(div().flex_none().px(5).rounded(4).text_size(10.5).bg(t.raised)
        .text_color({ working: t.working, blocked: t.blocked, done: t.done }[status] ?? t.dim).child(status)))
      .when(Boolean(term.agent), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(term.agent)))
      .child(this.bulkButton(`all-${term.key}`, items.filter((i) => i.kind !== "helper"), "Stop all but MCP", t) ?? div())
      .child(this.num(mem(sum(items)), 68, t));
    const fold = items.filter((i) => i.kind === "helper" && (i.mem_mb ?? 0) < HEAVY_MB && (i.cpu ?? 0) < 50);
    const main = this.ordered(items.filter((i) => !fold.includes(i)));
    const rows = [head, ...main.map((i) => this.itemRow(i, t))];
    if (fold.length) {
      const key = `helpers-${term.key}`, open = this.open.has(key);
      rows.push(this.foldRow(key, `${open ? "▾" : "▸"} ${plural(fold.length, "MCP server / helper", "MCP servers / helpers")} · ${mem(sum(fold))}`, t));
      if (open) rows.push(...this.ordered(fold).map((i) => this.itemRow(i, t)));
    }
    return rows;
  }

  containerRows(list, t) {
    if (!list.length) return [];
    const kept = list.filter((i) => i.protected), rest = list.filter((i) => !i.protected);
    const rows = [this.sectionHead("Other containers", "not started from a Herdr terminal", t, this.num(mem(sum(list)), 68, t))];
    rows.push(...this.ordered(rest).map((i) => this.itemRow(i, t)));
    if (kept.length) {
      const open = this.open.has("protected"), big = largest(kept);
      rows.push(this.foldRow("protected", `${open ? "▾" : "▸"} ${plural(kept.length, "protected container")} · ${mem(sum(kept))}${big ? ` · largest: ${big.name} ${mem(big.mem_mb)}` : ""}`, t));
      if (open) rows.push(...this.ordered(kept).map((i) => this.itemRow(i, t)));
    }
    return rows;
  }

  render() {
    const t = theme();
    const d = this.data;
    const hide = (i) => this.gone.has(i.id) && this.gone.get(i.id) >= (d?.at ?? 0);
    const terms = (d?.terminals ?? []).map((term) => ({ term, items: term.items.filter((i) => !hide(i)) }));
    const leftover = [
      ...terms.flatMap(({ term, items }) => items.filter((i) => i.leftover).map((i) => ({ ...i, term }))),
      ...(d?.containers ?? []).filter((i) => i.leftover && !hide(i)),
    ];
    const inUse = terms.map(({ term, items }) => ({ term, items: items.filter((i) => !i.leftover).map((i) => ({ ...i, term })) })).filter((g) => g.items.length);
    const others = (d?.containers ?? []).filter((i) => !i.leftover && !hide(i));
    const every = [...leftover, ...inUse.flatMap((g) => g.items), ...others];
    // why: an item that is gone after a refresh can no longer be selected or show an error.
    if (d) for (const m of [this.selected, this.failed]) for (const id of [...m.keys()]) if (!every.some((i) => i.id === id)) m.delete(id);
    const free = sum(every.filter(stoppable));
    this.visible = [];
    this.rowIds = new WeakMap();
    const context = (i) => i.term ? `${i.term.session} · ${i.term.terminal}` : "container";
    const rows = !d ? [] : this.sort ? [
      this.sectionHead(`Everything, by ${SORT_NAMES[this.sort]}`, `${plural(every.length, "item")} · click Name to group again`, t),
      ...[...every].sort((a, b) => SORTS[this.sort](b) - SORTS[this.sort](a)).map((i) => this.itemRow(i, t, context(i))),
    ] : [
      ...this.leftoverRows(leftover, t),
      ...(inUse.length ? [this.sectionHead("In use", "started from Herdr terminals that are still open", t)] : []),
      ...inUse.flatMap(({ term, items }) => this.terminalRows(term, items, t)),
      ...this.containerRows(others, t),
    ];
    const current = every.find((i) => i.id === this.cursor);
    if (d && this.cursor && !current && this.cursor !== props()?.show) this.cursor = null;
    // why: the list scrolls only for keyboard moves; a click never jumps the list.
    if (this.scrollTo) {
      this.scrollTo = false;
      const at = rows.findIndex((r) => this.rowIds.get(r) === this.cursor);
      if (at >= 0) this.scroll.scroll_to_item(at + 1);
    }
    const down = d ? Object.entries(d.sessions).filter(([, ok]) => !ok).map(([s]) => s) : [];
    const ago = this.loadedAt ? Math.round((Date.now() - this.loadedAt) / 1000) : null;
    const picked = [...this.selected.values()];
    return v_flex().id("agent-procs").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(12.5)
      .track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .child(h_flex().h(42).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Agent processes"))
        .when(Boolean(d), (el) => el.child(div().text_size(11).text_color(t.muted)
          .tooltip(`${plural(every.length, "item")} in total. Protected containers (${mem(d.totals.protected_mem_mb)}) are not counted.`)
          .child(`You can free ${mem(free)}`)))
        .child(div().flex_1())
        .when(picked.length > 0, (el) => el
          .child(div().text_size(11).child(`${picked.length} selected · ${mem(sum(picked))}`))
          .child(this.bulkButton("selected", picked, "Stop selected", t, true) ?? div())
          .child(this.button("clear", "Clear", false, (cx) => { this.selected.clear(); cx.notify(); }, t, "Esc")))
        .child(div().w(92).flex_none().text_right().text_size(10.5).text_color(this.error ? t.ansi1 : t.dim)
          .child(this.error ? "update failed" : this.loading && !d ? "loading…" : ago == null ? "" : ago < 3 ? "updated now" : `updated ${ago}s ago`))
        .child(this.button("all", "Include shell terminals", this.all, (cx) => { this.all = !this.all; this.load(cx); cx.notify(); }, t,
          "Also show programs you started yourself in shell terminals, e.g. an editor (key: a)"))
        .child(this.button("refresh", "Refresh", false, (cx) => { this.seq.clear(); this.load(cx); }, t, "Update and sort by memory again (key: r)")))
      .when(Boolean(this.error), (el) => el.child(div().px(14).py(6).text_size(11).text_color(t.ansi1).child(`agent-procs: ${this.error}`)))
      .when(d?.docker === false, (el) => el.child(div().px(14).py(4).text_size(11).text_color(t.dim).child("Docker is not reachable: containers are not shown.")))
      .when(down.length > 0, (el) => el.child(div().px(14).py(4).text_size(11).text_color(t.dim).child(`Not reachable: ${down.join(", ")}. Their processes are not marked as left over.`)))
      .child(div().flex_1().min_h(0).relative()
        // why: rows are direct children of the scroll area, so scroll_to_item can reach them.
        .child(v_flex().id("procs-list").absolute().inset_0().overflow_y_scroll().track_scroll(this.scroll).p(8).gap(1)
          .when(rows.length > 0, (el) => el.child(this.columns(t).max_w(LIST_MAX_W)))
          .children(rows.map((r) => r.max_w(LIST_MAX_W)))
          .when(Boolean(d) && rows.length === 0, (el) => el.child(div().p(8).text_color(t.dim).child("Nothing is running from agents. All clean.")))
          .when(!d && !this.error, (el) => el.child(div().p(8).text_color(t.dim).child("Loading…"))))
        .child(Scrollbar.vertical("procs-list").absolute().inset_0()))
      .when(Boolean(current), (el) => el.child(this.details(current, t)))
      .child(h_flex().h(24).flex_none().px(14).gap(14).items_center().border_t(1).border_color(t.border).text_size(10.5).text_color(t.dim)
        .child("click a row for details").child("↑↓ move").child("space select").child("x stop (twice to confirm)").child("c copy command").child("r refresh").child("esc clear / close"));
  }
}
