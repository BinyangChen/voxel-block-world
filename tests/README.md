# QA 资产说明（tests/）

本目录是「像素方块世界」的质量保障资产，**不修改游戏源码**，所有测试通过浏览器直接运行。

## 文件清单

| 文件 | 用途 |
|---|---|
| `QA_STRATEGY.md` | 风险分级、四层测试策略、覆盖优先级、Bug 分级、质量门与回归判定、已知文档偏差 |
| `SMOKE_TEST.md` | 桌面端端到端烟雾路径：16 步（11 阻塞 + 5 非阻塞），从点击开始到重载持久化 |
| `CASES_CORE.md` | 高风险模块详细用例：碰撞 / DDA 射线 / 区块重建 / 存档恢复 / 移动端触控，共 23 条 |
| `harness.html` | 浏览器直跑的零依赖单元测试页，38 条自动用例，导入真实源码模块 |
| `README.md` | 本文件 |

## 运行自动测试（harness.html）

项目无 `package.json`、无构建步骤、无 npm 依赖，Three.js 走 CDN importmap，**必须用 http:// 访问**（`file://` 会因 CORS 阻止 ES Module 相对导入）。

```bash
# 1. 在项目根目录启动静态服务器
cd D:/work_tools/WorkBuddy_work/my_world
python -m http.server 5000

# 2. 浏览器打开测试页
#    http://localhost:5000/tests/harness.html
```

页面顶部显示 **总数 / PASS / FAIL / SKIP** 四个计数；每组用例逐条列出结果，失败项展开具体断言差异。
"重新运行"按钮可刷新重跑。

- **通路验证**：模块状态栏应显示 `three=160 · voxel.js=已加载 · game.js/Player=已加载 · localStorage=已隔离`。
- **SKIP 含义**：若 `voxel.js` 或 `game.js` 加载失败（例：CDN 不可达），相关用例标记 SKIP 而非 FAIL，并给出原因。
- **隔离保证**：harness 用 `MemoryStorage` 替换了 `localStorage`，**不会污染真实游戏存档**。

### 38 条自动用例覆盖

| 组 | 条数 | 覆盖点 |
|---|---|---|
| 噪声 | 4 | 同种子确定性、不同种子差异、noise2D/fbm 值域 |
| 存档 | 7 | capture 字段、save→load 往返、applySave 恢复、损坏 JSON、clear、mods 快照回灌 |
| 体素 | 11 | 关键常量、isSolid、biome 四中心与边界、estimateHeight、Chunk 越界、负坐标取模、快照往返、applyMods、Coze 立墙位图 |
| 碰撞 | 7 | 落地、±X 撞墙推出、撞顶、水不阻挡水平、水充当地面、掉出世界重置 |
| 射线 | 9 | -Z/+X/俯视命中与面法线、射程、水穿透、放置四点拒绝/成功 |

## 运行手动测试

1. 启动同一个服务器，打开 `http://localhost:5000/index.html`。
2. 按 `SMOKE_TEST.md` 走完烟雾路径（阻塞项 10 条必须全 PASS）。
3. 按 `CASES_CORE.md` 执行高风险集成用例（读值句柄设置见两个文档开头）。
4. 记录结果到 `SMOKE_TEST.md` 末尾表格，按 `QA_STRATEGY.md` 第 5 节给出质量门判定。

## 质量门速查

- **PASS**：harness 0 FAIL / 0 SKIP + 全部阻塞烟雾项 PASS。
- **CONCERNS**：harness 全绿，但有未修复 Critical/Major 或非阻塞项失败。
- **FAIL**：harness 有 FAIL，或任一阻塞烟雾项 FAIL，或 Blocker 未关闭。

> 质量门是**建议性**的；是否放行由用户决定。
