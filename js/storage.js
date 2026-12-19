/**
 * 像素方块世界 - 存档系统
 * - localStorage 持久化：玩家状态 + 方块修改 + 天气 + 背包
 * - 退出前自动保存（beforeunload）+ 定期自动保存
 * - 存档/读档/清除/检测
 */

const SAVE_KEY = 'voxel_block_world_v1';

export class SaveManager {
  /** @param {object} deps { world, player } */
  constructor(world, player) {
    this.world = world;
    this.player = player;
    this.gameRef = null; // 由 Game 注入，读取天气/背包
    this.lastSaveAt = 0;
  }

  setGame(game) {
    this.gameRef = game;
  }

  /** 采集当前全部可存档状态 */
  capture() {
    const g = this.gameRef;
    return {
      version: 1,
      savedAt: Date.now(),
      player: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        selectedSlot: g ? g.selectedSlot : 0,
      },
      weather: g && g.weather ? g.weather.getState() : null,
      mods: this.world.getModsSnapshot(),
      inventory: g && g.inventory ? g.inventory.getState() : null,
    };
  }

  /** 写入存档 */
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.capture()));
      this.lastSaveAt = Date.now();
      return true;
    } catch (e) {
      console.warn('[存档] 保存失败:', e);
      return false;
    }
  }

  /** 读取存档 */
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn('[存档] 读取失败:', e);
      return null;
    }
  }

  hasSave() {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch (e) {
      return false;
    }
  }

  /** 将存档恢复到世界/玩家（由 Game 调用） */
  applySave(data) {
    if (!data) return false;
    if (data.player) {
      const p = data.player;
      this.player.position.set(p.x, p.y, p.z);
      if (typeof p.yaw === 'number') this.player.yaw = p.yaw;
      if (typeof p.pitch === 'number') this.player.pitch = p.pitch;
      if (this.gameRef && typeof p.selectedSlot === 'number' && this.gameRef.player) {
        this.gameRef.player.selectedBlock = this.gameRef.blockTypes[p.selectedSlot] || this.gameRef.player.selectedBlock;
      }
    }
    if (Array.isArray(data.mods)) {
      this.world.restoreMods(data.mods);
    }
    return true;
  }

  clear() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* ignore */ }
  }
}

/** 绑定退出前自动保存 */
export function bindAutoSave(saveMgr, { intervalMs = 30000, onTick } = {}) {
  const doSave = () => {
    const ok = saveMgr.save();
    if (typeof onTick === 'function') onTick(ok, '自动');
  };
  window.addEventListener('beforeunload', doSave);
  const timer = setInterval(doSave, intervalMs);
  return () => {
    window.removeEventListener('beforeunload', doSave);
    clearInterval(timer);
  };
}