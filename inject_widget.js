#!/usr/bin/env node
/**
 * Usage widget injector
 * Injects a DeepSeek / MiniMax usage pill (progress bars + numbers) into the
 * ZCode chat composer, to the left of the model picker button. Data comes from
 * the local usage_dashboard.py server (127.0.0.1:8765). Run it under launchd
 * for persistence; refreshes data on an adaptive cadence and re-injects the
 * pill automatically if a React re-render removes it.
 *
 * Usage: node inject_widget.js [--once]   # --once injects once and exits (debug)
 */

const DASH = "http://127.0.0.1:8765";
const CDP_LIST = "http://127.0.0.1:9335/json";
const PY = process.platform === "win32" ? "python" : "/usr/bin/python3";
const PY_SCRIPT = __dirname + "/usage_dashboard.py";
const WID = "zcode-usage-widget";
const INTERVAL_MS = 1000; // tick cadence; data fetching adapts to visibility (see below)
const FETCH_VISIBLE_MS = 1000; // pill visible (active DS/MM): fetch every 1 s
const FETCH_HIDDEN_MS = 30000; // pill hidden (GLM etc.): back off to 30 s, save API calls
const ONCE = process.argv.includes("--once");

// ---------- 数据源 ----------

function ensureDashboardServer() {
  return fetch(DASH + "/api/usage")
    .then(() => false) // server is alive
    .catch(() => {
      const { spawn } = require("child_process");
      spawn(PY, ["-I", PY_SCRIPT, "--serve"], { stdio: "ignore" });
      return true;
    });
}

async function fetchUsage() {
  try {
    const r = await fetch(DASH + "/api/usage");
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

// ---------- 组件 HTML ----------

const pctNum = (s) => {
  const n = parseFloat(String(s ?? "").replace("%", ""));
  return Number.isFinite(n) ? n : null;
};
const barColor = (n) => (n >= 90 ? "#ff6a5f" : n >= 60 ? "#ffb14f" : "#4f8cff");

function miniBar(used) {
  const n = pctNum(used);
  const w = n == null ? 0 : Math.min(100, n);
  return (
    `<span style="display:inline-block;width:36px;height:4px;border-radius:2px;background:rgba(255,255,255,.12);overflow:hidden">` +
    `<span style="display:block;height:100%;width:${w}%;background:${barColor(w)}"></span></span>`
  );
}

function buildWidgetHTML(data) {
  const chipBase =
    "display:inline-flex;align-items:center;gap:5px;white-space:nowrap";
  const val = (t) =>
    `<b style="color:#e6e6ea;font-weight:500">${t}</b>`;
  let html = "";
  if (data && data.providers) {
    for (const p of data.providers) {
      if (p.status !== "ok") continue;
      if (p.title === "DeepSeek") {
        const bal = /([-\d.]+)/.exec((p.lines[0] || [])[1] || "")?.[1];
        if (bal != null)
          html +=
            `<span data-provider="deepseek" style="${chipBase}"><span>DS</span>${val("¥" + bal)}</span>`;
      } else if (p.title === "MiniMax M Plan") {
        const five = /已用 ([\d.]+)%/.exec(p.lines[0]?.[1] || "")?.[1];
        const week = /已用 ([\d.]+)%/.exec(p.lines[1]?.[1] || "")?.[1];
        if (five != null || week != null)
          html +=
            `<span data-provider="minimax" style="${chipBase}"><span>MM</span><span>5h</span>` +
            miniBar(five) + val((five ?? "-") + "%") +
            `<span style="opacity:.35">·</span><span>周</span>` +
            miniBar(week) + val((week ?? "-") + "%") +
            `</span>`;
      }
    }
  }
  if (!html) html = `<span style="${chipBase}"><span>用量</span>${val("—")}</span>`;
  return html;
}

// ---------- CDP ----------

async function listTargets() {
  try {
    const r = await fetch(CDP_LIST);
    const ts = await r.json();
    return ts.filter(
      (t) =>
        t.type === "page" &&
        (t.url || "").startsWith("file://") &&
        /app\.asar/.test(t.url || "")
    );
  } catch {
    return [];
  }
}

function cdpEval(wsUrl, expression, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return resolve(null);
    }
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      resolve(null);
    }, timeoutMs);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } })
      );
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === 1) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve(m.result?.result?.value ?? null);
      }
    };
    ws.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
  });
}

function injectExpression(html) {
  return `(() => {
    const WID = ${JSON.stringify(WID)};
    const findBtn = () => {
      // Model picker button shows a model id (e.g. "deepseek-flash最高",
      // "meta/muse-ember-1.1:free开启"). Anchor on the id shape, not the
      // effort suffix, which varies by UI version/language.
      // Restrict to the chat composer (or a provider/model aria label) so
      // sidebar items like the "Deepseek Harness" workspace button are ignored.
      const btns = [...document.querySelectorAll("button")].filter((b) => {
        const t = (b.textContent || "").trim();
        if (!t || t.length >= 60) return false;
        const looksLikeModel =
          /^[a-z0-9_.\\-]+\\/[a-z0-9_.\\-]+/i.test(t) ||
          /deepseek|minimax|glm|gpt|Muse|muse|qwen|Lemon|commandcode|mimo/i.test(t);
        if (!looksLikeModel) return false;
        if (b.closest('[class*="chat-composer-region"]')) return true;
        const aria = b.getAttribute("aria-label") || "";
        return /[a-z0-9_.\\-]+\\/[a-z0-9_.\\-]+/i.test(aria);
      });
      if (!btns.length) return null;
      return btns.sort(
        (a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top
      )[0];
    };
    let w = document.getElementById(WID);
    const btn0 = findBtn();
    if (!btn0) {
      if (w) w.style.display = "none";
      return "no-anchor";
    }
    const row = btn0.parentElement;
    if (!row) return "no-row";
    if (!w) {
      w = document.createElement("div");
      w.id = WID;
    }
    if (w.parentElement !== row) {
      // Re-anchor if the widget was previously inserted next to a different
      // element (e.g. before the composer existed on startup).
      row.insertBefore(w, btn0);
    }
    w.style.cssText =
      "display:inline-flex;align-items:center;gap:10px;margin-right:6px;padding:3px 10px;" +
      "border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);" +
      "font-size:11px;line-height:1.4;color:#9a9aa3;pointer-events:none;white-space:nowrap;" +
      "font-family:-apple-system,'PingFang SC',sans-serif;";
    w.innerHTML = ${JSON.stringify(html)};

    // Page-resident sync function: toggles chip visibility by active provider (re-defined on every tick)
    window.__zcodeUsageSync = () => {
      const w2 = document.getElementById(WID);
      if (!w2) return;
      const b = findBtn();
      if (!b) { w2.style.display = "none"; return; }
      const modelName = (b.textContent || "").trim()
        .replace(/(最高|较高|标准|中|较低|低|关闭|开启)$/, "")
        .replace(/[:：][a-z0-9_.\\-]*$/, "")
        .trim();
      const active = /deepseek/i.test(modelName) ? "deepseek"
        : /minimax/i.test(modelName) ? "minimax" : null;
      const sig = active || "hidden";
      if (window.__zcodeUsageLast === sig) return; // signature unchanged: skip (typing never triggers rework)
      window.__zcodeUsageLast = sig;
      const chips = [...w2.querySelectorAll("[data-provider]")];
      let shown = 0;
      chips.forEach((c) => {
        const keep = !!active && c.getAttribute("data-provider") === active;
        c.style.display = keep ? "" : "none";
        if (keep) shown++;
      });
      w2.querySelectorAll("[data-zplaceholder]").forEach((e) => e.remove());
      if (shown) {
        w2.style.display = "";
      } else if (active) {
        // active DS/MM but data not fetched yet: placeholder
        chips.forEach((c) => c.remove());
        const label = active === "deepseek" ? "DS" : "MM";
        w2.insertAdjacentHTML("beforeend",
          '<span data-zplaceholder="1" style="display:inline-flex;align-items:center;gap:5px"><span>' + label +
          '</span><b style="color:#e6e6ea;font-weight:500">—</b></span>');
        w2.style.display = "";
      } else {
        w2.style.display = "none";
      }
    };
    window.__zcodeUsageLast = null;
    window.__zcodeUsageSync();

    // MutationObserver：模型切换瞬间同步，不等 30s tick
    if (!window.__zcodeUsageObserver) {
      let tm = null;
      const obs = new MutationObserver(() => {
        if (tm) return;
        tm = setTimeout(() => {
          tm = null;
          try { window.__zcodeUsageSync && window.__zcodeUsageSync(); } catch (e) {}
        }, 60);
      });
      const root =
        btn0.closest('[class*="chat-composer-region"]') || row || document.body;
      obs.observe(root, { subtree: true, childList: true, characterData: true });
      window.__zcodeUsageObserver = obs;
    }
    return "ok:" + (window.__zcodeUsageLast || "hidden");
  })()`;
}

let dataCache = null;
let dataAge = 0;
let lastActive = null; // active provider from the last injection result ("hidden" = not visible)

async function tick() {
  const targets = await listTargets();
  if (!targets.length) return ["no-target"];
  const visible = !!lastActive && lastActive !== "hidden";
  const maxAge = visible ? FETCH_VISIBLE_MS : FETCH_HIDDEN_MS;
  if (!dataCache || Date.now() - dataAge > maxAge) {
    dataCache = await fetchUsage();
    if (!dataCache) {
      await ensureDashboardServer(); // data server is down; start it and retry next tick
      dataCache = { providers: [] };
    }
    dataAge = Date.now();
  }
  const html = buildWidgetHTML(dataCache);
  const results = [];
  for (const t of targets) {
    const r = await cdpEval(t.webSocketDebuggerUrl, injectExpression(html));
    const m = /^ok:(\w+)/.exec(r || "");
    if (m) lastActive = m[1] === "hidden" ? "hidden" : m[1];
    results.push(`${(t.url.match(/page\/(\w{6})/) || [])[1] || "?"}:${r}`);
  }
  return results;
}

async function main() {
  let lastLine = "";
  const runOnce = async () => {
    try {
      const r = (await tick()).join(" ");
      if (r !== lastLine) {
        console.log(new Date().toISOString(), r);
        lastLine = r;
      }
    } catch (e) {
      console.error(new Date().toISOString(), "tick error:", e.message);
    }
  };
  await runOnce();
  if (ONCE) process.exit(0);
  setInterval(runOnce, INTERVAL_MS);
}

main();
