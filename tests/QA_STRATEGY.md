# QA 测试策略（QA-001 / Lean）

> 适用项目：像素方块世界（Three.js r160 单页体素沙盒，纯静态 / 无构建 / 无 npm 依赖）
> 负责人：严守真（quality-lead） · 质量门为**建议性（advisory）**，最终放行由用户决定。
> 目标：把"感觉还行"变成"逐条断言可判定"。当前基线：0 条测试，4,284 行 JS 无自动化覆盖。

## 1. 风险分级

| 级别 | 模块 / 区域 | 为什么高风险 | 当前覆盖 |
|---|---|---|---|
| **P0** | `game.js` `_resolveCollision`（AABB 逐轴推出） | 穿墙/卡死/掉出世界直接破坏可玩性；多方块重叠、水中/固体混合判定复杂 | 0 |
| **P0** | `game.js` `_raycast`（DDA，step=0.05、reach=7） | 放置/破坏/家具全依赖命中方块与命中面；面法线错误会导致放错位置 | 0 |
| **P0** | `storage.js` + `voxel.js` `recordMod/applyMods/restoreMods` | 跨会话持久化；快照格式 `ckey#lx,ly,lz#type` 一旦漂移，玩家建造成果丢失 | 0 |
| **P1** | `voxel.js` `World.update` 区块生成/卸载/脏重建 | 每帧最多 2 个新块 + 2 个重建；边界 `lx=0/15` 需标记邻块，否则出现接缝空洞 | 0 |
| **P1** | `voxel.js` `getBiome/estimateHeight/_heightAt` | 地形与传送落点； biome 边界判定错误会使传送落入水/地下 | 0 |
| **P1** | `game.js` TouchController + 横屏布局 | 双指视角、摇杆、按钮事件密集，易出多点触控冲突 | 0 |
| **P2** | `weather.js` 状态机 / `animals.js` AI / `body.js` 工具切换 | 影响体验但不阻塞核心循环 | 0 |
| **P2** | UI 文案与 AGENTS.md 一致性 | 已知漂移，不阻塞玩法 | 0 |

## 2. 测试分层（四层）

| 层 | 形式 | 覆盖对象 | 入口 | 是否自动化 |
|---|---|---|---|---|
| L1 纯逻辑单元 | 浏览器 harness | `SimplexNoise`、`SaveManager`、`World` 纯函数（biome/快照/块索引） | `tests/harness.html` | ✅ 自动 |
| L2 集成/手动用例 | 人按步骤执行 + 明确断言 | 碰撞、DDA、区块重建、存档恢复、触控 | `tests/CASES_CORE.md` | ❌ 手动（ Developer Tools 读值） |
| L3 烟雾门控 | 端到端走查 | 点击开始 → 可玩 → 存档 → 重载 | `tests/SMOKE_TEST.md` | ❌ 手动（可脚本化） |
| L4 Playtest 签收 | 结构化体验报告 | 新手引导、中盘系统、难度/性能体感 | 待产出（本阶段不交付） | ❌ 人工 |

**为什么 L1 不自动测碰撞/DDA**：`Player` 类在 `game.js` 中**未导出**，且依赖 `THREE.Camera` 与 WebGL 场景；
在零依赖约束下强行 mock 会把测试变成"复制实现"，失去价值。故 L1 只测真正可独立导入的纯函数，
L2 用开发者工具读真实运行值做断言（见 CASES_CORE.md 每个用例的"读值点"）。

## 3. 覆盖优先级（先做什么）

1. **P0 存档快照往返**：`getModsSnapshot → restoreMods → applyMods` 闭环（L1 已覆盖）。
2. **P0 噪声确定性**：同种子必须同地形，否则存档恢复后地形漂移（L1 已覆盖）。
3. **P0 biome 判定**：四个场景中心 + 边界外回落 plains（L1 已覆盖）。
4. **P0 碰撞 / DDA**：L2 手动用例，必须与真实运行时对齐。
5. **P1 区块重建与接缝**：L2 手动用例。
6. **P1 移动端触控**：L2 手动用例（真机或 DevTools 设备模拟）。
7. **P2 回归扩展**：bug 修复后补 L1 用例或 L2 用例，见第 6 节。

## 4. Bug 分级标准

| 严重度 | 定义 | 本项目示例 | 处理 |
|---|---|---|---|
| **Blocker** | 核心循环完全不可进行，无绕过手段 | 点击开始后白屏 / 无法加载区块 / 玩家出生即无限坠落 | 立即停测，修复后重跑全套烟雾 |
| **Critical** | 核心功能损坏或数据丢失，有代价高的绕过 | 建造成果重载后消失；放置方块进玩家身体卡死 | 修复 + 必须补回归用例 |
| **Major** | 主要功能不正确，有简单绕过 | 传送后落入水面/地下；家具整组放置部分失败留残块 | 修复 + 建议补回归用例 |
| **Minor** | 文案/视觉/边缘体验问题 | 操作说明写 1-6 但实际有 8 个槽位；Coze 墙色与文档不符 | 记录，排期修复 |

## 5. 质量门判定规则

- **PASS**：`harness.html` 全绿（0 FAIL / 0 SKIP）且烟雾用例中全部 **[阻塞]** 项为 PASS。
- **CONCERNS**：harness 全绿，但存在未修复的 Critical/Major，或非阻塞烟雾项 FAIL。
- **FAIL**：harness 有 FAIL，或任一 **[阻塞]** 烟雾项 FAIL，或 Blocker 未关闭。
- 质量门**不自动放行**；用户拥有最终决定权。

## 6. 回归范围判定

- **改了 `storage.js` 或 `voxel.js` 快照格式** → 必跑 L1 全量 + 烟雾 S13/S14（存档/重载）。
- **改了 `_resolveCollision` / `moveSpeed` / 玩家尺寸** → 必跑 L2 碰撞组 + 烟雾 S03/S04。
- **改了 `_raycast` / `reachDistance` / `placeBlock`** → 必跑 L2 射线组 + 烟雾 S05/S06/S07。
- **改了 `generateChunkData` / `update`** → 必跑 L2 区块组 + 烟雾 S02。
- **改了触控事件或 CSS 布局** → 必跑 L2 触控组 + 烟雾 S15（移动端）。
- **仅改文案 / CSS 颜色** → 跑对应页面目视检查即可，不触发全量回归。

## 7. 已知偏差（本轮发现，非本轮修复）

| ID | 级别 | 描述 | 证据 |
|---|---|---|---|
| QA-F01 | Minor | `index.html` 操作说明写"1-6 选择方块"，实际 `blockTypes` 有 8 项（含 CACTUS/GLASS），AGENTS.md 记为 1-8 | index.html:65,98 vs game.js:693-697 |
| QA-F02 | Minor | AGENTS.md biome 坐标/半径与源码不符：湖 (140,220,r95) vs (160,230,r100)；沙漠 (300,-15,r110) vs (330,-10,r120)；森林 (-300,-20,r120) vs (-330,-20,r130) | AGENTS.md:44-46 vs voxel.js:21-31 |
| QA-F03 | Minor | AGENTS.md `TEXT_GROUND_Y=14 / TEXT_BASE_Y=15`，源码为 `18 / 19` | AGENTS.md:163-164 vs voxel.js:643,648 |
| QA-F04 | 已修复 | 立墙方块已改用品牌粉色 `COZE_CYAN`（`_getTextBlock` 不再返回 `BlockType.LEAVES`）；`harness.html` 体素-10/11 断言已同步更新，harness 实跑 38/38 全绿 | voxel.js `_getTextBlock`；harness 体素-10/11 |

> 以上均为 Minor，不阻塞质量门；建议由主理人转交对应成员修正文档或实现。
