# call-chain-atlas

为任意软件工程生成离线单文件、纯中文交互式调用链图谱 HTML 的 Agent Skill：三层业务主流程图、横向子流程图递归下钻、上下默认 50/50 可拖拽分屏、节点详情弹窗、右侧代码调用链路树与全量反查清册。

## 效果示例

业务主图总览：核心业务主流程（主干）、后台支撑与辅助流程、数据与基础设施三层结构，左侧为外部入口。

![业务主图三层结构总览](./assets/demo-overview.png)

业务主流程图：横向三层主图、点击节点进入子图，上下 50/50 对半分屏，右侧为可收起的「代码调用链路树」。

![业务主流程图与子图下钻](./assets/demo-main.png)

全量端点与代码反查：按模块、源码路径、职责检索，点击行直达对应子流程图。

![全量端点与代码反查](./assets/demo-reverse-lookup.png)

## 使用

将本目录作为 skill 安装（保留 `SKILL.md`、`references/`、`resources/`、`scripts/` 结构），在对话中手动点名 `call-chain-atlas` 触发，详见 [SKILL.md](./SKILL.md)。

## 目录

- `SKILL.md`：触发条件、视觉与交互红线、标准作业流程
- `references/data-schema.md`：`atlas-data.json` 通用数据格式
- `scripts/build_atlas.mjs`：一键构建单文件离线 HTML
- `scripts/verify_atlas.mjs`：自动化全量校验
- `scripts/capture_atlas.mjs`：无头浏览器截屏验收
- `resources/template.html`：图谱页面模板
- `assets/`：README 效果示例截图

## 开源协议

[MIT](./LICENSE)
