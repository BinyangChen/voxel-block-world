# 桌面端烟雾测试（SMOKE-01）

> **目标**：一条从"点击开始"到"可玩且能存档"的最小可玩路径。任一 **[阻塞]** 项 FAIL → 质量门 FAIL。
> **前置**：`python -m http.server 5000`，浏览器打开 `http://localhost:5000/index.html`，Chrome/Edge 最新版，
> 首次执行前在 Console 执行 `localStorage.removeItem('voxel_block_world_v1')` 清档（否则会加载旧存档）。
> **判定口径**：预期结果是**可观测现象**或**可从 DevTools 读到的具体值**；禁止用"检查是否正常"。
>
> **QA 读值句柄**：`Game` 实例未在源码中挂到 window。首次测试前，在 DevTools → Sources → `js/game.js`
> 搜索 `const game = new Game()` 并打断点，刷新后于 Console 执行 `window.__qa = game;`，再继续执行。
> 下文所有 `game.xxx` 读值点均指 `window.__qa.xxx`（也可在 Console 先执行 `const game = window.__qa;`）。
> 位置/区块/场景等信息也可直接读页面上的 `#debugInfo`（FPS / FOV / XYZ / 区块 / 场景 / 机器人）。

## S00 环境启动 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | 静态服务器已启动；CDN 可访问（`cdn.jsdelivr.net`） |
| 操作 | 打开 `http://localhost:5000/index.html`，按 F12 打开 Console |
| 预期 | 页面 `<title>` 为"像素方块世界"；Console **0 条 Error**（`console.warn` 存档异常除外）；Network 中 `three.module.js` 状态 200 |
| 读值点 | `document.title === '像素方块世界'` |

## S01 开始界面与加载 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S00 通过；`#startScreen` 可见 |
| 操作 | 点击开始界面任意位置一次 |
| 预期 | 1) `#loadingBar` 出现"生成世界中..."；2) `#loadingFill.style.width` 从 0 增长到 100%；3) 加载条消失；4) `#startScreen` 隐藏；5) 指针被锁定（`document.pointerLockElement === document.getElementById('gameCanvas')`） |
| 读值点 | `document.pointerLockElement?.id === 'gameCanvas'` 且 `getComputedStyle(document.getElementById('startScreen')).display === 'none'` |

## S02 世界可见性 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S01 通过，等待 ≥3 秒（区块按每帧最多 2 个生成） |
| 操作 | 原地不动，观察画面与 `#debugInfo` |
| 预期 | 1) 可见草地/沙地质地与天空；2) 正前方可见 3 格厚、9 格高的 "Coze" 立墙（源码 `World.TEXT_BASE_Y=19`，字高 9）；3) 无整片黑屏/空洞；4) 远处被雾遮挡，无突兀区块边界 |
| 读值点 | Console 执行 `Object.keys(game.world.chunks).length` 应 ≥ 10（渲染距离 4 的圆形范围理论上 49 块，3 秒应加载 ≥10） |

## S03 移动与碰撞 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S02 通过，指针仍锁定 |
| 操作 | 按住 `W` 1 秒后松开 |
| 预期 | 1) 视角前进约 5.5 格/秒（源码 `moveSpeed=5.5`）；2) 玩家未穿过前方固体方块；3) 玩家未跌入地下；4) `#currentBiome` 文案与所在区域一致（原点附近为"草原"） |
| 读值点 | `game.player.position` 相对初值 z 减小（yaw=0 时前进为 -Z），且 `game.player.position.y > 0` |

## S04 跳跃与落地 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S03 通过，玩家站在地面上（`game.player.onGround === true`） |
| 操作 | 按一次 `Space`，等待 2 秒 |
| 预期 | 1) 按下瞬间 `velocity.y = 12`（源码 `jumpSpeed=12`）；2) 玩家离地后回落；3) 2 秒后 `onGround === true` 且 `velocity.y === 0`；4) 落地高度等于脚下固体方块顶面 +1 |
| 读值点 | 松开后 2 秒：`game.player.onGround === true` |

## S05 方块瞄准 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S04 通过 |
| 操作 | 缓慢移动鼠标，使准星对准前方地面或立墙 |
| 预期 | 1) 十字准星 `#crosshair` 保持在屏幕中央；2) 目标方块出现线框高亮；3) `game.player.targetBlock` 非 null，且 `targetFace` 三个分量中恰有一个为 ±1、其余为 0 |
| 读值点 | `game.player.targetBlock !== null && Math.abs(game.player.targetFace.x)+Math.abs(game.player.targetFace.y)+Math.abs(game.player.targetFace.z) === 1` |

## S06 放置方块 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S05 通过；准星对准一个可放置面（`targetBlock` 非 null） |
| 操作 | 记录 `game.player.targetBlock`，按一次鼠标左键 |
| 预期 | 1) 目标位置相邻面出现新方块；2) `world.setBlock` 被调用，`recordMod` 记录一条修改；3) 若放置位置与玩家 AABB 重叠则 `placeBlock()` 返回 false 且无方块生成（源码 line 346-350） |
| 读值点 | `game.world.getModsSnapshot().length` 比操作前 **+1**（若命中玩家身体则不变，需换角度重试） |

## S07 破坏方块 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S06 通过，准星对准 S06 放置的方块 |
| 操作 | 按一次鼠标右键 |
| 预期 | 1) 该方块消失并露出后方；2) `getModsSnapshot()` 新增一条 `type=0`（AIR）记录；3) 相邻区块接缝处无残留面 |
| 读值点 | `game.player.targetBlock.type` 在点击前等于 S06 放置的方块类型 |

## S08 快捷栏选择 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S07 通过 |
| 操作 | 依次按数字键 `1`、`8`，再按 `2` |
| 预期 | 1) 按 `1` → `selectedSlot===0`，`#selectedBlockName` 显示"草地"；2) 按 `8` → `selectedSlot===7`，显示"玻璃"（源码 `blockTypes` 共 8 项：GRASS/DIRT/STONE/SAND/WOOD/LEAVES/CACTUS/GLASS）；3) 按 `2` → `selectedSlot===1`，显示"泥土"；4) `#hotbar` 中对应槽位有 `.selected` 类且仅一个 |
| 读值点 | `game.selectedSlot === 1 && document.querySelectorAll('#hotbar .selected').length === 1` |

## S09 背包开合 [非阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S08 通过 |
| 操作 | 按 `E`，再按 `E` |
| 预期 | 1) 第一次：`game.inventory.isOpen === true`，`#inventoryPanel.style.display !== 'none'`，面板含方块与家具分类；2) 第二次：`isOpen === false`，面板隐藏；3) 打开时暂停指针锁定不影响关闭 |
| 读值点 | `game.inventory.isOpen === false` |

## S10 小地图与传送 [非阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S09 通过；`#minimapCanvas` 有内容 |
| 操作 | 按 `M` 两次；再点击 `#mapSceneBtns` 中「湖」按钮 |
| 预期 | 1) `M` 第一次隐藏、第二次显示小地图（带 toast）；2) 点击「湖」后 `game.player.position` 变为 `(BIOME.LAKE_CX+0.5≈160.5, safeY, BIOME.LAKE_CZ+0.5≈230.5)`；3) `game.world.getBiome(x,z) === 'lake'`；4) 未弹出暂停界面（`_mapNavAt` 抑制）；5) 玩家未落入水面以下 |
| 读值点 | `game.world.getBiome(game.player.position.x, game.player.position.z) === 'lake'` |

## S11 天气徽章 [非阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S10 通过 |
| 操作 | 观察 `#weatherBadge` 10 秒 |
| 预期 | 文案格式匹配 `^[☀🌧⛈❄] \d{2}:\d{2} (晴天|雨天|雷暴|雪天)?$`；时间递增（`timeOfDay` 现实 30 分钟一轮，10 秒内约 +0.0056） |
| 读值点 | `/^\S+ \d{2}:\d{2}/.test(document.getElementById('weatherBadge').textContent)` |

## S12 暂停 / 恢复 [非阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S11 通过，指针锁定中 |
| 操作 | 按 `ESC`，再点击 `#pauseScreen` |
| 预期 | 1) ESC 后 `document.pointerLockElement === null`，`#pauseScreen` 可见；2) 点击后恢复锁定，`#pauseScreen` 隐藏；3) 玩家位置未跳变 |
| 读值点 | `getComputedStyle(document.getElementById('pauseScreen')).display !== 'none'`（ESC 后） |

## S13 自动保存 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S12 通过；已有至少一条方块修改（S06） |
| 操作 | 等待 30 秒（或 Console 执行 `game.saveManager.save()` 立即触发） |
| 预期 | 1) `#saveToast` 显示"已自动保存"；2) `localStorage.getItem('voxel_block_world_v1')` 非 null；3) `JSON.parse(...)` 含 `version===1`、`player`、`weather`、`mods`、`inventory` 五个字段；4) `mods.length >= 1` |
| 读值点 | `JSON.parse(localStorage.getItem('voxel_block_world_v1')).version === 1` |

## S14 重载持久化 [阻塞]

| 项 | 内容 |
|---|---|
| 前置 | S13 通过，已记录 S06 方块的世界坐标与类型 |
| 操作 | 刷新页面（F5），点击开始，等待区块加载完成 |
| 预期 | 1) 玩家出生位置与存档 `player.x/y/z` 一致（容差 ±0.5）；2) S06 放置的方块仍存在：`game.world.getBlock(x,y,z) === 放置类型`；3) `selectedSlot` 与存档一致；4) Console 无 Error |
| 读值点 | `game.world.getModsSnapshot().length >= 1` 且含 S06 的那条记录 |

## S15 移动端触控 [非阻塞，需设备模拟或真机]

| 项 | 内容 |
|---|---|
| 前置 | Chrome DevTools 切到 iPhone 12 Pro 模拟（或真机）；清档后重载；`#mobileControls.style.display !== 'none'` |
| 操作 | 依次：拖左下摇杆 → 右侧滑动 → 点「跳」→ 点「放」→ 点「拆」→ 点「包」→ 切横屏 |
| 预期 | 1) 摇杆拖动后 `game.player.position` 变化；2) 右侧滑动后 `game.player.yaw/pitch` 变化；3) 「跳」按下时 `player.keys['Space']===true`，松开为 false；4) 「放/拆」成功时按钮闪白、失败时闪红；5) 「包」打开背包；6) 横屏下控件不重叠、画布 aspect 随窗口更新 |
| 读值点 | 横屏后 `game.camera.aspect ≈ window.innerWidth / window.innerHeight` |

## 结果记录（L3 烟雾门控 · 实跑回填）

> **执行方式**：Chrome 145.0.7632.117（headless=new）经 CDP 直驱，静态服务器 `python -m http.server 5000`。
> 通过 CDP `Fetch` 在**运行时**注入 `window.__qa = game`（不修改任何磁盘源码），清档后按 S00→S14 连续路径执行。
> 每项判定基于实际读值；无法在 headless 下真实复现的项一律标 **BLOCKED** 并给出人工验证方法，未伪造 PASS。
> **S10 回归补记（2026-12-19）**：quality-lead 独立重跑，每个视口使用全新 tab、同样经 `Fetch` 运行时注入 `window.__qa`（不改磁盘源码），清档后真实点击进入游戏；以 `elementFromPoint` 探针 + `Input.dispatchMouseEvent` 真实点击三按钮，覆盖 1280×720 / 1366×768 / 1920×1080。

| 项 | 判定 | 实测观察 / 读值证据 |
|---|---|---|
| S00 环境启动 [阻塞] | **PASS** | `document.title==='像素方块世界'`；`three.module.js` HTTP 200（2 次加载均 200）；Console **游戏 Error 0 条**；唯一 404 为 `favicon.ico`（非游戏资源，不构成阻塞）。 |
| S01 开始界面与加载 [阻塞] | **PASS** | `#startScreen` display：`flex`→`none`；`#loadingBar` 最终 `none`；`document.pointerLockElement.id==='gameCanvas'`；`isPointerLocked===true`；`isRunning===true`。指针锁定在 `Page.bringToFront` 使页面获得焦点后成功建立。 |
| S02 世界可见性 [阻塞] | **PASS** | `world.chunks.size===49`（渲染距离 4 的圆形范围）；出生 `(5.4,27,22.6)`，`getBiomeName→'草原'`。截图目视：草地/沙地、天空、正前方粉色 "COZE" 立墙（已用 COZE_CYAN）、雾效、无黑屏/空洞。**注：本项原读值点 `Object.keys(chunks).length` 有误（chunks 为 Map，实测返回 0），正确写法为 `.size`。** |
| S03 移动与碰撞 [阻塞] | **PASS** | 按住 W 1s：z `22.6→17.096`（Δz=**-5.504**，与 `moveSpeed=5.5` 一致）；x 不变；y `27→25`（落地）；`onGround===true`；`#currentBiome` 为"草原"。未穿墙、未坠地。 |
| S04 跳跃与落地 [阻塞] | **PASS** | Space 按下 120ms 后 `velocity.y=8.7125`（已从初速 12 衰减）、`onGround=false`、y=26.52；2s 后 `velocity.y===0`、`onGround===true`、y=25（落回地面）。 |
| S05 方块瞄准 [阻塞] | **PASS**（输入降级） | 调用游戏自身输入处理函数 `player.onMouseMove(0,300)` 后 pitch=-1.22，`targetBlock=(5,23,16) type=1(DIRT)`，`targetFace=(0,1,0)`，`|fx|+|fy|+|fz|===1`；准星居中。CDP 原生 `mouseMoved` 的 `movementY` 在指针锁定下不生效（自动化工具限制，非产品缺陷），故视角注入改用游戏函数；**真人鼠标移动路径建议人工复核**。 |
| S06 放置方块 [阻塞] | **PASS** | 真实 CDP 左键点击：`getModsSnapshot().length` **0→1**；命中 `(5,23,16)`、面 `(0,1,0)` → 放置点 `(5,24,16)`；`world.getBlock(5,24,16)===2(DIRT)`；末条 mod=`0,1#5,24,0#2`。放置位置在命中面外侧且符合预期类型。 |
| S07 破坏方块 [阻塞] | **PASS**（断言口径需修正） | 准星命中 S06 放置的 `(5,24,16) type=2`，真实右键后末条 mod 由 `...#2` 变为 `...#0`（AIR），方块确已消失。**但 `getModsSnapshot()` 长度保持 1**——同坐标修改被覆盖而非追加，故文档原判据"length +1"不成立，应改判"末条 mod 的 type===0"。 |
| S08 快捷栏选择 [阻塞] | **PASS** | 按 `1`→slot0/草地；按 `8`→slot7/玻璃；按 `2`→slot1/泥土；每步 `#hotbar .selected` 数量均为 1。 |
| S09 背包开合 [非阻塞] | **PASS** | 首次 E：`isOpen===true`、`#inventoryPanel` display=`flex`；再次 E：`false`/`none`。 |
| S10 小地图与传送 [非阻塞] | **PASS**（S10 独立回归，2026-12-19 UTC） | M 键：`minimap.showing` true→false→true，canvas display `block→none→block`。1280×720 三按钮矩形：湖 `(1116,201,46,23)` / 漠 `(1168,201,46,23)` / 森 `(1220,201,46,23)`；原 BUG 坐标 `elementFromPoint(1117,212)` 现命中 `button.map-scene-btn`（旧值 `SPAN.key`）。每按钮 5 个探针（中心 + 四角内缩 3px）：4 个命中按钮本体，1 个命中父容器 `#mapSceneBtns`（圆角边缘像素），**15 个探针 0 个落入 `#controlsPanel`，全部在 `#mapHud` 内**；面板 right 边 1090px、HUD left 边 1116px，间隔 **26px**。**真实 CDP 鼠标点击**（`Input.dispatchMouseEvent`，非派发 `pointerdown`）三按钮全部 PASS：湖→`(160.5,16,230.5)` / `lake` / toast「已传送：湖泊（lake）」；漠→`(330.5,17,-9.5)` / `desert` /「已传送：沙漠（desert）」；森→`(-329.5,16,-19.5)` / `forest` /「已传送：森林（forest）」；三次 `pauseScreen` 均 `none`，无误暂停、无 JS Error、落点未入水。多分辨率：1366×768 三按钮 3/3 PASS、1920×1080 湖 1/1 PASS，间隔同为 26px。**自动化条件说明**：headless 指针锁定会把 CDP 鼠标事件重定向到 canvas，故点击前经游戏自身 `_mapNavAt` 导航抑制窗口释放指针锁定（释放后 `pauseScreen` 仍为 `none`、HUD 仍可见），以走通 HUD 命中链路；真人从锁定态到可点击 HUD 的路径见人工补验第 2 条。 |
| S11 天气徽章 [非阻塞] | **PASS** | 10s 内徽章 `☀ 08:08 晴天`→`☀ 08:16 晴天`，格式匹配；`timeOfDay` 0.33889→0.34445（Δ≈0.00555，与 30 分钟一轮一致）。 |
| S12 暂停 / 恢复 [非阻塞] | **BLOCKED**（恢复部分）/ 暂停 PASS | ESC 后 `pointerLockElement===null`、`#pauseScreen` display=`flex`、位置无跳变，暂停侧 PASS。点击 `#pauseScreen` 后仍 `lock===null`、`pause===flex`、`isPointerLocked===false`，并捕获 `SecurityError: The user has exited the lock before this request was completed.` —— Chrome 在 ESC 退出指针锁定后要求真实用户手势才能重新锁定，CDP 合成事件无法满足。需人工验证：ESC → 鼠标点击暂停界面 → 确认重新锁定且界面隐藏。 |
| S13 自动保存 [阻塞] | **PASS** | 清档后**实等 32 秒**（未用 toast 作触发判据，因其基线文案恒为"已自动保存"）：`localStorage['voxel_block_world_v1']` 重新出现，`version===1`，字段 `['version','savedAt','player','weather','mods','inventory']` 齐全，`mods===1`。 |
| S14 重载持久化 [阻塞] | **PASS** | 存档 `player=(5.4,25,17.1)`、`selectedSlot=1`、`mods=1`；F5 重载并点击开始后：位置完全一致、slot=1、mods=1、biome='草原'；无新增 Console Error，S06 的方块修改保留。 |
| S15 移动端触控 [非阻塞] | **BLOCKED**（需人工 + 原因） | headless CDP 无法真实复现多点触控手势（摇杆拖动 + 右侧滑动 + 四按钮 + 横屏切换），设备模拟与真机触控事件路径不同。**人工验证方法**：Chrome DevTools → iPhone 12 Pro 模拟（或真机），清档重载后依次拖摇杆、右侧滑动、点「跳/放/拆/包」、切横屏；按用例 E-01~E-04 读 `#debugInfo` XYZ、`player.yaw`、`keys['Space']`、`getModsSnapshot()` 与 `camera.aspect≈844/390`。 |

### 汇总

| 项 | 值 |
|---|---|
| 执行日期 | 2026-12-19（UTC）；S10 回归同日复验 |
| 浏览器 / 版本 | Chrome 145.0.7632.117 / HeadlessChrome 145.0.0.0（CDP 驱动） |
| **阻塞项 PASS / 总数** | **11 / 11** |
| 非阻塞项 PASS / 总数 | 3 / 5（S12、S15 为 BLOCKED；S10 已转 PASS） |
| FAIL 项 | 0 |
| 发现 Bug ID | BUG-SMOKE-01（Major，UI 遮挡）——**已修复并回归 PASS**；QA-DOC-01/02/03（文档读值点偏差，见下） |
| **质量门** | □ PASS　**☑ CONCERNS**　□ FAIL |

**判定说明**：11 个阻塞项全部 PASS、无 FAIL；S10 已由 BLOCKED 转为 PASS（BUG-SMOKE-01 的 CSS 遮挡修复经 quality-lead 独立回归验证，1280×720 主视口三按钮真实鼠标点击 3/3 PASS，另测 1366×768、1920×1080 均 PASS）。依据 QA-002 质量门规则（"有 BLOCKED 但无 FAIL → CONCERNS"）**仍判 CONCERNS**：剩余 S12（ESC 后恢复锁定，headless 合成事件受 Chrome 真实用户手势限制）与 S15（移动端触控）两项非阻塞 BLOCKED 需人工补验。质量门为建议性（advisory），最终放行由用户决定。

### 发现的 Bug 与文档偏差

| ID | 级别 | 描述 | 证据 / 处理建议 |
|---|---|---|---|
| **BUG-SMOKE-01** | **Major**（非阻塞）→ **已修复 / 回归 PASS** | 1280×720 默认视口下，场景传送按钮「湖」被右上角"操作说明"面板遮挡，真实鼠标点击无法命中；`elementFromPoint(1117,212)` 返回 `SPAN.key` 而非按钮。绕过：直接派发 `pointerdown` 或改用小地图 canvas 点击传送，功能本身正常。 | **修复**：工程成员采用纯 CSS 方案，将 `#controlsPanel` 的 `right:12px` 改为 `right:190px`（`styles/main.css:262-271`），与 `#mapHud` 横向错开，不改 DOM/JS。**回归验证（2026-12-19 UTC，quality-lead 独立执行，手法：自制 CDP 驱动 + 真实 `Input.dispatchMouseEvent`）**：1280×720 下 `elementFromPoint(1117,212)` 命中 `button.map-scene-btn`；三按钮 15 个探针 0 个落入说明面板，面板与 HUD 间隔 26px；真实鼠标点击三按钮坐标/biome/toast 全部正确、无误暂停；1366×768 与 1920×1080 同样 PASS。**结论：遮挡已消除，缺陷关闭。** |
| QA-DOC-01 | 文档 | S02 读值点 `Object.keys(game.world.chunks).length` 返回 0（`chunks` 为 `Map`）。 | 改为 `game.world.chunks.size`（实测 49）。 |
| QA-DOC-02 | 文档 | S07 判据 `getModsSnapshot().length +1` 不成立（同坐标修改被覆盖，长度不变）。 | 改为判末条 mod 的 `type===0`（AIR）。 |
| QA-DOC-03 | 文档 | S13 以 `#saveToast` 文案作触发判据不可靠（基线恒为"已自动保存"）。 | 改为直接轮询 `localStorage` 存档键。 |

### 人工补验清单（headless 无法覆盖）

1. **S05 真人鼠标移动**：进游戏后缓慢移动鼠标，确认准星高亮随视角移动、`targetFace` 始终为单轴 ±1。
2. ~~**S10 传送按钮可点击性**（原 BUG-SMOKE-01）~~ **已由自动化回归覆盖，2026-12-19**：1280×720 / 1366×768 / 1920×1080 的 `elementFromPoint` 探针 + 真实 CDP 鼠标点击均 PASS，遮挡已消除，无需人工复验遮挡本身。**保留一条真人确认（非阻塞）**：在真实桌面浏览器中，从游戏进行中的指针锁定状态到达「可点击右上角 HUD 传送按钮」的操作路径——headless 下 CDP 鼠标事件在指针锁定态会被重定向到 canvas，回归是在按游戏自身 `_mapNavAt` 导航抑制逻辑释放锁定后才命中按钮的；真人路径需确认是否需先 ESC 且暂停界面是否会挡住按钮。
3. **S12 ESC 后恢复**：ESC 暂停 → 鼠标点击暂停界面 → 确认指针重新锁定、暂停界面消失、位置不跳变。
4. **S15 移动端触控**：按上表方法在设备模拟/真机走完摇杆、滑动、四按钮、横屏布局。
