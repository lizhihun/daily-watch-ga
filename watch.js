// watch.js — GitHub Actions 定时抓取 + 比对 + 企微推送
// 状态持久化用 Actions 缓存/制品；本脚本读写本地 STATE_FILE
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");

const WEBHOOK_URL = process.env.WEBHOOK_URL || "";
const STATE_FILE = process.env.STATE_FILE || ".state.json";

// 在这里填真实目标页面（静态列表/可直接 fetch 的接口优先）
const TARGETS = [
  { tag: "小说榜", url: "https://example.com/novel-list" },
  { tag: "影视排档", url: "https://example.com/movie-schedule" },
  { tag: "考试消息", url: "https://example.com/exam-notice" },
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

async function sendHook(tag, url, fingerprint) {
  if (!WEBHOOK_URL) {
    console.warn("[skip] WEBHOOK_URL 未配置");
    return { ok: false, reason: "no-webhook" };
  }
  // 企微机器人固定格式：msgtype=text
  const payload = {
    msgtype: "text",
    text: {
      content: `【${tag}】检测到更新\n来源：${url}\n指纹：${fingerprint.slice(0, 12)}`,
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
        const hook = await sendHook(item.tag, item.url, fp);
        results.push({ tag: item.tag, status: "updated", hook });
      } else {
        results.push({ tag: item.tag, status: "no-change" });
      }
    } catch (e) {
      results.push({ tag: item.tag, status: "error", error: String(e) });
    }
  }

  saveState(state);
  console.log(JSON.stringify(results, null, 2));

  // 有抓取错误时让任务显式失败，便于在 Actions 里看到红色标记
  if (results.some((r) => r.status === "error")) process.exit(1);
}

main();
