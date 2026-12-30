#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      args[k] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    }
  }
  return args;
}

function findBrowser() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

const args = parseArgs(process.argv.slice(2));
if (!args.html || !args["out-dir"]) {
  console.error("用法: node capture_atlas.mjs --html <HTML路径> --out-dir <截图输出目录>");
  process.exit(1);
}

const htmlPath = path.resolve(args.html);
const outDir = path.resolve(args["out-dir"]);
fs.mkdirSync(outDir, { recursive: true });

const browser = findBrowser();
if (!browser) {
  console.error("未找到本机 Chrome 或 Edge 浏览器可执行文件，无法执行无头截屏。");
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, "utf8");
const m = html.match(/const ATLAS_DATA = (\{[\s\S]*?\});\s*\n/);
if (!m) {
  console.error("无法从 HTML 提取 ATLAS_DATA（请确认由 build_atlas.mjs 构建）");
  process.exit(1);
}
const data = new Function("return " + m[1])();
const chains = data.chains || [];
const baseUrl = pathToFileURL(htmlPath).href;

// 自动挑选代表性视图
const shots = [{ file: "shot_main.png", hash: "#overview/main" }];
if (data.topology && data.topology.nodes && data.topology.nodes.length) {
  shots.push({ file: "shot_topo.png", hash: "#overview/topo" });
}
const branchChain = chains.find(c => (c.steps || []).some(s => s.branches)) || chains[0];
if (branchChain) shots.push({ file: "shot_l1.png", hash: "#chain/" + branchChain.id });

// 查找第一条带 jumpTo 的深度 2 下钻与模态窗样例
let l2Shot = null, modalShot = null;
for (const c of chains) {
  for (const s of c.steps || []) {
    const items = s.branches ? s.branches : [s];
    for (const n of items) {
      if (n.jumpTo && chains.some(x => x.id === n.jumpTo)) {
        if (!l2Shot) l2Shot = { file: "shot_l2.png", hash: `#chain/${c.id}/${n.jumpTo}?from=${encodeURIComponent(n.id)}` };
        if (!modalShot) modalShot = { file: "shot_modal.png", hash: `#chain/${c.id}?node=${encodeURIComponent(n.id)}` };
      }
    }
  }
}
if (l2Shot) shots.push(l2Shot);
if (modalShot) shots.push(modalShot);
if (Array.isArray(data.referenceTables) && data.referenceTables.length) {
  shots.push({ file: "shot_ref.png", hash: "#ref" });
}

for (const s of shots) {
  const out = path.join(outDir, s.file);
  console.log("[CAPTURE]", s.file, "<-", s.hash);
  execFileSync(
    browser,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--window-size=1440,900",
      "--virtual-time-budget=3000",
      "--screenshot=" + out,
      baseUrl + s.hash
    ],
    { stdio: "ignore" }
  );
  const sz = fs.statSync(out).size;
  console.log("  size:", sz, "bytes");
  if (sz < 25000) {
    const diag = spawnSync(browser, ["--headless=new", "--disable-gpu", "--no-sandbox", "--enable-logging=stderr", "--virtual-time-budget=2000", "--dump-dom", baseUrl + s.hash], { encoding: "utf8" });
    console.error("[ERROR] 截图异常偏小，疑为空白/JS 报错！浏览器日志：");
    console.error((diag.stderr || "").split(/\r?\n/).filter(l => /CONSOLE|ERROR|Uncaught|Syntax/i.test(l)).slice(0, 15).join("\n"));
    process.exit(1);
  }
}
console.log("[OK] 全部截图完成，共", shots.length, "张 ->", outDir);
