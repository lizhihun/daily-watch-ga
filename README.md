# 102-github-actions-watch

GitHub Actions 定时监控：小说榜 / 影视排档 / 考试公告，检测到更新后推送企业微信群机器人。

## 目录结构

```
102-github-actions-watch/
├── .github/workflows/daily-watch.yml   # 定时任务定义
├── watch.js                            # 抓取、比对、推送逻辑
├── package.json
└── .state.json                         # 运行后生成，存上一轮指纹（需缓存持久化）
```

## 部署步骤

### 1. 新建仓库
在 GitHub 新建仓库（公开仓 Actions 免费；私有仓消耗额度）。

### 2. 上传文件
把本目录文件推到仓库根目录：
- `.github/workflows/daily-watch.yml`
- `watch.js`
- `package.json`

### 3. 配置 Webhook 密钥
仓库 → **Settings → Secrets and variables → Actions → New repository secret**：
- Name：`WEBHOOK_URL`
- Value：企业微信群机器人完整地址
  例：`https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxxx`

### 4. 填写真实目标 URL
打开 `watch.js`，替换 `TARGETS` 三项占位地址：
- 小说榜页面/接口
- 影视排档页面/接口
- 考试公告页面/接口

### 5. 手动触发测试
仓库 → **Actions → daily-watch → Run workflow**。
查看本次运行日志：
- `updated`：有变化，已推 webhook；
- `no-change`：内容未变；
- `error`：抓取失败，日志里有具体原因。

### 6. 定时规则
`.github/workflows/daily-watch.yml` 中：
```yaml
schedule:
  - cron: "0 15 * * *"
```
`0 15 * * *` = UTC 15:00 = 北京时间 23:00。

| 北京时间 | UTC cron |
|---|---|
| 每天 09:00 | `0 1 * * *` |
| 每天 12:00 | `0 4 * * *` |
| 每天 23:00 | `0 15 * * *` |
| 每天 9:00、18:00 | `0 1,10 * * *` |

## 状态持久化（重要）

Actions 每次运行是全新容器，`.state.json` 默认不保留，会导致每次都判定"有更新"而重复推送。
两种做法：

1. **接外部 KV/数据库**（推荐，免费可选 Upstash Redis / GitHub 仓库文件提交）；
2. **用 Actions 缓存**：在 workflow 里加 `actions/cache` 缓存 `.state.json`。

最小缓存片段（加到 steps 里）：
```yaml
- name: Restore state
  uses: actions/cache@v4
  with:
    path: .state.json
    key: watch-state

- name: Save state
  if: always()
  uses: actions/cache@v4
  with:
    path: .state.json
    key: watch-state
```

## 限制与注意

- GitHub Actions 定时最短间隔 5 分钟；整点前后可能排队延迟，极端情况丢任务。
- 公开仓库免费；私有仓按分钟计费。
- 纯 fetch 抓不到 SPA、登录后、验证码页面；这类目标需要接口或带浏览器的方案。
- 企业微信机器人推送频率有限制，避免短时间重复触发。
- 仓库 60 天无活动，定时任务可能被自动停用，需偶尔手动跑一次。
