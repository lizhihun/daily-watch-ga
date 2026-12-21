// watch.js — GitHub Actions 定时抓取 + 比对 + 企微推送
// 状态持久化用 Actions 缓存/制品；本脚本读写本地 STATE_FILE
const fs = require("fs");
const crypto = require("crypto");

const WEBHOOK_URL = process.env.WEBHOOK_URL || "";
const STATE_FILE = process.env.STATE_FILE || ".state.json";

// 真实目标页面（优先静态列表 / 可直接 fetch 的页面）
// 每条记录：tag 标签、url 信息来源地址、name 来源名称、note 说明
// 推送时会附上信息来源地址，便于回溯原文。
const TARGETS = [
  {
    tag: "小说榜",
    name: "起点中文网·排行榜",
    url: "https://www.qidian.com/rank/",
    note: "月票榜 / 留存榜 / 签约新书榜",
  },
  {
    tag: "影视排档",
    name: "中国大陆院线电影日历",
    url: "https://ichigokk.github.io/mainland-movie-calendar/",
    note: "已定档影片，开源静态页每日自动更新",
  },
  {
    tag: "考试消息",
    name: "中国教育考试网·考试资讯",
    url: "https://www.neea.edu.cn/html1/category/16093/615-1.htm",
    note: "考研 / 成考 / 高考 / 教资等官方公告",
  },
];

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

// 只取页面主体片段，避免时间戳/广告造成误报；正式使用可改成正则提取条目
function extractKey(html) {
  return html.slice(2000, 12000);
}

async function fetchBody(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; WatchBot/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// 组装企微推送文本：标题 + 来源名称 + 来源地址 + 说明 + 指纹
function buildContent(item, fingerprint) {
  const lines = [
    `【${item.tag}】检测到更新`,
    `来源：${item.name}`,
    `地址：${item.url}`,
  ];
  if (item.note) lines.push(`说明：${item.note}`);
  lines.push(`指纹：${fingerprint.slice(0, 12)}`);
  return lines.join("\n");
}

async function sendHook(item, fingerprint) {
  if (!WEBHOOK_URL) {
    console.warn("[skip] WEBHOOK_URL 未配置");
    return { ok: false, reason: "no-webhook" };
  }
  // 企微机器人固定格式：msgtype=text
  const payload = {
    msgtype: "text",
    text: {
      content: buildContent(item, fingerprint),
    },
  };
  const r = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const respText = await r.text();
  return { ok: r.ok, status: r.status, resp: respText };
}

async function main() {
  const state = loadState();
  const results = [];

  for (const item of TARGETS) {
    try {
      const html = await fetchBody(item.url);
      const fp = sha256(extractKey(html));
      const prev = state[item.tag];

      if (fp !== prev) {
        state[item.tag] = fp;
        const hook = await sendHook(item, fp);
        // 结果记录里保留来源地址，便于日志回溯
        results.push({
          tag: item.tag,
          status: "updated",
          source: item.url,
          sourceName: item.name,
          hook,
        });
      } else {
        results.push({
          tag: item.tag,
          status: "no-change",
          source: item.url,
          sourceName: item.name,
        });
      }
    } catch (e) {
      results.push({
        tag: item.tag,
        status: "error",
        source: item.url,
        sourceName: item.name,
        error: String(e),
      });
    }
  }

  saveState(state);
  console.log(JSON.stringify(results, null, 2));

  // 个别来源失败不阻断整轮推送；错误结果已在 results 和日志里保留
  const failed = results.filter((r) => r.status === "error");
  if (failed.length > 0) {
    console.warn(
      `[warn] ${failed.length} 个来源抓取失败：${failed.map((f) => f.tag).join("、")}`
    );
  }
}

main();
