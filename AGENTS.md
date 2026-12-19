# 像素方块世界 (Voxel Block World)

## 项目概览
基于 Three.js 的3D像素风格方块世界探索游戏。使用原生 HTML + CSS + ES Module JavaScript 构建，无需构建步骤。支持桌面端（键鼠）和移动端（触控）。

## 技术栈
- **渲染引擎**: Three.js r160 (通过 CDN importmap 加载)
- **语言**: JavaScript (ES Module)
- **样式**: 原生 CSS
- **服务器**: Python SimpleHTTPServer (端口 5000)

## 文件结构
```
index.html          # 游戏入口页面，包含 importmap、桌面端/移动端 UI 结构
styles/main.css     # 游戏界面样式（HUD、开始画面、触控 UI、响应式布局、背包/小地图）
js/noise.js         # Simplex 2D 噪声生成器（地形高度图）
js/voxel.js         # 核心引擎：方块定义、纹理图集、区块管理、世界生成 + 多场景(biome) + 存档修改记录
js/animals.js       # 机器人实体系统：ScoutBot（轻型侦察机器人）、HeavyBot（重型机器人）体素模型、AI行为
js/weather.js       # 天气系统：昼夜循环 + 晴/雨/雷暴/雪（30分钟切换）+ 粒子效果 + 闪电
js/body.js          # 第一人称身体：双手/双脚模型、手持工具（方块/锤子）切换、行走摆动
js/minimap.js       # 小地图：右上角 Canvas 俯视地形图、湖泊/沙漠/森林场景标记、点击传送
js/storage.js       # 存档系统：localStorage 持久化（玩家/方块修改/天气/背包），自动保存
js/inventory.js     # 背包系统：方块选择 + 家具模板（木桌/椅/床/门/窗等）整组放置
js/game.js          # 游戏主模块：玩家控制、TouchController、物理系统、游戏循环、系统集成
```

## 核心模块说明

### noise.js
- `SimplexNoise` 类：基于种子的2D Simplex噪声
- `fbm()` 方法：分形布朗运动，叠加多频率噪声生成自然地形

### voxel.js
- **方块类型**: AIR, GRASS, DIRT, STONE, SAND, WOOD, LEAVES, WATER, COZE_CYAN, CACTUS(仙人掌), GLASS(玻璃), FLOWER_RED, FLOWER_YELLOW, FLOWER_WHITE, MUSHROOM_RED, MUSHROOM_BROWN
- **纹理图集**: Canvas 绘制 16x16 像素纹理，共 17 种纹理，合并为图集贴图（8×2=16槽位 + 扩展）
- **Chunk 类**: 16x48x16 方块数据存储 + BufferGeometry 网格生成（仅渲染暴露面），含空区块快速跳过
- **World 类**: 区块管理、地形生成（噪声高度图 + 树木生成）、动态渲染距离区块加载/卸载、**Coze 文字立墙生成**、**空地装饰生成**（花朵、蘑菇、石头、小水塘）
- **多场景 biome**: `getBiome(wx,wz)` 按区域划分 PLAINS草原/LAKE湖泊/DESERT沙漠/FOREST森林，`BIOME` 常量定义场景中心与半径，`estimateHeight(wx,wz)` 供小地图采样，沙漠含仙人掌生成
- **方块修改记录**: `recordMod()/applyMods()/restoreMods()/getModsSnapshot()` 按区块记录用户方块修改，`generateChunkData` 末尾应用存档修改，`_markDirty()` 标记脏区块由 `update()` 自动重建网格
- **设备检测**: `isMobileDevice()` 检测触屏设备，`getRenderDistance()` 返回适配渲染距离

#### 多场景（biome）布局
- **草原 PLAINS**: 世界中心（Coze 立墙区域），起伏草地 + 稀疏树木
- **湖泊 LAKE**: 中心 (160, 230) 半径 100，湖心深水（水面 SEA_LEVEL=20）+ 沙质湖岸
- **沙漠 DESERT**: 中心 (330, -10) 半径 120，平坦沙地 + 仙人掌
- **森林 FOREST**: 中心 (-330, -20) 半径 130，高密度树木 + 起伏地形
- 场景间通过 `世界坐标区域判定`，可从小地图点击标记传送

#### Coze 文字立墙
世界中心沙质平地上用品牌粉色方块搭建 "Coze" 立墙（C 大写，其余小写）：
- **方块色**: #F46B95 粉色（COZE_CYAN 类型），带微噪纹理
- **字母规格**: 9×9 像素位图，字母间隔 2 格，总宽度 42 格
- **立墙结构**: XY 平面立墙，3 格厚（Z=-1~1），9 格高（Y=19~27），立于沙质地面（Y=18）
- **平地范围**: X 方向 ±22、Z 方向 ±10 的矩形区域，地面统一铺平至 y=18（沙层+石基）
- **核心方法**: `LETTERS` 静态对象（C/o/z/e 位图）、`_getTextBlock()`（XY 平面映射）、`_isInTextZone()`、`generateChunkData()` 中文字区分支、`_generateDecorations()`（装饰物生成）
- **玩家出生点**: (0, 地表+3, 22)，面朝正北观看立墙（pitch=-0.35 微俯视）

#### 空地装饰系统
Coze 立墙周围空地的环境点缀，使用确定性伪随机（基于坐标 hash）保证装饰位置一致：
- **花朵**: FLOWER_RED（红）、FLOWER_YELLOW（黄）、FLOWER_WHITE（白）三种颜色，稀疏散布在空地边缘
- **蘑菇**: MUSHROOM_RED（红伞白点）、MUSHROOM_BROWN（棕伞），偏好岩石附近或阴凉角落
- **石头堆**: 用 STONE 方块 2-4 块不规则堆叠，模拟散落岩石
- **小水塘**: 3×3 浅水坑（WATER），位于立墙前方正中央，石边围边

### animals.js
- **ScoutBot 类**: 轻型侦察机器人，银灰色金属机身 + 蓝色发光眼睛 + 天线（红色顶珠），快速移动，群体 AI
- **HeavyBot 类**: 重型机器人，暗灰金属机身 + 橙色发光眼睛 + 天线，慢速移动，独行 AI
- **AnimalManager 类**: 机器人实体管理器，Chunk 级生命周期、AI 状态机、实体网格构建

### weather.js（天气系统）
- `WeatherSystem` 类：昼夜循环（现实30分钟=游戏一天，`timeOfDay` 0~1）+ 天气状态机（晴/雨/雷暴/雪，每30分钟按权重随机切换）
- **光照**: 白天太阳光/夜晚月光，`_updateSkyAndLight()` 动态调整 `scene.background`、方向光/环境光强度与颜色、雾色
- **粒子**: 雨丝（LineSegments 蓝色）+ 雪花（Points 白色漂移），跟随相机，移动端数量减半
- **闪电**: 雷暴天气随机闪光（灯光强度爆发衰减）
- 接口: `getState()/setWeather()/setTimeOfDay()/getWeatherName()/update()`

### body.js（第一人称身体）
- `PlayerBody` 类：双臂挂载到相机（低头/转头跟随视角）、躯干+双腿挂载到场景（低头可见双脚）
- **工具切换**: `setMode('build'|'break')` — 放置时右手持对应方块（含白边线框），破坏时持锤子（木柄+石锤头）
- 行走摆动动画（`update(dt, moving, speedRatio)`），躯干随 yaw 转身

### minimap.js（小地图）
- `Minimap` 类：右上角 Canvas 俯视地形图（采样 `estimateHeight` + `getBiome`，无需加载区块）
- **场景标记**: 湖泊/沙漠/森林圆点标记，视野外显示边缘方向箭头
- **点击传送**: `onTeleport(sp)` 回调 → `Game._teleportToScene()` 传送到场景中心
- **场景快捷按钮**: `#mapSceneBtns` 内「湖/漠/森」固定按钮（`data-scene` → `SCENE_POINTS`），点击直接传送；传送时记录 `Game._mapNavAt` 抑制 pointerlockchange 弹出的暂停界面

### storage.js（存档系统）
- `SaveManager` 类：localStorage 键 `voxel_block_world_v1`
- 数据: 玩家位置/朝向/选中槽位 + 方块修改记录 + 天气时间 + 背包状态
- 触发: 30秒自动保存 + `beforeunload` 退出前保存 + 手动
- 恢复: `applySave(data)` 恢复玩家与方块修改（区块生成前调用 `restoreMods`）

### inventory.js（背包与家具）
- `FURNITURE` 家具模板数组：木桌/椅/床/门/窗/书架/灯笼/火把/地板，`layers` 相对坐标结构支持四向放置
- `BACKPACK_BLOCKS` 背包方块（含 WATER/CACTUS/GLASS）
- `Inventory` 类：分类标签（方块/家具）+ 物品网格 UI，选择后装备到快捷栏或进入家具放置模式；**开合状态用 `isOpen`（避免遮蔽原型 `open()` 方法）**

### game.js
- **Player 类**: 第一人称控制（WASD + 鼠标）、AABB碰撞检测、重力物理、DDA射线检测、水物理
- **TouchController 类**: 移动端虚拟摇杆、触屏视角控制、放置/破坏/跳跃/背包按钮
- **BlockHighlight**: 目标方块线框高亮
- **Game 类**: Three.js 初始化、设备自适应、游戏循环、双端事件处理、UI 管理、新系统集成（天气/身体/小地图/存档/背包）
- **camera 必须加入场景**（`_initScene` 中 `scene.add(this.camera)`）：否则 `camera.add()` 挂载的第一人称手臂/工具不渲染
- **出生点**：默认 `(5.4, estimateHeight+2, 22.6)` 地表上方，避免从地下/高空出生；存档恢复时用存档坐标
- **家具放置**: `_placeFurniture()` 按瞄准面计算锚点，先全量校验再放置整组方块，`furnitureMode` 控制进入/退出（右键/E 退出）
- **快捷键**: E 背包、M 小地图开关（带 toast 反馈）、鼠标右键/E 退出家具模式

## 游戏操作

### 桌面端
| 操作 | 功能 |
|------|------|
| W/A/S/D | 前后左右移动 |
| 鼠标移动 | 视角旋转 |
| 空格 | 跳跃 |
| 左键 | 放置方块/家具 |
| 右键 | 破坏方块/退出家具模式 |
| 1-8 / 滚轮 | 切换方块类型 |
| E | 打开背包（选择方块/家具） |
| M | 小地图开关 |
| 小地图标记 | 传送至湖泊/沙漠/森林 |
| 0 / = / - | 重置/调近/调远视野 |
| ESC | 暂停 |

### 移动端
| 操作 | 功能 |
|------|------|
| 左下摇杆拖动 | 移动 |
| 右侧/双指滑动 | 视角旋转 |
| 「跳」按钮 | 跳跃 |
| 「放」按钮 | 放置方块/家具 |
| 「拆」按钮 | 破坏方块 |
| 「包」按钮 | 打开背包 |
| 底部物品栏 | 切换方块类型 |

## 移动端适配策略
1. **渲染距离**: 桌面端 RENDER_DISTANCE=4，移动端 MOBILE_RENDER_DISTANCE=4（已拉平）
2. **区块高度优化**: CHUNK_HEIGHT 从 64 降至 48（地形最高约 40）
3. **像素比限制**: 桌面端 maxDPR=2，移动端 maxDPR=1.2
4. **空区块快速跳过**: buildMesh 前检测全空气区块，跳过网格构建
5. **加载让步**: 移动端每生成 1 个区块即 yield 主线程（桌面端每 3 个）
6. **低功耗模式**: 移动端 WebGL `powerPreference: 'low-power'`
7. **指针锁定跳过**: 移动端不支持 PointerLock，直接用触控操作
8. **横屏支持**: 支持横竖屏自由旋转，横屏下（`orientation: landscape` + `max-width: 1024px` + `pointer: coarse`）触控控件自动缩小并下移、按钮横排、物品栏紧凑，避免矮屏重叠；相机 aspect 由 `onResize` 动态适配，FOV 移动端默认 90°

## 性能优化策略
1. **面剔除**: 仅渲染暴露在空气中的方块面
2. **区块系统**: 16x48x16 区块，每区块一个合并网格（单次 draw call）
3. **渲染距离**: 桌面端和移动端均为 4 区块圆形范围
4. **增量加载**: 每帧最多生成 2 个区块，避免帧率骤降
5. **脏标记**: 仅在方块变化时重建区块网格
6. **雾效**: 隐藏区块加载边界
7. **NearestFilter**: 像素风格纹理过滤

## 关键常量
- `CHUNK_SIZE`: 16 (区块XZ尺寸)
- `CHUNK_HEIGHT`: 48 (区块高度，移动端优化)
- `RENDER_DISTANCE`: 4 (桌面端渲染距离，区块数)
- `MOBILE_RENDER_DISTANCE`: 4 (移动端渲染距离，与桌面端一致)
- `SEA_LEVEL`: 20 (海平面高度)
- `TEXT_GROUND_Y`: 18 (沙质平地 Y)
- `TEXT_BASE_Y`: 19 (立墙底部 Y)
- `TEXT_FLAT_RADIUS_X`: 22 (平地 X 方向半径)
- `TEXT_FLAT_RADIUS_Z`: 10 (平地 Z 方向半径)
- `TEXT_FLAT_DIMENSIONS`: 44×20 (空地尺寸)
- `TEXT_WALL_Z`: 0 (立墙中心 Z)
