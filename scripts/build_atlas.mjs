#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const templatePath = path.resolve(__dirname, "..", "resources", "template.html");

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

function autoLayoutMainGraph(data) {
  const mg = structuredClone(data.mainGraph || {});
  const meta = data.meta || {};
  const entries = mg.entries || [];
  const coreNodes = mg.coreNodes || [];
  const auxNodes = mg.auxNodes || [];
  const infraNodes = mg.infraNodes || [];
  const edges = mg.edges || [];

  const needsAuto = [...entries, ...coreNodes, ...auxNodes, ...infraNodes].some(n => n.x == null || n.y == null);
  if (!needsAuto && mg.width && mg.height && mg.zones) {
    return mg;
  }

  const entryW = 148, entryH = 48, entryGap = 14;
  const coreW = 198, coreH = 96, coreGap = 56;
  const auxW = 216, auxH = 88, auxGap = 42;
  const infraW = 264, infraH = 64, infraGap = 40;

  const entryColW = entries.length ? entryW + 62 : 0;
  const startX = 24 + entryColW + (entries.length ? 22 : 0);

  const coreSpan = coreNodes.length ? coreNodes.length * coreW + (coreNodes.length - 1) * coreGap : 480;
  const auxSpan = auxNodes.length ? auxNodes.length * auxW + (auxNodes.length - 1) * auxGap : 0;
  const infraSpan = infraNodes.length ? infraNodes.length * infraW + (infraNodes.length - 1) * infraGap : 0;
  const bodySpan = Math.max(coreSpan, auxSpan, infraSpan);

  const coreY = 70;
  const auxY = 238;
  const infraY = auxNodes.length ? 394 : 254;

  // 布局核心主干
  const coreOffset = startX + (bodySpan - coreSpan) / 2;
  coreNodes.forEach((n, i) => {
    n.x = Math.round(coreOffset + i * (coreW + coreGap));
    n.y = coreY; n.w = coreW; n.h = coreH;
  });

  // 布局外部入口
  if (entries.length) {
    const totalEH = entries.length * entryH + (entries.length - 1) * entryGap;
    const ey0 = Math.round(coreY + (coreH - totalEH) / 2);
    entries.forEach((n, i) => {
      n.x = 24; n.y = ey0 + i * (entryH + entryGap); n.w = entryW; n.h = entryH;
    });
  }

  // 布局辅助支撑层
  if (auxNodes.length) {
    const auxOffset = startX + (bodySpan - auxSpan) / 2;
    auxNodes.forEach((n, i) => {
      n.x = Math.round(auxOffset + i * (auxW + auxGap));
      n.y = auxY; n.w = auxW; n.h = auxH;
    });
  }

  // 布局基础设施层
  if (infraNodes.length) {
    const infraOffset = startX + (bodySpan - infraSpan) / 2;
    infraNodes.forEach((n, i) => {
      n.x = Math.round(infraOffset + i * (infraW + infraGap));
      n.y = infraY; n.w = infraW; n.h = infraH;
    });
  }

  const zones = [];
  if (entries.length) {
    zones.push({ id: "z-ext", x: 12, y: 34, w: entryW + 24, h: Math.max(150, entries.length * entryH + (entries.length - 1) * entryGap + 60), title: meta.entryTierTitle || "外部入口" });
  }
  const tierX = startX - 16;
  const tierW = bodySpan + 32;
  zones.push({ id: "z-core-tier", x: tierX, y: 34, w: tierW, h: 148, title: meta.coreTierTitle || "核心业务主流程（主干）" });
  if (auxNodes.length) {
    zones.push({ id: "z-aux-tier", x: tierX, y: 206, w: tierW, h: 136, title: meta.auxTierTitle || "后台支撑与辅助流程" });
  }
  if (infraNodes.length) {
    zones.push({ id: "z-data-tier", x: tierX, y: infraY - 30, w: tierW, h: infraH + 44, title: meta.infraTierTitle || "数据与基础设施" });
  }

  const allNodes = [...entries, ...coreNodes, ...auxNodes, ...infraNodes];
  const nodeMap = Object.fromEntries(allNodes.map(n => [n.id, n]));

  // 自动生成正交路径（若未手工指定 d）
  edges.forEach((e, idx) => {
    if (e.d) return;
    const a = nodeMap[e.from], b = nodeMap[e.to];
    if (!a || !b) return;
    const acx = a.x + a.w / 2, acy = a.y + a.h / 2;
    const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
    if (Math.abs(acy - bcy) < 40) {
      // 同层水平连线
      const forward = acx < bcx;
      const x1 = forward ? a.x + a.w : a.x;
      const x2 = forward ? b.x : b.x + b.w;
      const y = Math.round(bcy);
      e.d = `M ${x1} ${y} L ${x2} ${y}`;
      e.lx = Math.round((x1 + x2) / 2);
      e.ly = y - 12;
    } else if (acy < bcy) {
      // 上层 → 下层：沿层间走廊正交折线（按索引微错走廊高度防共线）
      const x1 = Math.round(acx), y1 = a.y + a.h;
      const x2 = Math.round(bcx), y2 = b.y;
      const midY = Math.round((y1 + y2) / 2 + ((idx % 3) - 1) * 8);
      e.d = Math.abs(x1 - x2) < 8
        ? `M ${x1} ${y1} L ${x1} ${y2}`
        : `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
      e.lx = Math.round((x1 + x2) / 2);
      e.ly = midY - 2;
    } else {
      // 下层 → 上层
      const x1 = Math.round(acx), y1 = a.y;
      const x2 = Math.round(bcx), y2 = b.y + b.h;
      const midY = Math.round((y1 + y2) / 2);
      e.d = Math.abs(x1 - x2) < 8
        ? `M ${x1} ${y1} L ${x1} ${y2}`
        : `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
      e.lx = Math.round((x1 + x2) / 2);
      e.ly = midY - 2;
    }
  });

  mg.entries = entries;
  mg.coreNodes = coreNodes;
  mg.auxNodes = auxNodes;
  mg.infraNodes = infraNodes;
  mg.edges = edges;
  mg.zones = zones;
  mg.width = Math.ceil(tierX + tierW + 24);
  mg.height = Math.ceil((infraNodes.length ? infraY + infraH + 40 : auxNodes.length ? auxY + auxH + 40 : coreY + coreH + 54));
  return mg;
}

const args = parseArgs(process.argv.slice(2));
if (!args.data || !args.out) {
  console.error("用法: node build_atlas.mjs --data <atlas-data.json> --out <输出HTML路径>");
  process.exit(1);
}

const dataPath = path.resolve(args.data);
const outPath = path.resolve(args.out);
if (!fs.existsSync(dataPath)) {
  console.error("数据文件不存在:", dataPath);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(dataPath, "utf8"));
if (!raw.meta || !Array.isArray(raw.chains) || !raw.chains.length || !raw.mainGraph) {
  console.error("数据格式不完整：必须包含 meta、mainGraph 与非空 chains 数组");
  process.exit(1);
}

raw.mainGraph = autoLayoutMainGraph(raw);

const tpl = fs.readFileSync(templatePath, "utf8");
if (!tpl.includes("/*__ATLAS_DATA__*/")) {
  console.error("模板缺少 /*__ATLAS_DATA__*/ 注入点");
  process.exit(1);
}

const jsonStr = JSON.stringify(raw).replace(/<\/script/gi, "<\\/script");
const html = tpl.replace("/*__ATLAS_DATA__*/", jsonStr);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, "utf8");
console.log("[OK] 已生成:", outPath, "字节:", Buffer.byteLength(html, "utf8"), "行数:", html.split(/\r?\n/).length);
