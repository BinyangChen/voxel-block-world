/**
 * 像素方块世界 - 小地图与场景导航
 * - 右上角 Canvas 俯视地形图（采样 noise + biome，无需加载区块）
 * - 湖泊/沙漠/森林场景标记，点击传送导航
 * - 玩家位置与朝向显示
 */

import { BIOME, SEA_LEVEL, BlockType } from './voxel.js?v=7';

// 可导航的场景中心
export const SCENE_POINTS = [
  { name: '湖泊', cx: BIOME.LAKE_CX, cz: BIOME.LAKE_CZ, color: '#3aa0ff', icon: '湖' },
  { name: '沙漠', cx: BIOME.DESERT_CX, cz: BIOME.DESERT_CZ, color: '#e0c060', icon: '漠' },
  { name: '森林', cx: BIOME.FOREST_CX, cz: BIOME.FOREST_CZ, color: '#2e7d32', icon: '森' },
];

export class Minimap {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} world World 实例
   * @param {object} opts { pixelSize, onTeleport }
   */
  constructor(canvas, world, opts = {}) {
    this.canvas = canvas;
    this.world = world;
    this.ctx = canvas.getContext('2d');
    this.pixelSize = opts.pixelSize || 138;   // 内部采样分辨率（一像素=一格）
    this.onTeleport = opts.onTeleport || null;

    this.showing = true;
    this.lastDraw = 0;
    this.dirty = true;

    // 玩家状态缓存
    this.px = 0;
    this.pz = 0;
    this.pYaw = 0;

    canvas.width = this.pixelSize;
    canvas.height = this.pixelSize;
    this._bindClick();
  }

  toggle() {
    this.showing = !this.showing;
    this.canvas.style.display = this.showing ? 'block' : 'none';
  }

  setTeleportFn(fn) {
    this.onTeleport = fn;
  }

  /** 每帧更新（内部限频绘制） */
  update(playerX, playerZ, playerYaw, now) {
    this.px = playerX;
    this.pz = playerZ;
    this.pYaw = playerYaw || 0;
    // 0.25s 重绘一次即可（地形静止、玩家平滑移动）
    if (now - this.lastDraw > 250 || this.dirty) {
      this.lastDraw = now;
      this.dirty = false;
      this._draw();
    }
  }

  /* ─── 地形采样绘制 ─── */
  _draw() {
    const ctx = this.ctx;
    const S = this.pixelSize;
    const half = S / 2;

    // 半透明底
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(8,16,28,0.35)';
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, 10);
    ctx.fill();

    const wx0 = Math.floor(this.px - half);
    const wz0 = Math.floor(this.pz - half);

    // 逐格采样地形
    const img = ctx.createImageData(S, S);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const wx = wx0 + px;
        const wz = wz0 + py;
        const biome = this.world.getBiome(wx, wz);
        const h = this.world.estimateHeight(wx, wz);
        const idx = (py * S + px) * 4;

        // 基础颜色
        let r = 80, g = 150, b = 80;
        if (biome === 'lake') {
          r = 60; g = 110 + Math.min(60, h * 2); b = 215;
          if (h >= SEA_LEVEL) { r = 205; g = 175; b = 130; } // 湖岸沙色
        } else if (biome === 'desert') {
          r = 225; g = 195; b = 110;
        } else if (biome === 'forest') {
          r = 45; g = 110; b = 45;
        } else {
          // 草原：高度越高草越深
          r = 70 - Math.min(20, (h - 10) * 1.2);
          g = 150 - Math.min(30, (h - 10) * 1.5);
          b = 75;
        }
        // 轻微棋盘噪点增强像素感
        if ((px + py) % 7 === 0) {
          r *= 0.92; g *= 0.92; b *= 0.92;
        }
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 235;
      }
    }
    ctx.putImageData(img, 0, 0);

    // 场景标记（固定点）
    for (const sp of SCENE_POINTS) {
      const dx = sp.cx - this.px;
      const dz = sp.cz - this.pz;
      const mx = half + dx;
      const my = half + dz;
      // 在视野内才画标记，否则在边缘画小箭头指示方向
      if (mx >= 6 && mx <= S - 6 && my >= 6 && my <= S - 6) {
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sp.icon, mx, my + 2.5);
      } else {
        // 边缘方向指示
        const ang = Math.atan2(dz, dx);
        const ex = Math.max(8, Math.min(S - 8, half + Math.cos(ang) * (half - 8)));
        const ey = Math.max(8, Math.min(S - 8, half + Math.sin(ang) * (half - 8)));
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 玩家三角（center 朝 yaw）
    const cxPx = half;
    const cyPx = half;
    ctx.save();
    ctx.translate(cxPx, cyPx);
    ctx.rotate(this.pYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 边框
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, S, S, 10);
    ctx.stroke();
  }

  /* ─── 点击传送 ─── */
  _bindClick() {
    this.canvas.addEventListener('pointerup', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const S = this.pixelSize;
      const half = S / 2;

      // 命中场景标记
      for (const sp of SCENE_POINTS) {
        const mx = half + (sp.cx - this.px);
        const my = half + (sp.cz - this.pz);
        if (mx >= 6 && mx <= S - 6 && my >= 6 && my <= S - 6) {
          if (Math.hypot(x - mx, y - my) <= 8) {
            e.stopPropagation();
            if (this.onTeleport) this.onTeleport(sp);
            return;
          }
        }
      }
      // 点击地图任意处：传送至点击位置（可选，简单实现不开启，避免误触）
    });
  }
}

export { BIOME };