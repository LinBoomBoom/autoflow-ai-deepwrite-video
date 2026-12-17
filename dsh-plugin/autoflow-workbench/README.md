# dsh-autoflow-workbench · DeepWrite 制片台插件

DSH 原生制片台插件：左侧栏出现「制片台」图标，点击后主面板用**全尺寸 iframe** 内嵌
DeepWrite 制片台（`http://127.0.0.1:7777`，剧本 → 分镜 → 出片 → 自检 → 发布），无需切浏览器。

> 内部实现仍叫 workbench（包名、文件、路由、`60-workbench/` 目录与 CLI 参数均保留原名）。

- host 半边（`lib/index.js`）：启动时探测 `GET /api/health`，没在跑就 spawn
  `<skillDir>/scripts/workbench.mjs --root <root> --port <port> [--dsh-bin <dshBin>]`；插件卸载时 kill 子进程。
- client 半边（`lib/client.js`）：注册 `main` 面板 + `sidebar.panellist` 入口，iframe 100% 高度。
- 零构建、零 npm 依赖；只监听 127.0.0.1。

## 一键操作（可操作化 v2.1）

制片台不再是只读看板，所有操作都真执行（执行引擎 = DSH headless Agent）：

| 操作 | 位置 | 说明 |
|---|---|---|
| ＋ 新建批次 | 顶栏 | 填标题/题材/灵感/时长/平台/预算/试运行 → 生成 `briefs/<id>.brief.json` 与 `runs/<id>/` 骨架 |
| ▶ 跑全流程 | 顶栏 | 用 workflow 工具在已有批次上执行完整 v2 管线 |
| ↻ 从自检续跑 | 顶栏 | 执行 `resume-review` 流程（S6 自检 → S7 发布） |
| ▶ 开始 / ↻ 重跑 | 左侧阶段步进器每行 | 按阶段执行对应任务（S1 写剧本、S2 建模、S3 分镜、S4 出片、S5 组装、S6 自检、S7 发布） |
| ✍ AI 写剧本 / 🩺 AI 诊断 / 💾 保存 | 「剧本」页签 | 编辑 `10-script.md` 并保存；AI 任务完成后自动刷新 |
| 任务面板 | 顶栏「任务（N）」 | 任务列表、日志尾部 200 行、失败错误摘要、「停止」真 kill |
| ⏹ 停止 | 顶栏（任务进行中时） | 终止当前 headless 子进程（`taskkill /T /F`） |

**安全**：默认 `dry_run=true`（素材全 mock、¥0）。真实出片必须新建批次时关闭「试运行」并勾选确认 + 输入确认预算；
同一批次同时只允许 1 个任务（重复提交 409）；示例批次只读（全部操作禁用）。
任务日志落盘在 `runs/<id>/60-workbench/jobs/<jobId>.log`，状态在 `<jobId>.json`，超时 45 分钟自动终止。

> headless 默认路由是 deepseek-official，本机有效凭据在 dxxc-token-hub；制片台启动任务时固定带
> `--patch <assetRoot>/config/headless-model.patch.yml` 强制路由，并从 `~/.dsh/.credentials.yaml` 的 `refs`
> 注入环境变量（只注入子进程 env，不落盘、不回显）。`DEEPSEEK_API_KEY` 若为无效旧 key 会被跳过。

## 安装（三步）

1. 装包（profile 目录里加依赖）：

   ```powershell
   dsh plugin --profile web add "file:C:/Users/EDY/Desktop/剧本V1/dist/autoflow-ai-deepwrite-video/dsh-plugin/autoflow-workbench"
   ```

2. 追加 patch 行到 `%USERPROFILE%\.dsh\profiles\web\cordis.patch.yml`：

   ```yaml
   - insert:
       - id: autoflow-workbench
         name: dsh-autoflow-workbench
         config:
           port: 7777
           root: "C:\\Users\\EDY\\Desktop\\剧本V1"
           skillDir: "C:\\Users\\EDY\\.dsh\\skills\\autoflow-ai-deepwrite-video"
   ```

3. 重启 DSH desktop / `dsh --profile web`；左侧栏出现「制片台」。

> 已验证：`--profile probe` 独立实例（端口 3099）里图标与面板均正常；`root` 指向含
> `examples/demo-run` 的目录即可看到演示 run。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `port` | `7777` | 制片台端口；client iframe 通过 `GET /autoflow-workbench/config` 读同一个值 |
| `root` | `process.cwd()` | 制片台扫描的项目根（含 `runs/` 或 `examples/`） |
| `skillDir` | `~/.dsh/skills/autoflow-ai-deepwrite-video` | 技能目录，必须含 `scripts/workbench.mjs` |
| `dshBin` | 自动探测 | DSH 的 `@deepseek-ai/dsh/lib/bin.js` 绝对路径；制片台用它执行 headless 任务（留空时服务端按 `process.execPath` 向上找 / 读 `DSH_BIN`） |

端口被占用时 host 会提示换端口；制片台已在本机跑着则直接复用，不重复 spawn。

## 卸载 / 回滚

1. 删掉 `cordis.patch.yml` 里那段 `- insert: ... dsh-autoflow-workbench`；
2. `dsh plugin --profile web remove dsh-autoflow-workbench`；
3. 重启 DSH。制片台子进程会随插件卸载被 kill；若残留可手动结束监听该端口的 node 进程。

## 故障排查

| 现象 | 处理 |
|---|---|
| 左侧栏没有图标 | `insert.name` 必须等于包名 `dsh-autoflow-workbench`；改完必须重启（客户端清单在启动时生成） |
| 图标在、面板空白 | 先在浏览器打开 `http://127.0.0.1:7777/api/health`；不通说明 host 没起来（看 DSH 日志 `[autoflow-workbench]`），或 `skillDir` 不对 |
| 面板 401 / 打不开 | 那是 DSH 自己的 token 校验，与本插件无关；请用 DSH 输出的 `?token=` URL 打开页面 |
| 端口被占用 | 改 `config.port`（同时重启），或在任务管理器结束占用 7777 的 node |
| iframe 被 CSP 拦 | 本机 DSH web 未限制 `frame-src` 到 127.0.0.1；如未来被拦，可把 iframe 的 `sandbox` 设为 `allow-same-origin allow-scripts allow-forms`，或退化为「在浏览器打开」 |

## 安全边界

只 spawn 本机 node 脚本、只监听 127.0.0.1；host 只把凭据注入 headless 子进程 env（不落盘、不回显）；
制片台自身只写 `runs/<runId>/`（含 `60-workbench/jobs/`）与 `versions/`，不经 handoff 直接改剧本/分镜/素材的是
用户点「保存剧本」这一显式动作；真实出片需手动确认；发布仍人工。
