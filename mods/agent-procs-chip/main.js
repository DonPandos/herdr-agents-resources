// agent-procs-chip: a status-bar item that shows how much agent work is left over (from
// `agent-procs list`). A click, or the action of its alert, opens the agent-procs popup with
// the left-over items already selected. It raises one alert per new left-over item once the
// left-over memory passes ALERT_MB. It sits in the layout's status row, between
// workspace-status and usage-limits, and draws like them (chrome, top border, 11.8px muted).
// Props: { alertMb, every, bin } override the defaults.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, appHome, theme, props, run, notify, checking, window, setShared } from "herdr";

const EVERY_MS = 30000;
const ALERT_MB = 200;

// why: the CLI ships inside the agent-procs mod folder, so copying mods/ installs it too.
const bin = () => props()?.bin ?? `${appHome()}/mods/agent-procs/bin/agent-procs`;
// why: macOS always has /usr/bin/python3; on Linux the path varies, so env finds python3 on PATH.
// props.python overrides both.
const cli = (args, opts) => {
  const py = props()?.python ?? (window()?.platform === "linux" ? null : "/usr/bin/python3");
  return py ? exec(py, [bin(), ...args], opts) : exec("/usr/bin/env", ["python3", bin(), ...args], opts);
};
// why: mod.open takes no props, so the chip leaves the ids to select in shared state, and
// agent-procs takes them when it opens (see PRESELECT in agent-procs/main.js).
const PRESELECT = "agent-procs.preselect";
const PRESELECT_MS = 60000;

const mem = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

export default class AgentProcsChip extends View {
  init(_props, cx) {
    this.left = null;
    this.free = null;
    this.failed = false;
    this.busy = false;
    if (checking()) return;
    this.poll(cx);
    cx.timer.every(props()?.every ?? EVERY_MS, (next) => { if (window()?.visible !== false) this.poll(next); });
  }

  poll(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (later) => {
      const r = await cli(["list", "--json"], { timeout: 25000 }).catch(() => null);
      this.busy = false;
      let d = null;
      try { d = r?.code === 0 ? JSON.parse(r.stdout) : null; } catch { d = null; }
      this.failed = !d;
      if (d) {
        const items = [...d.terminals.flatMap((t) => t.items), ...d.containers].filter((i) => i.leftover);
        this.left = { count: items.length, mb: d.totals.leftover_mem_mb, items };
        this.free = d.totals.killable_mem_mb;
        await this.alert(items);
      }
      later.notify();
    });
  }

  // why: `claim` records alerted ids in a shared file, so 3 open Herdr windows give one alert.
  async alert(items) {
    const mb = items.reduce((n, i) => n + (i.mem_mb ?? 0), 0);
    const r = await cli(["claim", ...(mb >= (props()?.alertMb ?? ALERT_MB) ? items.map((i) => i.id) : [])], { timeout: 10000 }).catch(() => null);
    let fresh = [];
    try { fresh = JSON.parse(r?.stdout ?? "[]"); } catch { fresh = []; }
    if (!fresh.length) return;
    this.preselect(items);
    const names = items.filter((i) => fresh.includes(i.id)).map((i) => i.name);
    notify({
      title: `Agents left ${mem(mb)} running`,
      body: `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}. Nothing uses them any more.`,
      level: "warning", timeout: 15000,
      action: { name: "mod.open", args: { name: "agent-procs" } },
    });
  }

  preselect(items) {
    setShared(PRESELECT, { ids: items.map((i) => i.id), until: Date.now() + PRESELECT_MS });
  }

  open() {
    if (this.left?.count) this.preselect(this.left.items);
    run("mod.open", { name: "agent-procs" });
  }

  render() {
    const t = theme();
    const left = this.left;
    const bad = left?.count > 0;
    const tip = bad
      ? `Left over (nothing uses them any more):\n${left.items.map((i) => `${i.name} · ${mem(i.mem_mb ?? 0)}`).join("\n")}\n\nClick to open Agent processes with them selected.`
      : "Memory used by what agents started. Click to open Agent processes.";
    return h_flex().id("agent-procs-chip").size_full().px(10).gap(6).items_center().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(11.8).text_color(t.muted).cursor_pointer().tooltip(tip).on_click(() => this.open())
      .child(h_flex().gap(6).items_center().min_w(0).hover((s) => s.text_color(t.foreground))
        .child(div().size(6).flex_none().rounded(3).bg(bad ? t.ansi1 : this.failed ? t.blocked : t.dim))
        .child(div().truncate().when(bad, (el) => el.text_color(t.foreground))
          .child(this.failed && !left ? "processes: error" : !left ? "processes…" : bad ? `${left.count} left over · ${mem(left.mb)}` : `processes · ${mem(this.free ?? 0)}`)));
  }
}
