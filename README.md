# ZCode Usage Widget

[中文](#中文) | English

<a name="english"></a>
## English

A real-time usage pill for third-party model providers inside the [ZCode desktop app](https://zcode.z.ai) — DeepSeek balance and MiniMax M Plan 5-hour/weekly quota, right next to the model picker in the chat composer, switching instantly when you switch models.

> Why this exists: ZCode's built-in usage panel only covers ZAI / BigModel coding plans. API-key providers like DeepSeek and MiniMax get no usage display at all. This tool fills that gap.

### Features

- **In-chat usage pill** — sits on the same row as the model picker button and shows the active provider's usage:
  - `deepseek-*` models → DeepSeek balance only
  - `MiniMax-*` models → MiniMax 5-hour window / weekly window progress bars (orange past 60%, red past 90%, with reset countdown)
  - GLM / other models → hidden automatically (the ZAI plan already has its own native usage UI)
- **Instant model switching** — an in-page MutationObserver watches the model button; the pill follows within ~60 ms, no polling delay
- **Adaptive refresh** — data is fetched every 2 s while the pill is visible; drops to 30 s with zero API calls while hidden
- **Self-healing** — re-injects itself if a React re-render removes it; re-attaches automatically after ZCode restarts
- **Web dashboard** (optional) at `http://127.0.0.1:8765`, auto-refreshing every 30 s
- **CLI mode** — print a one-shot usage snapshot to the terminal

### Install

Requirements: macOS, Python 3 (stdlib only), Node ≥ 18 (built-in fetch/WebSocket), and the ZCode desktop app.

```bash
git clone https://github.com/minxuanw/zcode-usage-widget.git
cd zcode-usage-widget
```

**1. CLI snapshot**

```bash
python3 usage_dashboard.py --once
```

**2. Web dashboard**

```bash
python3 usage_dashboard.py --serve          # http://127.0.0.1:8765
python3 usage_dashboard.py --serve --port 8899
```

**3. In-chat widget (the main event)**

```bash
node inject_widget.js        # resident: injects + refreshes + re-injects when removed
node inject_widget.js --once # inject once (debugging)
```

The injector reuses ZCode desktop's built-in CDP debug port (`127.0.0.1:9335`) — **the app bundle is never modified**, so app auto-updates are unaffected. Wrap it in a launchd agent if you want it to survive reboots.

### Key security

No keys are stored anywhere in this project. At runtime the scripts read the API keys you already configured in ZCode from its own config file (`~/.zcode/v2/provider_config.json`). Keys are never copied, logged, or sent anywhere except to each provider's own official balance/quota endpoint.

### Official endpoints used

| Provider | Endpoint |
|---|---|
| DeepSeek | `GET https://api.deepseek.com/user/balance` |
| MiniMax M Plan | `GET https://api.minimax.cn/backend/account/token_plan/remains_percent` (5-hour / weekly window percentages and reset times) |

### Known limitations

- macOS + ZCode desktop only (depends on its CDP port 9335 and the chat UI's DOM structure)
- Model detection reads the model picker button's text (e.g. `deepseek-flash最高`); a major ZCode redesign may require updating the anchor
- MiniMax uses the China domain `api.minimax.cn` (`api.minimaxi.com` works identically)
- Shows balances/percentages only — no spend analytics

### License

[MIT](LICENSE)

---

<a name="中文"></a>
## 中文

**ZCode 第三方模型实时用量组件** —— 在 [ZCode 桌面端](https://zcode.z.ai) 的聊天输入框里，给你的**第三方模型供应商**加一个实时用量药丸——DeepSeek 余额、MiniMax M Plan 5小时/周额度，就在模型选择按钮旁边，切换模型即时跟随。

> 为什么需要它：ZCode 内置的用量面板只接入了 ZAI / BigModel 编程套餐，DeepSeek、MiniMax 等 API 供应商没有内置用量显示。本工具补上了这块。

![预览占位：聊天框底部模型选择按钮左侧显示 `DS ¥114.83 · MM 5h ▓░ 周 ▓░`]

### 功能

- **聊天框内嵌药丸**：插入到模型选择按钮左侧同一行，显示当前供应商的用量
  - `deepseek-*` 模型 → 只显示 DeepSeek 余额
  - `MiniMax-*` 模型 → 只显示 MiniMax 5小时窗口 / 周窗口进度条（60% 变橙、90% 变红，带重置倒计时）
  - GLM / 其他模型 → 自动隐藏（ZAI 套餐用量界面自带）
- **切换即时生效**：页面内 MutationObserver 监听模型按钮，~60ms 跟随，不等轮询
- **自适应刷新**：药丸可见时每 2 秒拉数据；隐藏时降回 30 秒且不发请求
- **自愈能力**：被 React 重渲染挤掉自动补回；ZCode 重启后自动找回窗口
- **网页仪表盘**（可选）：`http://127.0.0.1:8765`，每 30 秒自动刷新
- **命令行模式**：一次性打印所有供应商用量

### 安装

要求：macOS、Python 3（纯标准库）、Node ≥ 18（内置 fetch/WebSocket）、ZCode 桌面端。

```bash
git clone https://github.com/minxuanw/zcode-usage-widget.git
cd zcode-usage-widget
```

#### 1. 命令行快查

```bash
python3 usage_dashboard.py --once
```

#### 2. 网页仪表盘

```bash
python3 usage_dashboard.py --serve          # http://127.0.0.1:8765
python3 usage_dashboard.py --serve --port 8899
```

#### 3. 聊天框内嵌组件（核心）

```bash
node inject_widget.js        # 常驻：注入 + 每 2 秒刷新 + 掉了自动补
node inject_widget.js --once # 只注入一次（调试用）
```

注入器借用 ZCode 桌面端自带的 CDP 调试端口（`127.0.0.1:9335`），**不修改应用包**，ZCode 自动更新不受影响。想开机常驻可以包一层 launchd。

### 密钥安全

脚本**不在任何地方存储密钥**：运行时直接从 ZCode 自己的配置文件
`~/.zcode/v2/provider_config.json` 读取你在 ZCode 里已配置的 API Key，
不落副本、不打印、不上传。本项目代码里没有任何账号信息。

### 使用的官方接口

| 供应商 | 接口 |
|---|---|
| DeepSeek | `GET https://api.deepseek.com/user/balance` |
| MiniMax M Plan | `GET https://api.minimax.cn/backend/account/token_plan/remains_percent`（5h 窗口 / 周窗口百分比与重置时间） |

### 已知限制

- 仅适配 macOS + ZCode 桌面端（依赖其 CDP 端口 9335 与聊天界面 DOM 结构）
- 模型识别靠模型选择按钮的文字（如 `deepseek-flash最高`），ZCode 大改版可能需要更新锚点
- MiniMax 域名用的国内站 `api.minimax.cn`（`api.minimaxi.com` 同样可用）
- 仅显示余额/百分比，不做消费统计

### License

[MIT](LICENSE)
