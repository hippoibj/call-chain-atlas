#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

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

const args = parseArgs(process.argv.slice(2));
if (!args.html) {
  console.error("用法: node verify_atlas.mjs --html <HTML路径> [--repo <仓库根目录>] [--max-main-cross 1] [--max-topo-cross 3]");
  process.exit(1);
}

const htmlPath = path.resolve(args.html);
const repoRoot = args.repo ? path.resolve(args.repo) : null;
const maxMainCross = args["max-main-cross"] != null ? Number(args["max-main-cross"]) : 1;
const maxTopoCross = args["max-topo-cross"] != null ? Number(args["max-topo-cross"]) : 3;

const html = fs.readFileSync(htmlPath, "utf8");
console.log("[OK] HTML 存在, 字节:", Buffer.byteLength(html, "utf8"), "行数:", html.split(/\r?\n/).length);

const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) throw new Error("未找到 <script> 块");
const js = m[1];

// 1) 语法校验
new Function(js);
console.log("[OK] 全部 JS 语法零错误");

// 2) 提取运行期数据与布局函数
const splitIdx = js.indexOf("// ==================== 全局状态与递归下钻栈");
if (splitIdx < 0) throw new Error("未找到模板分段边界");
const box = new Function(
  js.slice(0, splitIdx) +
    "; return { ATLAS_DATA, MAIN_NODES, MAIN_EDGES, TOPOLOGY, CHAINS, REF_TABLES, computeMainLayout, computeTopoLayout, computeSubflowLayout };"
)();

const chainIds = new Set(box.CHAINS.map(c => c.id));
const badChains = [];
const badJumps = [];
const allFiles = new Set();

function walkTree(t, cid) {
  if (!t) return;
  if (t.file) allFiles.add(t.file);
  if (t.jumpTo && !chainIds.has(t.jumpTo)) badJumps.push(cid + " tree -> " + t.jumpTo);
  if (t.children) t.children.forEach(x => walkTree(x, cid));
}

box.CHAINS.forEach(c => {
  if (!c.id || !c.steps || !c.steps.length || !c.tree) badChains.push(c.id || "<missing>");
  (c.steps || []).forEach(s => {
    const items = s.branches ? s.branches : [s];
    items.forEach(n => {
      if (n.file) allFiles.add(n.file);
      if (n.jumpTo && !chainIds.has(n.jumpTo)) badJumps.push(c.id + "." + n.id + " -> " + n.jumpTo);
    });
  });
  walkTree(c.tree, c.id);
});

const coveredInMain = new Set();
box.MAIN_NODES.forEach(n => {
  (n.chains || []).forEach(cid => {
    if (!chainIds.has(cid)) badJumps.push("MAIN:" + n.id + " -> " + cid);
    coveredInMain.add(cid);
  });
});
const missingInMain = [...chainIds].filter(cid => !coveredInMain.has(cid));

if (box.TOPOLOGY && Array.isArray(box.TOPOLOGY.services)) {
  box.TOPOLOGY.services.forEach(s => {
    if (s.file) allFiles.add(s.file);
    (s.chains || []).forEach(cid => { if (!chainIds.has(cid)) badJumps.push("SVC:" + s.id + " -> " + cid); });
  });
}
box.REF_TABLES.forEach(t => {
  (t.rows || []).forEach(r => {
    if (r.file) allFiles.add(r.file);
    if (r.chainId && !chainIds.has(r.chainId)) badJumps.push("REF:" + t.id + " -> " + r.chainId);
  });
});

console.log("[INFO] CHAINS:", box.CHAINS.length, "REF_TABLES:", box.REF_TABLES.length, "HAS_TOPO:", !!box.TOPOLOGY);
console.log("[CHECK] 非法链定义:", badChains.length, badChains);
console.log("[CHECK] 悬空 chainId/jumpTo:", badJumps.length, badJumps);
console.log("[CHECK] 主图覆盖子流程图:", coveredInMain.size + "/" + chainIds.size, "未覆盖:", missingInMain);

// 3) 源码相对路径磁盘校验
let missingFiles = [];
if (repoRoot) {
  allFiles.forEach(rel => {
    const full = path.join(repoRoot, String(rel).replace(/\//g, path.sep));
    if (!fs.existsSync(full)) missingFiles.push(rel);
  });
  console.log("[CHECK] 唯一源码文件路径:", allFiles.size, "缺失:", missingFiles.length, missingFiles);
} else {
  console.log("[SKIP] 未传入 --repo，跳过磁盘源码路径校验（共收集 " + allFiles.size + " 条）");
}

// 4) 主图模块标识校验
const bizMainNodes = box.MAIN_NODES.filter(n => !n.isEntry && n.tier !== "data");
const missingMods = bizMainNodes.filter(n => !n.mod || !String(n.mod).trim()).map(n => n.id);
const coreCnt = bizMainNodes.filter(n => n.tier === "core").length;
const auxCnt = bizMainNodes.filter(n => n.tier === "aux").length;
console.log("[CHECK] 主图层次:", coreCnt + " 核心 + " + auxCnt + " 辅助", "模块标识:", (bizMainNodes.length - missingMods.length) + "/" + bizMainNodes.length, "缺失:", missingMods);

// 5) 纯中文清爽度校验
const zhIssues = [];
let totalSubNodes = 0;
box.MAIN_NODES.forEach(n => {
  if (!n.title || n.title.length > 16 || /[()]|\.(java|ts|tsx|js|py|go)$/.test(n.title)) zhIssues.push("MAIN title: " + n.id + " => " + n.title);
  if (!n.sub || n.sub.length > 22) zhIssues.push("MAIN sub: " + n.id + " => " + n.sub);
});
box.CHAINS.forEach(c => {
  const st = c.shortTitle || c.title || "";
  if (!st || st.length > 16) zhIssues.push("shortTitle 超长: " + c.id + " => " + st);
  (c.steps || []).forEach(s => {
    const items = s.branches ? s.branches : [s];
    items.forEach(n => {
      totalSubNodes++;
      if (!n.zhTitle || n.zhTitle.length > 16 || /[()]|\.(java|ts|tsx|js|py|go)$/.test(n.zhTitle)) zhIssues.push("zhTitle 不规范: " + c.id + "." + n.id + " => " + n.zhTitle);
      if (!n.zhSub || n.zhSub.length > 22 || /[()]|\.(java|ts|tsx|js|py|go)$/.test(n.zhSub)) zhIssues.push("zhSub 不规范: " + c.id + "." + n.id + " => " + n.zhSub);
    });
  });
});
console.log("[CHECK] 子图节点纯中文校验:", totalSubNodes, "问题数:", zhIssues.length, zhIssues);

// 6) 几何零碰撞与交叉穿刺校验
function findOverlaps(items, label) {
  const hits = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 0 && oy > 0) hits.push(`${label}: ${a.id} 与 ${b.id} 重叠(${ox.toFixed(1)}x${oy.toFixed(1)})`);
  }
  return hits;
}
function parseSegs(d) {
  const pts = (String(d || "").match(/[ML]\s*[\d.]+\s+[\d.]+/g) || []).map(p => p.replace(/[ML]\s*/, "").split(/\s+/).map(Number));
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]);
  return segs;
}
function segCross(a, b) {
  const [[x1, y1], [x2, y2]] = a, [[x3, y3], [x4, y4]] = b;
  const h1 = Math.abs(y1 - y2) < 1e-6, v1 = Math.abs(x1 - x2) < 1e-6;
  const h2 = Math.abs(y3 - y4) < 1e-6, v2 = Math.abs(x3 - x4) < 1e-6;
  if (h1 && v2 && x3 > Math.min(x1, x2) + 1 && x3 < Math.max(x1, x2) - 1 && y1 > Math.min(y3, y4) + 1 && y1 < Math.max(y3, y4) - 1) return [x3, y1];
  if (v1 && h2 && x1 > Math.min(x3, x4) + 1 && x1 < Math.max(x3, x4) - 1 && y3 > Math.min(y1, y2) + 1 && y3 < Math.max(y1, y2) - 1) return [x1, y3];
  return null;
}
function segHitsNode(seg, n) {
  const [[x1, y1], [x2, y2]] = seg;
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2), minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  if (Math.abs(y1 - y2) < 1e-6) return y1 > n.y + 2 && y1 < n.y + n.h - 2 && maxX > n.x + 2 && minX < n.x + n.w - 2;
  if (Math.abs(x1 - x2) < 1e-6) return x1 > n.x + 2 && x1 < n.x + n.w - 2 && maxY > n.y + 2 && minY < n.y + n.h - 2;
  return false;
}
function auditEdges(label, nodes, edges, checkPierce = true) {
  let cross = 0, pierce = 0;
  for (let i = 0; i < edges.length; i++) {
    const sa = parseSegs(edges[i].d);
    for (let j = i + 1; j < edges.length; j++) {
      const sb = parseSegs(edges[j].d);
      for (const a of sa) for (const b of sb) if (segCross(a, b)) cross++;
    }
    if (checkPierce) {
      for (const a of sa) for (const n of nodes) {
        if (n.id === edges[i].from || n.id === edges[i].to) continue;
        if (segHitsNode(a, n)) pierce++;
      }
    }
  }
  return { label, cross, pierce };
}

const mainLay = box.computeMainLayout();
const topoLay = box.TOPOLOGY ? box.computeTopoLayout() : null;
const overlaps = [
  ...findOverlaps(mainLay.nodes, "MAIN"),
  ...(topoLay ? findOverlaps(topoLay.nodes, "TOPO") : [])
];
let l1Cross = 0;
const nonWideL1 = [];
box.CHAINS.forEach(c => {
  const lay = box.computeSubflowLayout(c);
  overlaps.push(...findOverlaps([...lay.nodes, ...lay.diamonds], "L1:" + c.id));
  l1Cross += auditEdges("L1:" + c.id, [...lay.nodes, ...lay.diamonds], lay.edges, false).cross;
  if (lay.width < lay.height) nonWideL1.push(`${c.id}(${lay.width}x${lay.height})`);
});
const mainAudit = auditEdges("MAIN", mainLay.nodes, mainLay.edges, true);
const topoAudit = topoLay ? auditEdges("TOPO", topoLay.nodes, topoLay.edges, true) : { label: "TOPO", cross: 0, pierce: 0 };

console.log("[CHECK] 全量几何碰撞数:", overlaps.length, overlaps);
console.log("[CHECK] 线条交叉/穿刺 =>", JSON.stringify({ mainAudit, topoAudit, l1Cross }));
console.log("[CHECK] 横向宽屏子图校验 非宽屏:", nonWideL1.length, nonWideL1);

// 7) 禁用词与零外链校验
const banned = ["拍板","兜底","双轨","抓手","赋能","拉齐","收口","穿透","真相源","一等公民","核心底座","远期基石","能力闭环","三大","四大","七大","九大"];
const hitBanned = banned.filter(w => html.includes(w));
console.log("[CHECK] 禁用词命中:", hitBanned.length, hitBanned);

const extLinks = html.match(/https?:\/\/(?!(127\.0\.0\.1|localhost|www\.w3\.org\/2000\/svg|kb-search|kb-core-api))/gi) || [];
console.log("[CHECK] 外部 URL 引用:", extLinks.length, extLinks.slice(0, 10));

const failed =
  badChains.length || badJumps.length || missingInMain.length || missingFiles.length ||
  missingMods.length || zhIssues.length || overlaps.length ||
  mainAudit.pierce || topoAudit.pierce || mainAudit.cross > maxMainCross ||
  topoAudit.cross > maxTopoCross || l1Cross > 0 || nonWideL1.length ||
  hitBanned.length || extLinks.length;

if (failed) {
  console.error("[FAIL] 存在未通过的校验项！");
  process.exit(1);
}
console.log("[ALL PASS] 全部校验 100% 通过！");
