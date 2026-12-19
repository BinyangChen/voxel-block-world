# 内容扩展规格 DES-002 — 森林/沙漠大平地 + 湖中小动物

依据：`js/voxel.js`、`js/animals.js`、`js/game.js`、`js/minimap.js` 现状。参数可直接实现。单位：世界坐标格（1 格 = 1 单位）。

## 第一部分 · 森林/沙漠大平地

### 1. 实现层级：只改 `_heightAt()`，不动方块填充
- `_heightAt(wx,wz)` 是高度的**唯一真源**：`estimateHeight()` → `generateChunkData()` 的 `surface`（第758行）、`minimap.js:89`、`game.js:832` 传送降落都走它。在这里压平，地形/小地图/降落三处自动一致，只改一处。
- 不要改 `generateChunkData()` 的填充循环：它只按 `surface` 落方块，压低高度后自然生成同 biome 的平整表面；改填充会产生"地表平了但小地图还是山"的分裂。
- Coze 区由 `_isInTextZone()` 在 `generateChunkData()` 第731行**提前 return**，完全绕过 `_heightAt()`，因此本方案不会碰立墙平地（Y=18、RX22/RZ10）。

### 2. 平地参数表（5 块；核心区完全水平，过渡带平滑）
| ID | biome | 中心 (wx,wz) | 相对 biome 中心偏移 | 核心半径 R | 过渡带 F | 目标 Y |
|---|---|---|---|---|---|---|
| F1 | forest | (-330, -20) | (0, 0) | 30 | 14 | 14 |
| F2 | forest | (-395, 35) | (-65, +55) | 20 | 12 | 13 |
| F3 | forest | (-280, -80) | (+50, -60) | 18 | 10 | 15 |
| D1 | desert | (330, -10) | (0, 0) | 32 | 14 | 14 |
| D2 | desert | (395, 40) | (+65, +50) | 22 | 12 | 14 |

理由：F1/D1 放在 biome 正中心，玩家最容易找到；F2/F3/D2 提供分散建造点。核心直径 36~64 格，足够放建筑群。目标 Y 取各 biome 原高度区间中位（森林 `12+base*22`、沙漠 `14+base*5`），避免视觉突兀。

### 3. 压平公式（写在 `_heightAt()` 末尾，对已有 `h` 做混合）
```
smoothstep(e0,e1,x): t = clamp((x-e0)/(e1-e0), 0, 1); return t*t*(3-2*t)
for zone in FLAT_ZONES:
    d = Math.hypot(wx-zone.cx, wz-zone.cz)
    w = 1 - smoothstep(zone.R, zone.R + zone.F, d)   // d<=R 时 w=1，d>=R+F 时 w=0
    h = h*(1-w) + zone.targetY*w
```
`smoothstep` 两端导数为 0 → 核心区与过渡带、过渡带与原生地形均无断崖。多块平地重叠时按数组顺序混合（当前参数经校验互不重叠，见下）。

### 4. 边界与 biome 特征校验
- 全部在 biome 内且留足余量（中心距+R+F < biome R）：F2 85+32=117<130；F3 78+28=106<130；D2 82+34=116<120。平地之间也不重叠：F1↔F2 85>44+32，F1↔F3 78>44+28，D1↔D2 82>46+34。
- 与 Coze 区：最近平地 F1 距原点 330 格，远大于 `TEXT_FLAT_RADIUS_X=22 / Z=10`，不可能重叠。
- 与湖泊：沙漠中心(330,-10) 到湖心(160,230) 距离 294 > 120+100=220，森林更远；biome 本身不交界，无需额外排除。
- 维持特征：方块类型由 `getBiome()` 决定（第757/766行），森林平地仍是 GRASS、沙漠仍是 SAND，无需改动。
- **植被抑制**：新增 `isFlatCore(wx,wz)`（任一 zone 且 `d < R-2` 返回 true），在 `_generateTrees()` 第808行与 `_generateCacti()` 第867行的循环开头 `if (this.isFlatCore(wx,wz)) continue;`。留 2 格外圈→树/仙人掌仍在平地**周围**成环，保住森林/沙漠观感，同时核心区是干净可建空间。

### 5. 存档 / 小地图 / 传送注意事项
- 存档：玩家修改以绝对坐标存于 `modChunks`，`applyMods()` 在地形生成后重放（第590-600行）→ 旧存档不会损坏；但旧存档中若有人在这些区域建过东西，地形变平后可能出现掩埋/悬空。建议存档加 `saveVersion` 字段；首次加载新版本时给一次提示即可，不做数据迁移（绝对坐标重放已保证不丢方块）。
- 小地图：`minimap.js:89` 直接调 `estimateHeight()`，改动后自动一致；确认无高度缓存（当前实现未见缓存，无需处理）。
- 传送：`game.js:832` 的 `estimateHeight()+2` 会跟随新高度，森林/沙漠传送点不受影响。
- 注意：Coze 区实际地表 Y=18，但 `estimateHeight()` 在该区返回噪声高度——这是既有不一致，本方案不加剧，勿在此顺手"修正"以免引入回归。

### 6. 函数改动点（voxel.js）
1. `BIOME` 后新增 `FLAT_ZONES` 常量数组 + `smoothstep()` 工具。
2. `_heightAt()` 末尾应用第3节混合（仅 forest/desert 的 zone；zone 本身都在这些 biome 内）。
3. 新增 `isFlatCore(wx,wz)` 导出/方法。
4. `_generateTrees()` / `_generateCacti()` 各加一行跳过。
5. `estimateHeight()`、`generateChunkData()`、`getBiome()` 不改。

---

## 第二部分 · 湖中小动物

### 1. 物种（3 种，全部 BoxGeometry 拼装、无外部模型/贴图）
水面实际高度 = `SEA_LEVEL + 1 = 21`（方块 ly=20 占 20~21）。湖面水体范围约 d∈[8,67]（由 `_heightAt` 湖岸公式推算），据此划分生成带。

| 类/建议类名 | 外观（配色 / 体素块） | 行为 | 生成带 | 桌面/移动上限 |
|---|---|---|---|---|
| 鱼 `VoxelFish` | 橙 `0xFF8A3E` + 白腹；body 0.5×0.22×0.18、尾鳍 0.16×0.22×0.06、背鳍 0.2×0.08×0.06 | 绕生成点半径 2~4 巡游，尾鳍左右摆；每 8~12s 冲刺 0.6s；y 在 20.6~21.1 之间 | d∈[8,55] 且 `getBlock(x,SEA_LEVEL,z)===WATER` | 6 / 3 |
| 鸭 `VoxelDuck` | 白 `0xF5F5F0` + 橙喙 `0xFF9A2E` + 黑眼；body 0.6×0.3×0.42、head 0.26³、beak 0.16×0.08×0.12、眼 0.05³×2 | 浮于 y=21.05，±0.05 浮沉；0.4 格/秒慢漂；每 6s 低头入水 0.8s | d∈[40,65] 浅水区 | 3 / 2 |
| 蛙 `VoxelFrog` | 绿 `0x4FA83D` + 浅绿腹；body 0.34×0.2×0.3、眼 0.09³×2、后腿 0.1×0.1×0.2×2 | 岸上蹲坐；每 2~4s 抛物线跳跃（h=0.6，t=0.5s）；偶尔朝向水面 | d∈[62,85] 岸带，脚下 GRASS/SAND | 4 / 2 |

### 2. 与 Robot 体系：独立新类，不继承 `Robot`
- 新建基类 `WaterCreature`（scene/world/position/group/phase/update/dispose 最小实现）与三个子类，仍放 `animals.js`。
- 理由：`Robot._isSafeStep()` 第105行明确拒绝 WATER，`_getGroundY()` 依赖固体扫描，四肢摆动是行走动画——三者对水生动物全不适用。独立实现可**完全不改 Robot**，零回归风险。
- 新动物不参与碰撞、不入存档（动态实体，与现有机器人一致）。

### 3. 按 biome 生成与回收（AnimalManager）
- **关键事实**：`spawnCenter` 目前从未被外部更新（全项目仅构造函数赋值），`game.js:1489` 只传 `dt`。因此：
  - 不要复用 `spawnCenter` 驱动水生动物——机器人锚定原点、`WANDER_RANGE=20`，改它会让机器人 AI 回归原点而卡死。
  - `game.js:1489` 改为 `this.animalManager.update(dt, this.player.position.x, this.player.position.z)`；`AnimalManager.update(dt, px, pz)` 中机器人仍用 `this.spawnCenter` 不变，新增 `_syncAquatic(px,pz)`。
- `_syncAquatic(px,pz)`：`world.getBiome(floor(px),floor(pz))==='lake'` 且 `creatures.length===0` → 生成；否则若已有则 `dispose()` 全部并清空。按 `SPAWN_RADIUS=25`、`MIN_SPAWN_DIST=4`、最多 50 次尝试找点，逐类按上表校验水体/岸带。
- 总数上限：桌面 13、移动 7。`isMobile` 沿用现有字段。

### 4. 动画（纯代码驱动）
- 统一 `dt=Math.min(dt,0.1)`、`phase=Math.random()*Math.PI*2`，每帧只改 `group.position` / `rotation`，无贴图动画。
- 鱼：尾鳍 `rotation.y = sin(t*8+phase)*0.5`；身体 `rotation.y = atan2(vz,vx)`；y=bob。
- 鸭：`position.y=21.05+sin(t*2+phase)*0.05`；`rotation.z=sin(t*1.5)*0.03`；低头用头部子 group 的 `rotation.x` 在 0→0.6→0 间插值。
- 蛙：跳跃期间 `p=t/0.5`，`y=groundY+4*0.6*p*(1-p)`，x/z 线性插值到落点。
- 性能：同种材质提为模块级常量复用（每实例只 new BoxGeometry）；`dispose()` 只 dispose geometry，材质不重复释放。

### 5. 函数改动点
- `animals.js`：import 增加 `BIOME, SEA_LEVEL`；新增 `WaterCreature`/`VoxelFish`/`VoxelDuck`/`VoxelFrog`；`AnimalManager` 增加 `this.creatures=[]`、`_syncAquatic()`、`update(dt,px,pz)`、`dispose()` 清理 creatures。
- `game.js:1489`：传入玩家 x/z（一行）。
- `voxel.js` 动物侧不改。

## 风险与待决策
1. **水面不透明**：`waterMaterial` 为 `transparent:false, depthWrite:true`，完全没入的鱼会被遮挡。规格已把鱼限制在 y≥20.6（贴近水面）。若要做"潜水"表现，二选一：给鱼材质设 `depthTest:false` + `renderOrder=5`（改动小，推荐），或将水面改为半透明（视觉更好但涉及区块渲染排序，需工程评估）。**请主理人/工程师拍板。**
2. 鸭子/蛙在水位随噪声波动处可能落点悬空：生成时以 `getBlock` 实际水体校验，不直接信任 `estimateHeight`。
3. 旧存档方块可能被新平地掩埋（第5节），属可接受取舍，需告知用户。
4. 平地属确定性生成（seed 不变），若后续改 seed 会导致旧存档地形整体漂移——本次不改 seed。
