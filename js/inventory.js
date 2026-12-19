/**
 * 像素方块世界 - 背包与家具系统
 * - 物品分类：方块（快捷栏选择放置）/ 家具（结构模板整组放置）
 * - 家具模板基于相对坐标 + 方块类型，支持四向旋转
 * - 背包 UI：分类标签 + 物品网格 + 实时图标
 */

import { BlockType, BlockNames, getBlockColor } from './voxel.js?v=7';

/* ============================================
   家具定义（blocks: [dy 层][相对坐标] = 方块类型）
   写法：[ [y0层], [y1层], ... ]，每层为 {x,z}->type
   ============================================ */
const F = BlockType;

export const FURNITURE = [
  {
    id: 'table', name: '木桌', icon: '🪑',
    layers: [
      { 0: { 0: F.WOOD, 1: F.WOOD }, 1: { 0: F.WOOD, 1: F.WOOD } }, // 腿
      { 0: { 0: F.WOOD, 1: F.WOOD }, 1: { 0: F.WOOD, 1: F.WOOD } }, // 桌面
    ],
  },
  {
    id: 'chair', name: '木椅', icon: '🪑',
    layers: [
      { 0: { 0: F.WOOD }, 1: { 0: F.WOOD } },          // 腿
      { 0: { 0: F.WOOD } },                              // 座
      { 0: { 0: F.WOOD } },                              // 靠背
    ],
  },
  {
    id: 'bed', name: '木床', icon: '🛏',
    layers: [
      { 0: { 0: F.WOOD, 1: F.WOOD }, 1: { 0: F.WOOD, 1: F.LEAVES } }, // 床架+床垫
      { 0: { 0: F.LEAVES } },                             // 枕头
    ],
  },
  {
    id: 'door', name: '木门', icon: '🚪',
    layers: [
      { 0: { 0: F.WOOD } },                               // 下扇
      { 0: { 0: F.WOOD } },                               // 上扇
    ],
  },
  {
    id: 'window', name: '玻璃窗', icon: '🪟',
    layers: [
      { 0: { 0: F.GLASS, 1: F.GLASS } },                 // 下排
      { 0: { 0: F.GLASS, 1: F.GLASS } },                 // 上排
    ],
  },
  {
    id: 'shelf', name: '书架', icon: '📚',
    layers: [
      { 0: { 0: F.WOOD }, 1: { 0: F.WOOD } },            // 底层
      { 0: { 0: F.WOOD }, 1: { 0: F.DIRT } },            // 中层(书)
      { 0: { 0: F.WOOD }, 1: { 0: F.DIRT } },            // 顶层(书)
    ],
  },
  {
    id: 'lantern', name: '灯笼', icon: '🏮',
    layers: [
      { 0: { 0: F.WOOD } },                               // 柱
      { 0: { 0: F.WOOD } },                               // 柱
      { 0: { 0: F.GLASS } },                              // 灯罩
    ],
  },
  {
    id: 'torch', name: '火把', icon: '🔥',
    layers: [
      { 0: { 0: F.WOOD } },                               // 柄
      { 0: { 0: F.STONE } },                              // 石顶
    ],
  },
  {
    id: 'stairs', name: '木台阶', icon: '🪜',
    layers: [
      { 0: { 0: F.WOOD, 1: F.WOOD } },                   // 一级
      { 0: { 1: F.WOOD } },                               // 二级
    ],
  },
  {
    id: 'floor', name: '木地板', icon: '🟫',
    layers: [{ 0: { 0: F.WOOD } }],
  },
  {
    id: 'pillar', name: '木柱', icon: '🏗',
    layers: [
      { 0: { 0: F.WOOD } },
      { 0: { 0: F.WOOD } },
      { 0: { 0: F.WOOD } },
    ],
  },
  {
    id: 'roof', name: '草屋顶', icon: '🏠',
    layers: [
      { 0: { 0: F.LEAVES, 1: F.LEAVES }, 1: { 0: F.LEAVES, 1: F.LEAVES } },
    ],
  },
];

/** 背包可选基础方块（快捷栏同套） */
export const BACKPACK_BLOCKS = [
  BlockType.GRASS, BlockType.DIRT, BlockType.STONE, BlockType.SAND,
  BlockType.WOOD, BlockType.LEAVES, BlockType.WATER, BlockType.CACTUS, BlockType.GLASS,
];

/** 将家具 layers 展开为 [x,y,z,type] 列表 */
export function furnitureToBlocks(def, rotDir = 0) {
  const out = [];
  def.layers.forEach((layer, y) => {
    for (const [xStr, zCols] of Object.entries(layer)) {
      const x = Number(xStr);
      for (const [zStr, type] of Object.entries(zCols)) {
        const z = Number(zStr);
        out.push(rotate(x, y, z, rotDir).concat(type));
      }
    }
  });
  return out;
}

/** 绕 Y 轴顺时针旋转 rotDir 次（90°） */
function rotate(x, y, z, rotDir) {
  let rx = x, rz = z;
  for (let i = 0; i < ((rotDir % 4) + 4) % 4; i++) {
    const t = rx;
    rx = rz;
    rz = -t;
  }
  return [rx, y, rz];
}

/** 根据玩家偏航计算家具朝向（8向简化为4向） */
export function yawToRotDir(yaw) {
  // yaw 弧度：0=朝-Z，顺时针为正（从上方看）
  const deg = ((yaw * 180 / Math.PI) % 360 + 360) % 360;
  return Math.round(deg / 90) % 4;
}

/**
 * 背包 UI 控制器
 */
export class Inventory {
  /**
   * @param {object} game Game 实例（需要 blockTypes / blockColors / ui）
   */
  constructor(game, container) {
    this.game = game;
    this.container = container || document.getElementById('inventoryPanel');
    this.category = 'block';
    this.isOpen = false;

    this.gridEl = null;
    this.tabBlock = null;
    this.tabFurniture = null;
    this.closeBtn = null;

    this._lastState = { block: BlockType.GRASS, furnitureId: null };
    this._build();
  }

  _build() {
    if (!this.container) return;
    this.container.innerHTML = `
      <div class="inv-header">
        <span class="inv-title">🧰 背包</span>
        <button class="inv-close" id="invClose">×</button>
      </div>
      <div class="inv-tabs">
        <button class="inv-tab" data-cat="block">方块</button>
        <button class="inv-tab" data-cat="furniture">家具</button>
      </div>
      <div class="inv-grid"></div>
      <div class="inv-tip" id="invTip"></div>
    `;
    this.gridEl = this.container.querySelector('.inv-grid');
    this.tipEl = this.container.querySelector('#invTip');
    this.closeBtn = this.container.querySelector('#invClose');
    this.tabBlock = this.container.querySelector('[data-cat="block"]');
    this.tabFurniture = this.container.querySelector('[data-cat="furniture"]');

    this.closeBtn.addEventListener('click', () => this.close());
    this.tabBlock.addEventListener('click', () => this.setCategory('block'));
    this.tabFurniture.addEventListener('click', () => this.setCategory('furniture'));
  }

  setCategory(cat) {
    this.category = cat;
    this.tabBlock.classList.toggle('active', cat === 'block');
    this.tabFurniture.classList.toggle('active', cat === 'furniture');
    this._render();
  }

  _render() {
    if (!this.gridEl) return;
    // g 必须在分支外声明：家具分支的点击回调同样需要它
    const g = this.game;
    this.gridEl.innerHTML = '';

    if (this.category === 'block') {
      for (const type of BACKPACK_BLOCKS) {
        const slot = document.createElement('div');
        slot.className = 'inv-slot';
        const color = getBlockColor(type);
        slot.innerHTML = `<span class="inv-block" style="background:${color}"></span>
                          <span class="inv-label">${BlockNames[type] || ''}</span>`;
        if (type === this._lastState.block) slot.classList.add('selected');
        slot.addEventListener('click', () => {
          this._lastState.block = type;
          this._lastState.furnitureId = null;
          if (g.setSelectedBlock) g.setSelectedBlock(type);
          if (g.player) { g.player.selectedBlock = type; }
          this._render();
          this._showTip(`已选择：${BlockNames[type] || '方块'}`);
        });
        this.gridEl.appendChild(slot);
      }
    } else {
      for (const def of FURNITURE) {
        const slot = document.createElement('div');
        slot.className = 'inv-slot';
        slot.innerHTML = `<span class="inv-icon">${def.icon}</span>
                          <span class="inv-label">${def.name}</span>`;
        if (def.id === this._lastState.furnitureId) slot.classList.add('selected');
        slot.addEventListener('click', () => {
          this._lastState.furnitureId = def.id;
          if (g.setSelectedFurniture) g.setSelectedFurniture(def);
          this._render();
          this._showTip(`家具：${def.name}，左键整组放置 · 右键一格格拆`);
        });
        this.gridEl.appendChild(slot);
      }
    }
  }

  _showTip(text) {
    if (!this.tipEl) return;
    this.tipEl.textContent = text;
    this.tipEl.style.opacity = 1;
    clearTimeout(this._tipTimer);
    this._tipTimer = setTimeout(() => {
      if (this.tipEl) this.tipEl.style.opacity = 0;
    }, 1600);
  }

  open() {
    if (this.container) this.container.style.display = 'flex';
    document.body.classList.add('inv-open');
    this.isOpen = true;
    this.setCategory(this.category);
  }

  close() {
    if (this.container) this.container.style.display = 'none';
    document.body.classList.remove('inv-open');
    this.isOpen = false;
  }

  toggle() {
    if (this.isOpen) this.close(); else this.openFancy();
  }

  openFancy() {
    this.open();
  }

  // 存档
  getState() {
    return { ...this._lastState };
  }
  setState(s) {
    if (!s) return;
    if (s.block !== undefined) this._lastState.block = s.block;
    if (Object.prototype.hasOwnProperty.call(s, 'furnitureId')) {
      this._lastState.furnitureId = s.furnitureId || null;
    }
  }

  /** 当前选中的家具模板（供存档恢复时装备回 Game） */
  getSelectedFurniture() {
    return FURNITURE.find((d) => d.id === this._lastState.furnitureId) || null;
  }

  /** 由 Game 同步选择状态，保证存档始终反映真实装备 */
  syncBlockSelection(type) {
    this._lastState.block = type;
    this._lastState.furnitureId = null;
  }

  syncFurnitureSelection(def) {
    this._lastState.furnitureId = def ? def.id : null;
  }
}