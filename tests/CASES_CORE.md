# 高风险模块详细用例（CASES-CORE）

> 每个用例均"可执行 + 可判定"：预期必须是具体值或具体现象。
> 纯逻辑断言已由 `harness.html` 自动覆盖（38 条，见 README.md）；本文聚焦**需要真实运行实例**的集成场景。

## 0. 统一前置：建立 QA 读值句柄

`Game` 实例未挂到 `window`，按以下步骤在**不修改源码**的前提下拿到句柄：

1. DevTools → Sources → `js/game.js` → 搜索 `const game = new Game()`，在该行打断点。
2. 刷新页面（或打开 index.html），断点命中后在 Console 执行：`window.__qa = game;`。
3. 点击"继续执行"。之后所有读值点用 `window.__qa.xxx`；本文简写为 `game.xxx`。
4. 每个用例开始前先清档：`localStorage.removeItem('voxel_block_world_v1'); location.reload();`。

---

## A. 碰撞检测（Player._resolveCollision）

> 单元层：`harness.html` 碰撞-01~07 已覆盖落地、±X 撞墙、撞顶、水物理、掉出世界重置。
> 以下为**真实世界集成**补充用例。

### A-01 连续贴墙移动不抖动 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 出生点草原；`game.player.onGround === true` |
| 操作 | 面朝 Coze 立墙（初始 yaw=0），按住 `W` 持续 5 秒 |
| 预期 | 1) 玩家停在立墙南侧，不再前进；2) `game.player.position.z` 在最后 2 秒内**保持恒定**（波动 < 0.01）；3) `game.player.velocity.z === 0`；4) 无穿透到墙后 |
| 断言 | 连续读取 5 次（间隔 0.4s）`game.player.position.z`，最后 3 次最大值 - 最小值 < 0.01 |

### A-02 台阶边缘不卡死 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 在平坦地面用 `game.world.setBlock(x, y, z, 3)` 造一个 1 格高的石台（例：出生点前方 (6,19,20)） |
| 操作 | 走向石台并按 `Space` 跳上，再走下 |
| 预期 | 1) 跳上后 `position.y` 等于石台顶面 +1（例：石台在 y=19 → 落地 y=20）；2) 走下后恢复到地面高度；3) 全程无卡在方块内部、无无限下坠 |
| 断言 | 上/下各读一次 `game.player.position.y`，与上表预期值差 < 0.01 |

### A-03 水中上浮与重力衰减 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 传送到湖泊（点击「湖」按钮），玩家进入 `WATER` 方块内；`game.world.getBlock(floor(x), floor(y), floor(z)) === 7` |
| 操作 | 不按空格观察 2 秒 → 按住空格 2 秒 → 松开 |
| 预期 | 1) 不按空格时下沉速度明显小于空气中（重力 ×0.15）；2) 按住空格时 `velocity.y === 3`；3) 松开后不再持续上升 |
| 断言 | 按住空格期间读 `game.player.velocity.y === 3`；松开后 `velocity.y < 3` |

### A-04 斜向移动不改变速度 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 平地、无遮挡 |
| 操作 | 分别按 `W` 和 `W+D` 各 1 秒，比较位移（重开同一位置） |
| 预期 | 两者水平位移**相等**（源码 `moveDir.normalize()` 后乘 `moveSpeed=5.5`），斜向不加速 |
| 断言 | 两次位移差 < 0.3 格（允许帧率抖动） |

---

## B. DDA 射线（Player._raycast）

> 单元层：`harness.html` 射线-01~09 已覆盖 -Z/+X/俯视命中、面法线、射程、水穿透、放置拒绝。
> 以下为真实场景补充。

### B-01 高亮线框与命中一致 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 准星对准 Coze 立墙某字母方块 |
| 操作 | 缓慢左右移动鼠标 10 次，每次停 0.2 秒 |
| 预期 | 每次 `game.player.targetBlock` 均为**固体**（`type !== 0 && type !== 7`），且 `targetFace` 三分量绝对值之和 === 1 |
| 断言 | 10 次采样全部满足上述条件；出现一次 `null` 即 FAIL |

### B-02 放置面在命中方块外侧 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 站在平地，准星对准脚下前方地面方块 `T`，记录 `T=(tx,ty,tz)` 与 `F=targetFace` |
| 操作 | 按左键放置一次 |
| 预期 | 新方块出现在 `(tx+F.x, ty+F.y, tz+F.z)`；该位置原为 AIR |
| 断言 | `game.world.getBlock(tx+F.x, ty+F.y, tz+F.z) === game.player.selectedBlock` |

### B-03 家具整组放置原子性 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 按 `E` 打开背包，选中任意家具（如木桌）进入家具模式；`game.furnitureMode !== null` |
| 操作 | 瞄准一片**空旷**地面按左键放置；再瞄准一个被石块占据的位置按左键 |
| 预期 | 1) 第一次：`def.layers` 中所有相对坐标位置均被填充，无缺块；2) 第二次：Toast 显示"放置失败：位置被方块阻挡"，且**没有任何 furniture 方块被放下**（源码先全量校验再放置，line 1310-1335） |
| 断言 | 第二次前后 `getModsSnapshot().length` 不变 |

### B-04 超出 7 格射程无目标 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 平地，远处有可见方块 |
| 操作 | 后退至距目标 >7 格，准星对准它 |
| 预期 | `game.player.targetBlock === null`；按左键不产生方块 |
| 断言 | 两次读取均为 null，`getModsSnapshot().length` 不变 |

---

## C. 区块重建（World.update / generateChunkData）

### C-01 边界放置触发邻区块重建 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 站在区块 `cx,cz` 与相邻区块交界附近（读 `#debugInfo` 的"区块"值） |
| 操作 | 在 `lx=0` 或 `lx=15`、`lz=0` 或 `lz=15` 的方块上放置/破坏一块 |
| 预期 | 邻区块 `dirty` 被置 true（源码 `World.setBlock` line 571-574），下一帧 `_markDirty` 后邻区块接缝处无残留面/空洞 |
| 断言 | Console 读 `game.world.chunks.get('${邻cx},${邻cz}').dirty === true`（操作后立即读，最多 1 帧内）；随后目视接缝无洞 |

### C-02 脏区块重建后 dirty 归零 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 任意可修改方块 |
| 操作 | 放置一块，等待 1 秒 |
| 预期 | 被修改区块与受影响邻区块的 `dirty === false`；网格中可见新方块 |
| 断言 | `game.world.chunks.get(key).dirty === false`，且 `game.world.getBlock(x,y,z) === 放置类型` |

### C-03 区块卸载后再加载保留玩家修改 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 在出生点放置一块（记录坐标 `(x,y,z)` 与类型） |
| 操作 | 通过小地图传送到「森林」，等待 5 秒使原区块卸载；再传送回出生点，等待 5 秒 |
| 预期 | 原区块重新生成后，玩家修改仍存在（源码 `generateChunkData` 末尾 `applyMods(chunk)`） |
| 断言 | `game.world.getBlock(x,y,z) === 放置类型` |

### C-04 空区块跳过网格构建 [P2]

| 项 | 内容 |
|---|---|
| 前置 | Console 造一个全空气区块 |
| 操作 | 执行：`const c = new (await import('./js/voxel.js')).Chunk(99,99); c.buildMesh(()=>0, null, null);` |
| 预期 | `c.mesh === null && c.waterMesh === null && c.dirty === false`（源码 line 393-397） |
| 断言 | 三个条件全部为 true |

### C-05 生成确定性（同种子同坐标） [P1]

| 项 | 内容 |
|---|---|
| 前置 | 已加载若干区块 |
| 操作 | Console 执行：`const {World,Chunk}=await import('./js/voxel.js'); const c1=new Chunk(0,0),c2=new Chunk(0,0); new World(null,12345).generateChunkData(c1); new World(null,12345).generateChunkData(c2); c1.blocks.every((v,i)=>v===c2.blocks[i])` |
| 预期 | 返回 `true` |
| 断言 | 严格相等，无一处不同 |

---

## D. 存档恢复（SaveManager）

> 单元层：`harness.html` 存档-01~07 已覆盖 capture/save/load/applySave/损坏 JSON/clear/mods 往返。
> 以下为跨会话集成用例。

### D-01 30 秒自动保存真实触发 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 清档后开始游戏，做一次方块修改，删掉存档：`localStorage.removeItem('voxel_block_world_v1')` |
| 操作 | 保持游戏运行 35 秒（不做任何操作） |
| 预期 | 1) `#saveToast` 出现"已自动保存"；2) `localStorage` 中存档键重新出现；3) `mods.length >= 1` |
| 断言 | `JSON.parse(localStorage.getItem('voxel_block_world_v1')).mods.length >= 1` |

### D-02 退出前保存（beforeunload） [P0]

| 项 | 内容 |
|---|---|
| 前置 | 清档后开始游戏，做一次方块修改并立刻删掉存档 |
| 操作 | 直接关闭标签页（或刷新），再重新打开 |
| 预期 | 新会话加载出上次的方块修改（源码 `beforeunload` 监听 line 768-769） |
| 断言 | `game.world.getModsSnapshot().length >= 1` |

### D-03 天气/时间跨会话恢复 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 开始游戏；Console 执行 `game.weather.setWeather('rain'); game.weather.setTimeOfDay(0.75); game.saveManager.save();` |
| 操作 | 刷新页面，重新开始 |
| 预期 | `game.weather.getState().weather === 'rain'` 且 `timeOfDay` 在 0.75±0.02 内 |
| 断言 | 两个条件同时满足 |

### D-04 损坏存档不崩溃 [P1]

| 项 | 内容 |
|---|---|
| 前置 | Console 执行 `localStorage.setItem('voxel_block_world_v1','{{{ broken')` |
| 操作 | 刷新页面，点击开始 |
| 预期 | 1) 游戏正常进入可玩状态（非白屏）；2) Console 只有 `console.warn('[存档] 读取失败:')`，无 Error；3) 玩家用默认出生点 |
| 断言 | `#loadingBar` 消失且 `#startScreen` 隐藏；Console Error 计数 0 |

### D-05 家具/背包状态恢复 [P2]

| 项 | 内容 |
|---|---|
| 前置 | 打开背包选中"玻璃"，Console 执行 `game.saveManager.save()` |
| 操作 | 刷新页面，重新开始，按 `E` 打开背包 |
| 预期 | 背包显示上次的选中项（源码 `Inventory.getState/setState`）；`game.inventory.getState().block === 10`（GLASS） |
| 断言 | 状态值一致 |

---

## E. 移动端触控

> 环境：Chrome DevTools → iPhone 12 Pro 模拟（或真机）；清档；`isMobileDevice()` 返回 true。

### E-01 虚拟摇杆移动 [P0]

| 项 | 内容 |
|---|---|
| 前置 | `#mobileControls.style.display !== 'none'`；`#debugInfo` 可见 |
| 操作 | 按住 `#joystickZone` 中心向右拖 40px 保持 1 秒 |
| 预期 | `#debugInfo` 的 XYZ 中 X 增加约 5.5 格/秒 × 1 秒（≈5.5，允许 ±1）；`#joystickThumb` 跟随触摸点偏移 |
| 断言 | X 变化 > 3 格 |

### E-02 右侧滑动旋转视角 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 同上 |
| 操作 | 在画布右侧单指水平滑动 100px |
| 预期 | `game.player.yaw` 变化约 `-100 × 0.002 = -0.2` 弧度（容差 ±0.05）；垂直滑动 50px 使 pitch 变化 -0.1 |
| 断言 | `Math.abs(Δyaw) > 0.1` |

### E-03 四个操作按钮 [P0]

| 项 | 内容 |
|---|---|
| 前置 | 准星对准可放置面 |
| 操作 | 依次点「跳」「放」「拆」「包」 |
| 预期 | 1) 「跳」按下时 `game.player.keys['Space']===true`，松开 false；2) 「放」使 `getModsSnapshot().length +1`；3) 「拆」再 +1（记录 AIR）；4) 「包」使 `game.inventory.isOpen===true`；5) 失败时按钮闪红（背景 `rgba(255,80,80,0.4)`） |
| 断言 | 四项逐一验证 |

### E-04 横屏布局不重叠 [P1]

| 项 | 内容 |
|---|---|
| 前置 | 竖屏已加载 |
| 操作 | DevTools 切换到横屏（390×844 → 844×390） |
| 预期 | 1) `#actionButtons` 按钮横排且不覆盖 `#joystickZone`；2) `#mobileHotbar` 不与按钮重叠；3) `game.camera.aspect ≈ 844/390 = 2.164`（容差 ±0.01） |
| 断言 | 用 `getBoundingClientRect()` 检查两组控件矩形无相交 |

### E-05 移动端渲染参数 [P2]

| 项 | 内容 |
|---|---|
| 前置 | 移动端模拟 |
| 操作 | Console 读值 |
| 预期 | `game.isMobile === true`；`game.renderer.getPixelRatio() <= 1.2`；`game.world.renderDistance === 4` |
| 断言 | 三项同时满足 |
