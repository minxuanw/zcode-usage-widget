#!/usr/bin/env python3
"""Real-time model provider usage dashboard.

ZCode's built-in usage panel only covers ZAI/BigModel coding plans; this tool
adds third-party providers:
  - DeepSeek        balance (CNY)
  - MiniMax M Plan  5-hour / weekly window used-percent and reset countdown
(OpenAI / Command Code are intentionally not included.)

API keys are read at runtime from ~/.zcode/v2/provider_config.json — never
copied elsewhere, never printed.

Usage:
  python3 usage_dashboard.py --once          # print one snapshot and exit
  python3 usage_dashboard.py --serve         # serve dashboard at http://127.0.0.1:8765
  python3 usage_dashboard.py --serve --port 8899
"""

import argparse
import json
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PROVIDER_CONFIG = Path.home() / ".zcode" / "v2" / "provider_config.json"
FETCH_TIMEOUT = 12
# commandcode.ai's Cloudflare blocks the default UA (error 1010); a browser UA is required
BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
)
_CTX = ssl.create_default_context()


def load_api_keys():
    """providerId -> apiKey; returns an empty dict if unreadable."""
    try:
        cfg = json.loads(PROVIDER_CONFIG.read_text())
        rules = cfg["config"]["providerConfigRules"]["providerRules"]
        return {
            r["providerId"]: r.get("config", {}).get("access", {}).get("apiKey", "")
            for r in rules
        }
    except Exception as e:
        print(f"读取 {PROVIDER_CONFIG} 失败: {e}", file=sys.stderr)
        return {}


def http_get_json(url, api_key):
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "User-Agent": BROWSER_UA,
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT, context=_CTX) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def fmt_countdown(ms):
    if not isinstance(ms, (int, float)) or ms <= 0:
        return "-"
    s = int(ms // 1000)
    h, m = s // 3600, (s % 3600) // 60
    return f"{h}小时{m:02d}分" if h else f"{m}分{s % 60:02d}秒"


def pct(val):
    try:
        return float(str(val).rstrip("%"))
    except Exception:
        return None


# ---------------- per-provider fetchers (return a unified card structure) ----------------

def fetch_deepseek(api_key):
    d = http_get_json("https://api.deepseek.com/user/balance", api_key)
    info = (d.get("balance_infos") or [{}])[0]
    return {
        "title": "DeepSeek",
        "lines": [
            ("余额", f"{info.get('total_balance', '-')} {info.get('currency', '')}"),
            ("可用状态", "可用" if d.get("is_available") else "不可用"),
        ],
    }


def fetch_minimax(api_key):
    d = http_get_json(
        "https://api.minimax.cn/backend/account/token_plan/remains_percent", api_key
    )
    m = (d.get("model_remains") or [{}])[0]
    status_map = {1: "正常", 2: "已用尽", 3: "无限制"}

    def window_line(label, used, status, reset_ms):
        used_part = f"已用 {used:.0f}%" if used is not None else "-"
        detail = (
            f"{status_map.get(status, '?')}，重置剩 {fmt_countdown(reset_ms)}"
        )
        return (label, f"{used_part}（{detail}）")

    lines = [
        window_line(
            "5小时窗口",
            pct(m.get("current_interval_used_percent")),
            m.get("current_interval_status"),
            m.get("remains_time"),
        ),
        window_line(
            "本周窗口",
            pct(m.get("current_weekly_used_percent")),
            m.get("current_weekly_status"),
            m.get("weekly_remains_time"),
        ),
    ]
    return {"title": "MiniMax M Plan", "lines": lines}


FETCHERS = {
    "deepseek": fetch_deepseek,
    "minimax-m-plan-cn": fetch_minimax,
}
ORDER = ["deepseek", "minimax-m-plan-cn"]


def collect_once():
    keys = load_api_keys()
    results = {}

    def run(pid):
        fetcher = FETCHERS.get(pid)
        key = keys.get(pid, "")
        if not fetcher or not key:
            results[pid] = {"status": "skip", "title": pid, "lines": [], "error": "未配置"}
            return
        try:
            card = fetcher(key)
            results[pid] = {"status": "ok", **card, "error": None}
        except Exception as e:
            results[pid] = {
                "status": "error",
                "title": pid,
                "lines": [],
                "error": f"{type(e).__name__}: {str(e)[:160]}",
            }

    threads = [threading.Thread(target=run, args=(pid,)) for pid in ORDER if pid in FETCHERS]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return {
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "providers": [results.get(pid) for pid in ORDER if results.get(pid)],
    }


def print_once(snap):
    print(f"模型用量快照  @ {snap['updated_at']}")
    print("=" * 56)
    for p in snap["providers"]:
        if p["status"] != "ok":
            print(f"\n[{p.get('title', p['status'])}]  {p.get('error', p['status'])}")
            continue
        print(f"\n[{p['title']}]")
        width = max(len(k) for k, _ in p["lines"]) + 2
        for k, v in p["lines"]:
            print(f"  {k:{width}}{v}")


PAGE = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>模型用量 · 实时</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
 :root { color-scheme: dark; }
 body { margin:0; padding:24px; background:#141417; color:#e6e6ea;
        font:14px/1.6 -apple-system,"PingFang SC",sans-serif; }
 h1 { font-size:17px; margin:0 0 4px; }
 .meta { color:#8a8a93; font-size:12px; margin-bottom:18px; }
 .grid { display:grid; gap:14px; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); }
 .card { background:#1d1d22; border:1px solid #2b2b31; border-radius:12px; padding:14px 16px; }
 .card h2 { font-size:14px; margin:0 0 10px; color:#fff; }
 .row { display:flex; justify-content:space-between; gap:12px; padding:2px 0; font-size:13px; }
 .row .k { color:#8a8a93; flex:none; }
 .row .v { text-align:right; }
 .err { color:#ff8a8a; font-size:12px; word-break:break-all; }
 .bar { height:6px; border-radius:3px; background:#2b2b31; margin:6px 0 2px; overflow:hidden; }
 .bar i { display:block; height:100%; border-radius:3px; background:#4f8cff; }
 .bar i.warn { background:#ffb14f; } .bar i.bad { background:#ff6a5f; }
</style></head><body>
<h1>模型用量 · 实时</h1>
<div class="meta" id="meta">加载中…（每 30 秒自动刷新）</div>
<div class="grid" id="grid"></div>
<script>
function esc(s){return (s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function pctBar(pctStr){
  const n = parseFloat(pctStr);
  if (!isFinite(n)) return "";
  const cls = n >= 90 ? "bad" : n >= 60 ? "warn" : "";
  return `<div class="bar"><i class="${cls}" style="width:${Math.min(100, n)}%"></i></div>`;
}
function render(d){
  document.getElementById("meta").textContent =
    `更新于 ${d.updated_at} · 每 30 秒自动刷新`;
  document.getElementById("grid").innerHTML = d.providers.map(p => {
    if (p.status !== "ok")
      return `<div class="card"><h2>${esc(p.title)}</h2><div class="err">${esc(p.error||p.status)}</div></div>`;
    const rows = p.lines.map(([k,v]) => {
      const m = /已用 ([\\d.]+)%/.exec(v);
      return `<div class="row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>` +
             (m ? pctBar(m[1]) : "");
    }).join("");
    return `<div class="card"><h2>${esc(p.title)}</h2>${rows}</div>`;
  }).join("");
}
async function tick(){
  try { render(await (await fetch("/api/usage")).json()); }
  catch(e){ document.getElementById("meta").textContent = "拉取失败：" + e; }
}
tick(); setInterval(tick, 30000);
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silence request logging
        pass

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/usage":
            body = json.dumps(collect_once(), ensure_ascii=False).encode()
            self._send(200, body, "application/json; charset=utf-8")
        else:
            self._send(200, PAGE.encode(), "text/html; charset=utf-8")


def main():
    ap = argparse.ArgumentParser(description="模型供应商实时用量仪表盘")
    ap.add_argument("--once", action="store_true", help="打印一次并退出")
    ap.add_argument("--serve", action="store_true", help="启动本地网页仪表盘")
    ap.add_argument("--port", type=int, default=8765)
    args = ap.parse_args()

    if args.once:
        print_once(collect_once())
    elif args.serve:
        srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
        print(f"仪表盘: http://127.0.0.1:{args.port}  （Ctrl+C 退出）")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
