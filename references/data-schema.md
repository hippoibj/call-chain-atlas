# 通用调用链图谱数据规范（`atlas-data.json`）

`build_atlas.mjs` 将符合本规范的 JSON 文件注入 [template.html](../resources/template.html)，生成零外部依赖的离线单文件交互式 HTML。

---

## 顶层结构

| 字段 | 必填 | 类型 | 说明 |
| :--- | :---: | :--- | :--- |
| `meta` | 是 | `object` | 标题、徽标文字与全量视角文案 |
| `modes` | 否 | `Array<{ id, label }>` | 运行形态切换项（如私有化/平台、开发/生产）；省略或为空数组时隐藏顶栏形态切换器 |
| `stages` | 是 | `Array<Stage>` | 顶层阶段/领域清单，用于分组与节点徽标 |
| `mainGraph` | 是 | `MainGraph` | 三层业务主流程图（入口 / 核心主干 / 辅助支撑 / 基础设施 / 连线） |
| `topology` | 否 | `TopologyGraph` | 部署/网络/模块拓扑图；省略时隐藏左上角视角切换胶囊 |
| `chains` | 是 | `Array<Chain>` | 全部横向子流程图与方法级调用树 |
| `referenceTables` | 否 | `Array<RefTable>` | 任意张自定义反查清册；省略或为空数组时隐藏顶栏反查按钮 |

---

## 各字段详细说明

### 1. `meta`
```json
{
  "title": "示例研发平台 · 调用链图谱",
  "brandMark": "图",
  "modeAllLabel": "全部",
  "coreTierTitle": "核心业务主流程（主干）",
  "auxTierTitle": "后台支撑与辅助流程",
  "infraTierTitle": "数据与基础设施",
  "entryTierTitle": "外部入口"
}
```
后五项均为可选，有默认中文文案。

### 2. `stages`
```json
[
  { "id": "S1", "code": "S1", "name": "接入鉴权", "short": "接入鉴权", "desc": "入口拦截与权限裁决" }
]
```

### 3. `mainGraph`（三层业务主流程图）
支持两种模式：
- **自动排布模式**：只需填 `entries`、`coreNodes`、`auxNodes`、`infraNodes`、`edges`（可省略 `x/y/w/h`、`width/height`、`zones` 和边 `d`），`build_atlas.mjs` 自动计算三层均匀无重叠坐标与正交连线路径。
- **精调模式**：显式提供 `width`、`height`、`zones[]`、节点 `x/y/w/h` 与边 `d`/`lx`/`ly`，用于把交叉压至最低。

节点语义配色 `kind` 固定取值：`ext`（冷石板灰）、`sec`（暖砂琥珀）、`core`（雾蓝）、`srch`（鼠尾草绿）、`py`（烟熏紫）、`sto`（柔和青）、`err`（浅玫瑰红）。

```json
{
  "entries": [
    { "id": "m-web", "kind": "ext", "title": "管理控制台", "sub": "浏览器用户入口", "chains": ["auth-flow"] }
  ],
  "coreNodes": [
    { "id": "m-auth", "kind": "sec", "stage": "S1", "mod": "gateway", "title": "统一鉴权与路由", "sub": "验签、限流与权限校验", "chains": ["auth-flow"] },
    { "id": "m-biz", "kind": "core", "stage": "S2", "mod": "order-svc", "title": "核心业务处理", "sub": "任务编排与状态流转", "chains": ["submit-task"] }
  ],
  "auxNodes": [
    { "id": "m-job", "kind": "py", "stage": "S3", "mod": "worker", "title": "后台异步任务", "sub": "重试、巡检与通知推送", "chains": ["async-retry"] }
  ],
  "infraNodes": [
    { "id": "m-db", "kind": "sto", "title": "PostgreSQL 17", "sub": "业务表与任务状态表", "chains": ["submit-task"] }
  ],
  "edges": [
    { "from": "m-web", "to": "m-auth", "tier": "core", "label": "请求", "style": "solid" },
    { "from": "m-auth", "to": "m-biz", "tier": "core", "label": "放行", "style": "solid" },
    { "from": "m-biz", "to": "m-job", "tier": "aux", "label": "投递", "style": "dashed" },
    { "from": "m-job", "to": "m-db", "tier": "aux", "label": "读写", "style": "solid" }
  ]
}
```
> 注意：`coreNodes` 与 `auxNodes` 必须填写 `mod`（工程模块标识）与 `chains`（覆盖的 `chainId` 数组）；全部 `chains[].id` 必须被主图节点完整覆盖。

### 4. `topology`（可选部署/模块拓扑图）
```json
{
  "width": 1252,
  "height": 620,
  "zones": [
    { "id": "z-app", "x": 40, "y": 40, "w": 1170, "h": 150, "title": "应用网段" }
  ],
  "nodes": [
    { "id": "t-api", "svcId": "api", "zone": "z-app", "kind": "core", "x": 80, "y": 80, "w": 220, "h": 86, "title": "接口服务", "sub": "端口 :8080", "mode": "" }
  ],
  "edges": [
    { "from": "t-api", "to": "t-db", "label": "读写库", "style": "solid", "d": "M ..." }
  ],
  "services": [
    { "id": "api", "name": "接口服务", "port": ":8080", "type": "core", "optional": false, "role": "对外接口入口", "auth": "JWT 验签", "file": "src/main.ts", "chains": ["auth-flow"] }
  ]
}
```

### 5. `chains`（横向子流程图 + 调用树）
每个步骤（或分支项）直接内嵌纯中文画布文案与弹窗代码详情，避免拆成两份映射文件容易漂移：

```json
{
  "id": "submit-task",
  "stageId": "S2",
  "title": "工单提交与异步派发",
  "shortTitle": "工单提交与派发",
  "startLabel": "开始：提交研发工单",
  "endLabel": "结束：入库并异步派发",
  "entry": "POST /api/v1/tickets",
  "perm": "已登录且具项目成员权限",
  "summary": "校验工单参数后写入数据库并按模式投递异步处理任务。",
  "tables": ["t_ticket", "t_async_job"],
  "steps": [
    {
      "id": "st-1",
      "step": "1",
      "type": "core",
      "zhTitle": "校验工单必填参数",
      "zhSub": "拦截非法状态与重复编号",
      "sig": "TicketController.createTicket()",
      "desc": "核验标题、所属迭代与指派人是否存在，防重复提交。",
      "file": "src/ticket/TicketController.ts",
      "tables": ["t_ticket"],
      "details": ["标题为空返 400", "重复编号返 409"]
    },
    {
      "step": "2",
      "branchLabel": "按执行模式切换",
      "branches": [
        {
          "id": "st-2a",
          "step": "2A",
          "type": "py",
          "mode": "async",
          "branchTag": "异步模式",
          "zhTitle": "投递异步执行任务",
          "zhSub": "落库后立即返回受理编号",
          "sig": "JobPublisher.enqueue()",
          "desc": "写入任务表并通知后台 worker 消费。",
          "file": "src/job/JobPublisher.ts",
          "tables": ["t_async_job"],
          "jumpTo": "async-retry"
        },
        {
          "id": "st-2b",
          "step": "2B",
          "type": "core",
          "mode": "sync",
          "branchTag": "同步模式",
          "zhTitle": "原地同步完成流转",
          "zhSub": "单事务写入工单与结果",
          "sig": "TicketService.createSync()",
          "desc": "适合轻量环境或本地调试。",
          "file": "src/ticket/TicketService.ts",
          "tables": ["t_ticket"]
        }
      ]
    }
  ],
  "tree": {
    "id": "tr-0",
    "type": "core",
    "sig": "TicketController.createTicket()",
    "note": "HTTP 入口",
    "file": "src/ticket/TicketController.ts",
    "children": [
      {
        "id": "tr-1",
        "type": "py",
        "branch": "异步",
        "sig": "JobPublisher.enqueue()",
        "note": "写 t_async_job 并唤醒后台",
        "jumpTo": "async-retry"
      }
    ]
  }
}
```

### 6. `referenceTables`（可选动态反查清册）
任意数量、任意技术栈清册：
```json
[
  {
    "id": "routes",
    "label": "前端路由清单",
    "filterColumn": "module",
    "filterPlaceholder": "搜索路由、页面或接口…",
    "columns": [
      { "key": "module", "label": "模块", "kind": "badge", "width": "100px" },
      { "key": "method", "label": "方法", "kind": "method", "width": "70px" },
      { "key": "path", "label": "路径", "kind": "mono", "width": "26%" },
      { "key": "handler", "label": "入口与服务", "kind": "mono" },
      { "key": "tables", "label": "读写表", "kind": "tables", "width": "16%" }
    ],
    "rows": [
      {
        "module": "ticket",
        "method": "POST",
        "path": "/api/v1/tickets",
        "handler": "TicketController.createTicket()",
        "tables": "t_ticket, t_async_job",
        "file": "src/ticket/TicketController.ts",
        "chainId": "submit-task"
      }
    ]
  }
]
```
`kind` 支持取值：`text`（默认）、`mono`、`method`（HTTP 方法彩标）、`badge`（中性标签）、`badge-py` / `badge-core` / `badge-srch` / `badge-sec` / `badge-sto`、`tables`（青色等宽字）。若行内含 `file` 字段，`verify_atlas.mjs --repo` 会一并校验磁盘存在性。

---

## 纯中文清爽度与禁用词约定

- `zhTitle`：长度 ≤ 16 字符，不含 `()`、`.java` / `.ts` / `.py` 等源码后缀；
- `zhSub`：长度 ≤ 22 字符，简短说明业务动作；
- `verify_atlas.mjs` 会自动拦截禁用套词（`拍板、兜底、双轨、抓手、赋能、拉齐、收口、穿透、真相源、一等公民、核心底座、远期基石、能力闭环、三大、四大、七大、九大`）与任何外部 CDN URL。
