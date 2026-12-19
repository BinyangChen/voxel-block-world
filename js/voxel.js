/**
 * 像素方块世界 - 体素引擎核心模块
 * 包含：方块定义、纹理图集、区块管理、世界生成、Coze 文字立墙
 */

import * as THREE from 'three';
import { SimplexNoise } from './noise.js?v=7';

/* ============================================
   常量与配置
   ============================================ */
export const CHUNK_SIZE = 16;       // 区块XZ尺寸
export const CHUNK_HEIGHT = 48;     // 区块高度（移动端优化：从64降至48）
export const RENDER_DISTANCE = 4;   // 桌面端渲染距离（区块数）
export const MOBILE_RENDER_DISTANCE = 4; // 移动端渲染距离（与桌面端拉平）
export const SEA_LEVEL = 20;        // 海平面高度

/* ============================================
   biome 场景区域定义（湖泊/沙漠/森林环绕主场景）
   ============================================ */
export const BIOME = {
  // 主场景（草原+Coze立墙）：原点附近
  PLAINS_CX: 0, PLAINS_CZ: 0, PLAINS_R: 120,
  // 湖泊（东北方向）
  LAKE_CX: 160, LAKE_CZ: 230, LAKE_R: 100,
  LAKE_DEEP_R: 34,             // 深水区（水底低洼）
  // 沙漠（正东方向）
  DESERT_CX: 330, DESERT_CZ: -10, DESERT_R: 120,
  // 森林（正西方向）
  FOREST_CX: -330, FOREST_CZ: -20, FOREST_R: 130,
};

/** 森林/沙漠大平地：核心区完全水平，过渡带平滑（详见 design/content-spec.md 第一部分） */
export const FLAT_ZONES = [
  { id: 'F1', biome: 'forest', cx: -330, cz: -20, R: 30, F: 14, targetY: 14 },
  { id: 'F2', biome: 'forest', cx: -395, cz: 35, R: 20, F: 12, targetY: 13 },
  { id: 'F3', biome: 'forest', cx: -280, cz: -80, R: 18, F: 10, targetY: 15 },
  { id: 'D1', biome: 'desert', cx: 330, cz: -10, R: 32, F: 14, targetY: 14 },
  { id: 'D2', biome: 'desert', cx: 395, cz: 40, R: 22, F: 12, targetY: 14 },
];

/** 平滑插值：两端导数为 0，用于平地过渡带 */
export function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** 检测是否为移动端设备 */
export function isMobileDevice() {
  return /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent)
    || ('ontouchstart' in window && window.innerWidth < 1024);
}

/** 获取当前设备适用的渲染距离 */
export function getRenderDistance() {
  return isMobileDevice() ? MOBILE_RENDER_DISTANCE : RENDER_DISTANCE;
}

/* ============================================
   方块类型定义
   ============================================ */
export const BlockType = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD: 5,
  LEAVES: 6,
  WATER: 7,
  COZE_CYAN: 8,         // 青色（Coze 文字立墙）
  CACTUS: 9,            // 仙人掌（沙漠场景）
  GLASS: 10,            // 玻璃（家具/窗户）
};

// 方块名称映射（用于UI显示）
export const BlockNames = {
  [BlockType.GRASS]: '草地',
  [BlockType.DIRT]: '泥土',
  [BlockType.STONE]: '石头',
  [BlockType.SAND]: '沙子',
  [BlockType.WOOD]: '木头',
  [BlockType.LEAVES]: '树叶',
  [BlockType.WATER]: '水',
  [BlockType.COZE_CYAN]: '青色',
  [BlockType.CACTUS]: '仙人掌',
  [BlockType.GLASS]: '玻璃',
};

// 非固体方块（可穿过）
const NON_SOLID = new Set([BlockType.AIR, BlockType.WATER]);

// 方块是否为固体（用于碰撞检测）
export const isSolid = (type) => !NON_SOLID.has(type);

/* ============================================
   纹理图集系统
   每个方块面使用16x16像素贴图，排列在图集中
   ============================================ */
const TEX_SIZE = 16;         // 单个纹理尺寸
const ATLAS_COLS = 8;        // 图集列数
const ATLAS_ROWS = 2;        // 图集行数
const ATLAS_W = TEX_SIZE * ATLAS_COLS;  // 128px
const ATLAS_H = TEX_SIZE * ATLAS_ROWS;  // 32px

// 纹理索引定义
const TEX = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD_SIDE: 5,
  WOOD_TOP: 6,
  LEAVES: 7,
  WATER: 8,
  COZE_CYAN: 9,
  CACTUS: 10,
  GLASS: 11,
};

// 每种方块的面纹理映射 { top, side, bottom }
const BLOCK_TEXTURES = {
  [BlockType.GRASS]:      { top: TEX.GRASS_TOP,    side: TEX.GRASS_SIDE, bottom: TEX.DIRT },
  [BlockType.DIRT]:       { top: TEX.DIRT,         side: TEX.DIRT,       bottom: TEX.DIRT },
  [BlockType.STONE]:      { top: TEX.STONE,        side: TEX.STONE,      bottom: TEX.STONE },
  [BlockType.SAND]:       { top: TEX.SAND,         side: TEX.SAND,       bottom: TEX.SAND },
  [BlockType.WOOD]:       { top: TEX.WOOD_TOP,     side: TEX.WOOD_SIDE,  bottom: TEX.WOOD_TOP },
  [BlockType.LEAVES]:     { top: TEX.LEAVES,       side: TEX.LEAVES,     bottom: TEX.LEAVES },
  [BlockType.WATER]:      { top: TEX.WATER,        side: TEX.WATER,      bottom: TEX.WATER },
  [BlockType.COZE_CYAN]:  { top: TEX.COZE_CYAN,    side: TEX.COZE_CYAN,  bottom: TEX.COZE_CYAN },
  [BlockType.CACTUS]:     { top: TEX.CACTUS,       side: TEX.CACTUS,     bottom: TEX.CACTUS },
  [BlockType.GLASS]:      { top: TEX.GLASS,        side: TEX.GLASS,      bottom: TEX.GLASS },
};

/** 伪随机数生成器（基于坐标，用于纹理像素变化） */
function hash(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) & 0xff) / 255;
}

/** 在 canvas 上绘制单个16x16纹理 */
function drawTexture(ctx, index, drawFn) {
  const col = index % ATLAS_COLS;
  const row = Math.floor(index / ATLAS_COLS);
  const x = col * TEX_SIZE;
  const y = row * TEX_SIZE;
  ctx.save();
  ctx.translate(x, y);
  drawFn(ctx);
  ctx.restore();
}

/** 填充基础色并添加噪声像素 */
function fillNoisy(ctx, baseR, baseG, baseB, noiseAmount = 20) {
  for (let py = 0; py < TEX_SIZE; py++) {
    for (let px = 0; px < TEX_SIZE; px++) {
      const n = (hash(px, py) - 0.5) * noiseAmount;
      const r = Math.max(0, Math.min(255, baseR + n));
      const g = Math.max(0, Math.min(255, baseG + n));
      const b = Math.max(0, Math.min(255, baseB + n));
      ctx.fillStyle = `rgb(${r|0},${g|0},${b|0})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

/** 创建纹理图集 Canvas */
function createAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // 草地顶部 - 绿色带深绿斑点
  drawTexture(ctx, TEX.GRASS_TOP, (c) => {
    fillNoisy(c, 90, 160, 50, 30);
  });

  // 草地侧面 - 上部绿色，下部泥土色
  drawTexture(ctx, TEX.GRASS_SIDE, (c) => {
    fillNoisy(c, 134, 96, 67, 20);
    for (let py = 0; py < 4; py++) {
      for (let px = 0; px < TEX_SIZE; px++) {
        const n = (hash(px + 100, py + 100) - 0.5) * 30;
        const g = Math.max(0, Math.min(255, 140 + n));
        c.fillStyle = `rgb(${(70+n/2)|0},${g|0},${(40+n/3)|0})`;
        c.fillRect(px, py, 1, 1);
      }
    }
  });

  // 泥土
  drawTexture(ctx, TEX.DIRT, (c) => { fillNoisy(c, 134, 96, 67, 25); });

  // 石头
  drawTexture(ctx, TEX.STONE, (c) => {
    fillNoisy(c, 128, 128, 128, 25);
    for (let i = 0; i < 4; i++) {
      const sx = (hash(i, 42) * 14) | 0;
      const sy = (hash(i, 73) * 14) | 0;
      c.fillStyle = 'rgba(80,80,80,0.6)';
      c.fillRect(sx, sy, 2, 1);
      c.fillRect(sx + 1, sy + 1, 1, 1);
    }
  });

  // 沙子
  drawTexture(ctx, TEX.SAND, (c) => { fillNoisy(c, 220, 200, 130, 20); });

  // 木头侧面
  drawTexture(ctx, TEX.WOOD_SIDE, (c) => {
    fillNoisy(c, 120, 80, 50, 15);
    for (let px = 0; px < TEX_SIZE; px++) {
      if (hash(px, 999) > 0.6) {
        for (let py = 0; py < TEX_SIZE; py++) {
          c.fillStyle = 'rgba(80,55,30,0.4)';
          c.fillRect(px, py, 1, 1);
        }
      }
    }
  });

  // 木头顶部 - 年轮
  drawTexture(ctx, TEX.WOOD_TOP, (c) => {
    fillNoisy(c, 160, 120, 70, 15);
    const cx = 8, cy = 8;
    for (let py = 0; py < TEX_SIZE; py++) {
      for (let px = 0; px < TEX_SIZE; px++) {
        const dist = Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
        if ((dist | 0) % 3 === 0) {
          c.fillStyle = 'rgba(90,60,30,0.5)';
          c.fillRect(px, py, 1, 1);
        }
      }
    }
  });

  // 树叶
  drawTexture(ctx, TEX.LEAVES, (c) => {
    for (let py = 0; py < TEX_SIZE; py++) {
      for (let px = 0; px < TEX_SIZE; px++) {
        const n = hash(px + 50, py + 50);
        if (n > 0.15) {
          const v = 30 + (hash(px, py) * 40) | 0;
          c.fillStyle = `rgb(${(30+n*20)|0},${(100+v)|0},${(30+n*10)|0})`;
          c.fillRect(px, py, 1, 1);
        }
      }
    }
  });

  // 水
  drawTexture(ctx, TEX.WATER, (c) => {
    fillNoisy(c, 50, 130, 220, 15);
    for (let py = 2; py < TEX_SIZE; py += 4) {
      for (let px = 0; px < TEX_SIZE; px++) {
        const offset = ((hash(py, px + 200) * 3) | 0) - 1;
        const bx = px + offset;
        if (bx >= 0 && bx < TEX_SIZE) {
          c.fillStyle = 'rgba(80,170,255,0.4)';
          c.fillRect(bx, py, 1, 1);
        }
      }
    }
  });

  // === Coze 品牌粉色纹理 (#F46B95) ===
  drawTexture(ctx, TEX.COZE_CYAN, (c) => {
    fillNoisy(c, 244, 107, 149, 10);
  });

  // 仙人掌 - 绿色带深绿竖条纹 + 浅色刺点
  drawTexture(ctx, TEX.CACTUS, (c) => {
    fillNoisy(c, 48, 122, 48, 24);
    for (let px = 0; px < TEX_SIZE; px++) {
      const line = (px % 4 === 0);
      for (let py = 0; py < TEX_SIZE; py++) {
        if (line) {
          c.fillStyle = `rgb(${36 + (hash(px, py) * 16) | 0},${100 + (hash(px + 9, py) * 20) | 0},${40})`;
          c.fillRect(px, py, 1, 1);
        } else if ((px + py) % 7 === 0 && hash(px, py) > 0.5) {
          c.fillStyle = 'rgba(150,210,120,0.85)';
          c.fillRect(px, py, 1, 1);
        }
      }
    }
  });

  // 玻璃 - 浅蓝底 + 白色窗格
  drawTexture(ctx, TEX.GLASS, (c) => {
    fillNoisy(c, 158, 216, 240, 12);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < TEX_SIZE; i++) {
      c.fillRect(i, 0, 1, 1); c.fillRect(i, TEX_SIZE - 1, 1, 1);
      c.fillRect(0, i, 1, 1); c.fillRect(TEX_SIZE - 1, i, 1, 1);
    }
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(7, 0, 2, TEX_SIZE);
    c.fillRect(0, 7, TEX_SIZE, 2);
  });

  return canvas;
}

/** 创建 Three.js 纹理 */
export function createBlockTexture() {
  const canvas = createAtlasCanvas();
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

/** 获取方块预览颜色（用于物品栏显示） */
export function getBlockColor(type) {
  const colors = {
    [BlockType.GRASS]:      '#5a9e32',
    [BlockType.DIRT]:       '#866043',
    [BlockType.STONE]:      '#808080',
    [BlockType.SAND]:       '#dccc82',
    [BlockType.WOOD]:       '#78503a',
    [BlockType.LEAVES]:     '#2d6e1e',
    [BlockType.WATER]:      '#3388dd',
    [BlockType.COZE_CYAN]:  '#F46B95',
    [BlockType.CACTUS]:     '#3d8b37',
    [BlockType.GLASS]:      '#9ad8ee',
  };
  return colors[type] || '#ff00ff';
}

/** 获取纹理图集中某个纹理索引的UV范围 */
function getTexUV(texIndex) {
  const col = texIndex % ATLAS_COLS;
  const row = Math.floor(texIndex / ATLAS_COLS);
  const u0 = col / ATLAS_COLS;
  const u1 = (col + 1) / ATLAS_COLS;
  const v0 = row / ATLAS_ROWS;
  const v1 = (row + 1) / ATLAS_ROWS;
  return { u0, v0, u1, v1 };
}

/* ============================================
   六个面的几何定义
   ============================================ */
const FACES = [
  { dir: [1, 0, 0], face: 'side', corners: [
    { pos: [1, 0, 0], uv: [0, 0] }, { pos: [1, 1, 0], uv: [0, 1] },
    { pos: [1, 1, 1], uv: [1, 1] }, { pos: [1, 0, 1], uv: [1, 0] },
  ]},
  { dir: [-1, 0, 0], face: 'side', corners: [
    { pos: [0, 0, 1], uv: [0, 0] }, { pos: [0, 1, 1], uv: [0, 1] },
    { pos: [0, 1, 0], uv: [1, 1] }, { pos: [0, 0, 0], uv: [1, 0] },
  ]},
  { dir: [0, 1, 0], face: 'top', corners: [
    { pos: [0, 1, 0], uv: [0, 0] }, { pos: [0, 1, 1], uv: [0, 1] },
    { pos: [1, 1, 1], uv: [1, 1] }, { pos: [1, 1, 0], uv: [1, 0] },
  ]},
  { dir: [0, -1, 0], face: 'bottom', corners: [
    { pos: [0, 0, 1], uv: [0, 0] }, { pos: [0, 0, 0], uv: [0, 1] },
    { pos: [1, 0, 0], uv: [1, 1] }, { pos: [1, 0, 1], uv: [1, 0] },
  ]},
  { dir: [0, 0, 1], face: 'side', corners: [
    { pos: [1, 0, 1], uv: [0, 0] }, { pos: [1, 1, 1], uv: [0, 1] },
    { pos: [0, 1, 1], uv: [1, 1] }, { pos: [0, 0, 1], uv: [1, 0] },
  ]},
  { dir: [0, 0, -1], face: 'side', corners: [
    { pos: [0, 0, 0], uv: [0, 0] }, { pos: [0, 1, 0], uv: [0, 1] },
    { pos: [1, 1, 0], uv: [1, 1] }, { pos: [1, 0, 0], uv: [1, 0] },
  ]},
];

/* ============================================
   区块类 (Chunk)
   ============================================ */
export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
    this.mesh = null;
    this.waterMesh = null;
    this.dirty = true;
  }

  getBlock(lx, ly, lz) {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_HEIGHT) {
      return BlockType.AIR;
    }
    return this.blocks[lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE];
  }

  setBlock(lx, ly, lz, type) {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_HEIGHT) return;
    this.blocks[lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE] = type;
    this.dirty = true;
  }

  buildMesh(getWorldBlock, material, waterMaterial) {
    let hasSolid = false;
    for (let i = 0; i < this.blocks.length; i++) {
      if (this.blocks[i] !== 0) { hasSolid = true; break; }
    }
    if (!hasSolid) {
      this._disposeMesh();
      this.dirty = false;
      return;
    }

    const wx0 = this.cx * CHUNK_SIZE;
    const wz0 = this.cz * CHUNK_SIZE;

    const sPositions = [];
    const sNormals = [];
    const sUvs = [];
    const sIndices = [];
    let sVc = 0;

    const wPositions = [];
    const wNormals = [];
    const wUvs = [];
    const wIndices = [];
    let wVc = 0;

    for (let ly = 0; ly < CHUNK_HEIGHT; ly++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const blockType = this.getBlock(lx, ly, lz);
          if (blockType === BlockType.AIR) continue;

          const texMapping = BLOCK_TEXTURES[blockType];
          if (!texMapping) continue;

          const isWater = blockType === BlockType.WATER;
          let positions, normals, uvs, indices, vertexCount;
          if (isWater) {
            positions = wPositions; normals = wNormals; uvs = wUvs; indices = wIndices; vertexCount = wVc;
          } else {
            positions = sPositions; normals = sNormals; uvs = sUvs; indices = sIndices; vertexCount = sVc;
          }

          for (const face of FACES) {
            const nx = lx + face.dir[0];
            const ny = ly + face.dir[1];
            const nz = lz + face.dir[2];

            let neighborType;
            if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE && ny >= 0 && ny < CHUNK_HEIGHT) {
              neighborType = this.getBlock(nx, ny, nz);
            } else {
              neighborType = getWorldBlock(wx0 + nx, ny, wz0 + nz);
            }

            if (neighborType !== BlockType.AIR && neighborType !== BlockType.WATER) continue;

            const texIdx = texMapping[face.face];
            const { u0, v0, u1, v1 } = getTexUV(texIdx);

            for (const corner of face.corners) {
              positions.push(lx + corner.pos[0], ly + corner.pos[1], lz + corner.pos[2]);
              normals.push(face.dir[0], face.dir[1], face.dir[2]);
              uvs.push(u0 + corner.uv[0] * (u1 - u0), v0 + corner.uv[1] * (v1 - v0));
            }

            indices.push(
              vertexCount, vertexCount + 1, vertexCount + 2,
              vertexCount, vertexCount + 2, vertexCount + 3
            );
            vertexCount += 4;
          }

          if (isWater) { wVc = vertexCount; } else { sVc = vertexCount; }
        }
      }
    }

    this._disposeMesh();

    if (sPositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(sPositions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(sNormals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
      geo.setIndex(sIndices);
      geo.computeBoundingSphere();
      this.mesh = new THREE.Mesh(geo, material);
      this.mesh.position.set(wx0, 0, wz0);
    }

    if (wPositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(wPositions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(wNormals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(wUvs, 2));
      geo.setIndex(wIndices);
      geo.computeBoundingSphere();
      this.waterMesh = new THREE.Mesh(geo, waterMaterial);
      this.waterMesh.position.set(wx0, 0, wz0);
    }

    this.dirty = false;
  }

  _disposeMesh() {
    if (this.mesh) {
      this.mesh.geometry.dispose();
      if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
      this.mesh = null;
    }
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      if (this.waterMesh.parent) this.waterMesh.parent.remove(this.waterMesh);
      this.waterMesh = null;
    }
  }

  dispose() {
    this._disposeMesh();
  }
}

/* ============================================
   世界类 (World)
   ============================================ */
export class World {
  constructor(scene, seed = 12345) {
    this.scene = scene;
    this.seed = seed;
    this.noise = new SimplexNoise(seed);
    this.treeNoise = new SimplexNoise(seed + 777);
    this.chunks = new Map();
    this.material = null;
    this.pendingChunks = [];
    this.renderDistance = RENDER_DISTANCE;
    // 方块修改记录（存档系统）：key "cx,cz" -> Map<"lx,ly,lz", type>
    this.modChunks = new Map();
  }

  init() {
    const texture = createBlockTexture();
    this.material = new THREE.MeshLambertMaterial({
      map: texture,
      side: THREE.FrontSide,
      transparent: false,
      depthWrite: true,
    });
    this.waterMaterial = new THREE.MeshLambertMaterial({
      map: texture,
      side: THREE.FrontSide,
      transparent: false,
      depthWrite: true,
    });
  }

  chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  getBlock(wx, wy, wz) {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return BlockType.AIR;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(this.chunkKey(cx, cz));
    if (!chunk) return BlockType.AIR;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk.getBlock(lx, wy, lz);
  }

  setBlock(wx, wy, wz, type) {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(this.chunkKey(cx, cz));
    if (!chunk) return;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    chunk.setBlock(lx, wy, lz, type);
    // 记录用户修改（供存档/区块重建恢复）
    this.recordMod(wx, wy, wz, type);

    if (lx === 0) this._markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this._markDirty(cx + 1, cz);
    if (lz === 0) this._markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this._markDirty(cx, cz + 1);
  }

  /* ─────────── 方块修改记录（存档系统） ─────────── */
  /** 记录一次用户方块修改（放置/破坏/家具） */
  recordMod(wx, wy, wz, type) {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const key = this.chunkKey(cx, cz);
    let m = this.modChunks.get(key);
    if (!m) { m = new Map(); this.modChunks.set(key, m); }
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    m.set(`${lx},${wy},${lz}`, type);
  }

  /** 将修改应用到已生成的区块（在 generateChunkData 末尾调用） */
  applyMods(chunk) {
    const m = this.modChunks.get(this.chunkKey(chunk.cx, chunk.cz));
    if (!m) return;
    for (const [k, type] of m) {
      const [lx, ly, lz] = k.split(',').map(Number);
      if (lx >= 0 && lx < CHUNK_SIZE && ly >= 0 && ly < CHUNK_HEIGHT && lz >= 0 && lz < CHUNK_SIZE) {
        chunk.setBlock(lx, ly, lz, type);
      }
    }
  }

  /** 导出修改快照（用于存档序列化） */
  getModsSnapshot() {
    const out = [];
    for (const [ckey, m] of this.modChunks) {
      for (const [innerKey, type] of m) {
        out.push(`${ckey}#${innerKey}#${type}`);
      }
    }
    return out;
  }

  /** 从快照恢复修改（加载存档时调用） */
  restoreMods(snapshot) {
    if (!Array.isArray(snapshot)) return;
    this.modChunks = new Map();
    for (const entry of snapshot) {
      const parts = entry.split('#');
      if (parts.length !== 3) continue;
      const [ckey, innerKey, typeStr] = parts;
      const m = this.modChunks.get(ckey) || new Map();
      m.set(innerKey, Number(typeStr));
      this.modChunks.set(ckey, m);
    }
  }

  _markDirty(cx, cz) {
    const chunk = this.chunks.get(this.chunkKey(cx, cz));
    if (chunk) chunk.dirty = true;
  }

  // ────────────── Coze 文字立墙（XY 平面，面朝南）──────────────
  // 每个字母 9×9 像素位图，立墙：row=Y(上→下), col=X(左→右)
  static LETTERS = {
    C: [[0,1,1,1,1,1,1,1,0],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,1],[0,1,1,1,1,1,1,1,0]],
    o: [[0,1,1,1,1,1,1,1,0],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[1,0,0,0,0,0,0,0,1],[0,1,1,1,1,1,1,1,0]],
    z: [[1,1,1,1,1,1,1,1,1],[0,1,0,0,0,0,0,0,0],[0,0,1,0,0,0,0,0,0],[0,0,0,1,0,0,0,0,0],[0,0,0,0,1,0,0,0,0],[0,0,0,0,0,1,0,0,0],[0,0,0,0,0,0,1,0,0],[0,0,0,0,0,0,0,1,0],[1,1,1,1,1,1,1,1,1]],
    e: [[1,1,1,1,1,1,1,1,1],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,1,1,1,1,1,1,1,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0],[1,1,1,1,1,1,1,1,1]],
  };
  static WORD = ['C','o','z','e'];
  static LETTER_SIZE = 9;
  static GAP = 2;
  static TEXT_GROUND_Y = 18;        // 沙质地面 Y（抬高4层）
  static TEXT_FLAT_RADIUS_X = 22;   // 平地 X 方向半径
  static TEXT_FLAT_RADIUS_Z = 10;   // 平地 Z 方向半径
  static TOTAL_W = 42;              // 9×4 + 2×3
  static TEXT_START_X = -21;        // -floor(42/2)
  static TEXT_BASE_Y = 19;          // 立墙底部 Y（在沙地上，跟随地面抬高）
  static TEXT_WALL_Z = 0;           // 立墙中心 Z
  static TEXT_WALL_DEPTH = 3;       // 立墙厚度

  /** 获取立墙文字方块（XY 平面） */
  _getTextBlock(wx, wy, wz) {
    // 立墙 Z 范围：中心 ± 1（3 格厚）
    const wallMinZ = World.TEXT_WALL_Z - 1;
    const wallMaxZ = World.TEXT_WALL_Z + 1;
    if (wz < wallMinZ || wz > wallMaxZ) return BlockType.AIR;

    // Y 范围：TEXT_BASE_Y ~ TEXT_BASE_Y + 8
    if (wy < World.TEXT_BASE_Y || wy > World.TEXT_BASE_Y + World.LETTER_SIZE - 1) return BlockType.AIR;

    const lx = wx - World.TEXT_START_X;
    const ly = wy - World.TEXT_BASE_Y;
    if (lx < 0 || ly < 0 || ly >= World.LETTER_SIZE) return BlockType.AIR;

    let off = 0;
    for (const ch of World.WORD) {
      if (lx >= off && lx < off + World.LETTER_SIZE) {
        return World.LETTERS[ch][ly][lx - off] ? BlockType.COZE_CYAN : BlockType.AIR;
      }
      off += World.LETTER_SIZE + World.GAP;
    }
    return BlockType.AIR;
  }

  _isInTextZone(cx, cz) {
    const x0 = cx * CHUNK_SIZE, x1 = x0 + 15;
    const z0 = cz * CHUNK_SIZE, z1 = z0 + 15;
    const RX = World.TEXT_FLAT_RADIUS_X;
    const RZ = World.TEXT_FLAT_RADIUS_Z;
    return x1 >= -RX && x0 <= RX && z1 >= -RZ && z0 <= RZ;
  }

  /** 判定坐标所在的 biome 场景 */
  getBiome(wx, wz) {
    const dLake = Math.hypot(wx - BIOME.LAKE_CX, wz - BIOME.LAKE_CZ);
    if (dLake < BIOME.LAKE_R) return 'lake';
    const dDesert = Math.hypot(wx - BIOME.DESERT_CX, wz - BIOME.DESERT_CZ);
    if (dDesert < BIOME.DESERT_R) return 'desert';
    const dForest = Math.hypot(wx - BIOME.FOREST_CX, wz - BIOME.FOREST_CZ);
    if (dForest < BIOME.FOREST_R) return 'forest';
    return 'plains';
  }

  /** biome 中文名（UI 显示用） */
  getBiomeName(wx, wz) {
    const names = { lake: '湖泊', desert: '沙漠', forest: '森林', plains: '草原' };
    return names[this.getBiome(wx, wz)] || '草原';
  }

  /** 各 biome 地形高度（不依赖区块生成，供小地图/水面判定） */
  _heightAt(wx, wz) {
    const biome = this.getBiome(wx, wz);
    const base = this.noise.fbm(wx * 0.02, wz * 0.02, 4, 2.0, 0.5);
    let h;
    if (biome === 'lake') {
      const d = Math.hypot(wx - BIOME.LAKE_CX, wz - BIOME.LAKE_CZ);
      if (d < BIOME.LAKE_DEEP_R) h = 9 + base * 3;             // 深水低洼
      else h = 8 + (d / BIOME.LAKE_R) * 18 + base * 2.5;       // 湖岸渐升
    } else if (biome === 'desert') {
      h = 14 + base * 5;                                       // 平坦沙丘
    } else if (biome === 'forest') {
      h = 12 + base * 22;                                      // 起伏林地
    } else {
      h = 8 + (base + 1) * 0.5 * 32;                           // 草原
    }
    // 大平地：核心区压平到目标高度，过渡带由 smoothstep 平滑（两端导数为 0，无断崖）
    for (const zone of FLAT_ZONES) {
      const d = Math.hypot(wx - zone.cx, wz - zone.cz);
      const w = 1 - smoothstep(zone.R, zone.R + zone.F, d);    // d<=R 时 w=1，d>=R+F 时 w=0
      h = h * (1 - w) + zone.targetY * w;
    }
    return h;
  }

  /** 平地核心区判定（d < R-2，留 2 格外圈给植被成环） */
  isFlatCore(wx, wz) {
    for (const zone of FLAT_ZONES) {
      if (Math.hypot(wx - zone.cx, wz - zone.cz) < zone.R - 2) return true;
    }
    return false;
  }

  /** 平地整体判定（含过渡带，森林平地保持草地体系，避免色环） */
  isFlatArea(wx, wz) {
    for (const zone of FLAT_ZONES) {
      if (Math.hypot(wx - zone.cx, wz - zone.cz) < zone.R + zone.F) return true;
    }
    return false;
  }

  /** 估算表面高度（小地图采样/传送降落用，无需已加载区块） */
  estimateHeight(wx, wz) {
    return Math.max(1, Math.min(CHUNK_HEIGHT - 1, Math.floor(this._heightAt(wx, wz))));
  }

  generateChunkData(chunk) {
    const { cx, cz } = chunk;
    const wx0 = cx * CHUNK_SIZE;
    const wz0 = cz * CHUNK_SIZE;
    const GY = World.TEXT_GROUND_Y;

    // === 文字区域：沙质平地 + 青色立墙 ===
    if (this._isInTextZone(cx, cz)) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = wx0 + lx;
          const wz = wz0 + lz;
          for (let y = 0; y < CHUNK_HEIGHT; y++) {
            let b;
            if (y < GY - 5)              b = BlockType.STONE;
            else if (y < GY)             b = BlockType.DIRT;
            else if (y === GY)           b = BlockType.GRASS;
            else if (y >= World.TEXT_BASE_Y && y <= World.TEXT_BASE_Y + World.LETTER_SIZE - 1) {
              b = this._getTextBlock(wx, y, wz);
            } else                       b = BlockType.AIR;
            chunk.setBlock(lx, y, lz, b);
          }
        }
      }
      this.applyMods(chunk);
      return;
    }

    // === 按 biome 生成地形 ===
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = wx0 + lx;
        const wz = wz0 + lz;
        const biome = this.getBiome(wx, wz);
        const surface = this.estimateHeight(wx, wz);
        const greenFlat = biome === 'forest' && this.isFlatArea(wx, wz);  // 森林平地保持草地体系
        const waterLevel = biome === 'lake' ? SEA_LEVEL : -1;  // 仅湖泊有水面

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          let blockType = BlockType.AIR;

          if (y <= surface) {
            const sandy = !greenFlat && (biome === 'desert' || y < SEA_LEVEL);
            if (y === surface) {
              blockType = sandy ? BlockType.SAND : BlockType.GRASS;
            } else if (y > surface - 4) {
              blockType = sandy ? BlockType.SAND : BlockType.DIRT;
            } else {
              blockType = BlockType.STONE;
            }
          } else if (waterLevel > 0 && y <= waterLevel && surface < waterLevel) {
            // 湖泊水面填充（surface ~ SEA_LEVEL 之间的区域）
            blockType = BlockType.WATER;
          }

          chunk.setBlock(lx, y, lz, blockType);
        }
      }
    }

    // 装饰：沙漠仙人掌，其余场景树木（森林密度更高）
    const biome = this.getBiome(wx0 + 8, wz0 + 8);
    if (biome === 'desert') {
      this._generateCacti(chunk);
    } else {
      this._generateTrees(chunk, biome);
    }

    // 应用玩家修改（放置/破坏/家具）
    this.applyMods(chunk);
  }

  /** 在区块中生成树木（按 biome 调整密度） */
  _generateTrees(chunk, biome) {
    const { cx, cz } = chunk;
    const wx0 = cx * CHUNK_SIZE;
    const wz0 = cz * CHUNK_SIZE;
    const threshold = (biome === 'forest') ? 0.42 : (biome === 'lake' ? 0.85 : 0.75);
    const dense = biome === 'forest';

    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = wx0 + lx;
        const wz = wz0 + lz;
        if (this.isFlatCore(wx, wz)) continue;  // 平地核心区留空，树木在外围成环

        const treeVal = this.treeNoise.noise2D(wx * 0.5, wz * 0.5);
        if (treeVal < threshold) continue;

        let surfaceY = -1;
        for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
          if (chunk.getBlock(lx, y, lz) === BlockType.GRASS) {
            surfaceY = y;
            break;
          }
        }
        if (surfaceY < 0 || surfaceY > CHUNK_HEIGHT - 10) continue;

        // 森林的树更高更茂密
        const trunkHeight = 4 + ((hash(wx, wz) * (dense ? 4 : 3)) | 0);
        for (let ty = 1; ty <= trunkHeight; ty++) {
          chunk.setBlock(lx, surfaceY + ty, lz, BlockType.WOOD);
        }

        const canopyY = surfaceY + trunkHeight;
        const radius = dense ? 3 : 2;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            for (let dz = -radius; dz <= radius; dz++) {
              if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
              const bx = lx + dx;
              const bz = lz + dz;
              if (bx >= 0 && bx < CHUNK_SIZE && bz >= 0 && bz < CHUNK_SIZE) {
                if (chunk.getBlock(bx, canopyY + dy, bz) === BlockType.AIR) {
                  chunk.setBlock(bx, canopyY + dy, bz, BlockType.LEAVES);
                }
              }
            }
          }
        }
        for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
            const bx = lx + dx;
            const bz = lz + dz;
            if (bx >= 0 && bx < CHUNK_SIZE && bz >= 0 && bz < CHUNK_SIZE) {
              if (chunk.getBlock(bx, canopyY + 2, bz) === BlockType.AIR) {
                chunk.setBlock(bx, canopyY + 2, bz, BlockType.LEAVES);
              }
            }
          }
        }
      }
    }
  }

  /** 在沙漠区块生成仙人掌（带侧枝） */
  _generateCacti(chunk) {
    const { cx, cz } = chunk;
    const wx0 = cx * CHUNK_SIZE;
    const wz0 = cz * CHUNK_SIZE;

    for (let lz = 1; lz < CHUNK_SIZE - 1; lz++) {
      for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
        const wx = wx0 + lx;
        const wz = wz0 + lz;
        if (this.isFlatCore(wx, wz)) continue;  // 平地核心区留空，仙人掌在外围成环
        const v = this.treeNoise.noise2D(wx * 0.7 + 31, wz * 0.7 - 17);
        if (v < 0.78) continue;

        let surfaceY = -1;
        for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
          if (chunk.getBlock(lx, y, lz) === BlockType.SAND) {
            surfaceY = y;
            break;
          }
        }
        if (surfaceY < 0 || surfaceY > CHUNK_HEIGHT - 8) continue;

        const h = 2 + ((hash(wx * 3, wz * 3) * 2) | 0);
        for (let ty = 1; ty <= h; ty++) {
          // 高一点仙人掌在第2层左右伸出一格侧枝
          if (ty === 2 && h >= 3) {
            if (lx > 0 && chunk.getBlock(lx - 1, surfaceY + ty, lz) === BlockType.AIR) {
              chunk.setBlock(lx - 1, surfaceY + ty, lz, BlockType.CACTUS);
            }
            if (lx > 1 && chunk.getBlock(lx - 2, surfaceY + ty, lz) === BlockType.AIR) {
              chunk.setBlock(lx - 2, surfaceY + ty, lz, BlockType.CACTUS);
            }
          }
          chunk.setBlock(lx, surfaceY + ty, lz, BlockType.CACTUS);
        }
      }
    }
  }

  update(playerX, playerZ) {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    const neededChunks = new Set();
    const rd = this.renderDistance;
    for (let dx = -rd; dx <= rd; dx++) {
      for (let dz = -rd; dz <= rd; dz++) {
        if (dx * dx + dz * dz > rd * rd) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = this.chunkKey(cx, cz);
        neededChunks.add(key);

        if (!this.chunks.has(key)) {
          this.pendingChunks.push({ cx, cz, key });
        }
      }
    }

    for (const [key, chunk] of this.chunks) {
      if (!neededChunks.has(key)) {
        if (chunk.mesh) this.scene.remove(chunk.mesh);
        if (chunk.waterMesh) this.scene.remove(chunk.waterMesh);
        chunk.dispose();
        this.chunks.delete(key);
      }
    }

    const maxPerFrame = 2;
    let processed = 0;
    while (this.pendingChunks.length > 0 && processed < maxPerFrame) {
      const { cx, cz, key } = this.pendingChunks.shift();
      if (this.chunks.has(key)) continue;

      const chunk = new Chunk(cx, cz);
      this.generateChunkData(chunk);
      chunk.buildMesh((wx, wy, wz) => this.getBlock(wx, wy, wz), this.material, this.waterMaterial);
      this.chunks.set(key, chunk);

      if (chunk.mesh) this.scene.add(chunk.mesh);
      if (chunk.waterMesh) this.scene.add(chunk.waterMesh);
      processed++;
    }

    let rebuilt = 0;
    for (const [, chunk] of this.chunks) {
      if (chunk.dirty && rebuilt < 2) {
        if (chunk.mesh) this.scene.remove(chunk.mesh);
        if (chunk.waterMesh) this.scene.remove(chunk.waterMesh);
        chunk.buildMesh((wx, wy, wz) => this.getBlock(wx, wy, wz), this.material, this.waterMaterial);
        if (chunk.mesh && !chunk.mesh.parent) this.scene.add(chunk.mesh);
        if (chunk.waterMesh && !chunk.waterMesh.parent) this.scene.add(chunk.waterMesh);
        rebuilt++;
      }
    }
  }

  getSurfaceHeight(wx, wz) {
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      if (isSolid(this.getBlock(wx, y, wz))) {
        return y + 1;
      }
    }
    return SEA_LEVEL;
  }

  get pendingCount() {
    return this.pendingChunks.length;
  }
}