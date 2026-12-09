# ZCode Usage Widget · ZCode 第三方模型实时用量组件

[English](#english) | 中文

在 [ZCode 桌面端](https://zcode.z.ai) 的聊天输入框里，给你的**第三方模型供应商**加一个实时用量药丸——DeepSeek 余额、MiniMax M Plan 5小时/周额度，就在模型选择按钮旁边，切换模型即时跟随。

> 为什么需要它：ZCode 内置的用量面板只接入了 ZAI / BigModel 编程套餐，DeepSeek、MiniMax 等 API 供应商没有内置用量显示。本工具补上了这块。

![预览占位：聊天框底部模型选择按钮左侧显示 `DS ¥114.83 · MM 5h ▓░ 周 ▓░`]

## 功能

- **聊天框内嵌药丸**：插入到模型选择按钮左侧同一行，显示当前供应商的用量
  - `deepseek-*` 模型 → 只显示 DeepSeek 余额
  - `MiniMax-*` 模型 → 只显示 MiniMax 5小时窗口 / 周窗口进度条（60% 变橙、90% 变红，带重置倒计时）
  - GLM / 其他模型 → 自动隐藏（ZAI 套餐用量界面自带）
- **切换即时生效**：页面内 MutationObserver 监听模型按钮，~60ms 跟随，不等轮询
- **自适应刷新**：药丸可见时每 2 秒拉数据；隐藏时降回 30 秒且不发请求
- **自愈能力**：被 React 重渲染挤掉自动补回；ZCode 重启后自动找回窗口
- **网页仪表盘**（可选）：`http://127.0.0.1:8765`，每 30 秒自动刷新
- **命令行模式**：一次性打印所有供应商用量

## 安装

```bash
git clone https://github.com/<you>/zcode-usage-widget.git
cd zcode-usage-widget
```

要求：macOS、Python 3（纯标准库）、Node ≥ 18（内置 fetch/WebSocket）、ZCode 桌面端。

### 1. 命令行快查

```bash
python3 usage_dashboard.py --once
```

### 2. 网页仪表盘

```bash
python3 usage_dashboard.py --serve          # http://127.0.0.1:8765
python3 usage_dashboard.py --serve --port 8899
```

### 3. 聊天框内嵌组件（核心）

```bash
node inject_widget.js        # 常驻：注入 + 每 2 秒刷新 + 掉了自动补
node inject_widget.js --once # 只注入一次（调试用）
```

注入器借用 ZCode 桌面端自带的 CDP 调试端口（`127.0.0.1:9335`），**不修改应用包**，ZCode 自动更新不受影响。想开机常驻可以包一层 launchd。

## 密钥安全

脚本**不在任何地方存储密钥**：运行时直接从 ZCode 自己的配置文件
`~/.zcode/v2/provider_config.json` 读取你在 ZCode 里已配置的 API Key，
不落副本、不打印、不上传。本项目代码里没有任何账号信息。

## 使用的官方接口

| 供应商 | 接口 |
|---|---|
| DeepSeek | `GET https://api.deepseek.com/user/balance` |
| MiniMax M Plan | `GET https://api.minimax.cn/backend/account/token_plan/remains_percent`（5h 窗口 / 周窗口百分比与重置时间） |

## 已知限制

- 仅适配 macOS + ZCode 桌面端（依赖其 CDP 端口 9335 与聊天界面 DOM 结构）
- 模型识别靠模型选择按钮的文字（如 `deepseek-flash最高`），ZCode 大改版可能需要更新锚点
- MiniMax 域名用的国内站 `api.minimax.cn`（`api.minimaxi.com` 同样可用）
- 仅显示余额/百分比，不做消费统计

## License

[MIT](LICENSE)

---

<a name="english"></a>
## English

A real-time usage pill for third-party model providers in the ZCode desktop app — DeepSeek balance and MiniMax M Plan 5-hour/weekly quota, injected next to the model picker via ZCode's built-in CDP debug port (9335). No app modification; survives app updates.

```bash
python3 usage_dashboard.py --once   # CLI snapshot
python3 usage_dashboard.py --serve  # local dashboard at 127.0.0.1:8765
node inject_widget.js               # in-chat widget (macOS, Node >= 18)
```

API keys are read at runtime from ZCode's own config (`~/.zcode/v2/provider_config.json`) — never stored, logged, or transmitted anywhere except to the provider's own official balance/quota endpoint. MIT licensed.
