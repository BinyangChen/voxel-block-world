/**
 * 像素方块世界 - 天气系统
 * - 昼夜循环：现实30分钟 = 游戏一天（光照/天空/雾动态变化）
 * - 天气状态机：晴天/下雨/雷暴/下雪，每30分钟按权重随机切换
 * - 粒子效果：雨丝（LineSegments）与雪花（Points）跟随玩家
 * - 闪电效果：雷暴天气下随机闪光
 */

import * as THREE from 'three';

export const WEATHERS = {
  SUNNY: 'sunny',
  RAIN: 'rain',
  THUNDER: 'thunder',
  SNOW: 'snow',
};

export const WEATHER_NAMES = {
  [WEATHERS.SUNNY]: '晴天',
  [WEATHERS.RAIN]: '下雨',
  [WEATHERS.THUNDER]: '雷暴',
  [WEATHERS.SNOW]: '下雪',
};

// 天气切换权重：[晴, 雨, 雷暴, 雪]
const WEATHER_LIST = [WEATHERS.SUNNY, WEATHERS.RAIN, WEATHERS.THUNDER, WEATHERS.SNOW];
const WEATHER_WEIGHTS = [5, 3, 1.5, 1.5];

/** 按权重随机选择天气（避开当前天气） */
function pickWeather(current) {
  let total = 0;
  const weights = WEATHER_LIST.map((w, i) => w === current ? 0 : WEATHER_WEIGHTS[i]);
  weights.forEach((w) => (total += w));
  let r = Math.random() * total;
  for (let i = 0; i < WEATHER_LIST.length; i++) {
    r -= weights[i];
    if (r <= 0) return WEATHER_LIST[i];
  }
  return WEATHERS.SUNNY;
}

/** 根据游戏时间(0~1)计算天空颜色 */
function skyColorAt(t) {
  const c = new THREE.Color();
  // 关键颜色节点：黎明(0) -> 白天(0.12~0.45) -> 黄昏(0.5) -> 黑夜(0.55~0.95) -> 拂晓(1)
  if (t < 0.045) {
    c.set(0x0d1330).lerp(new THREE.Color(0x8a5a3b), t / 0.045);
  } else if (t < 0.09) {
    c.set(0x8a5a3b).lerp(new THREE.Color(0x87ceeb), (t - 0.045) / 0.045);
  } else if (t < 0.45) {
    c.set(0x87ceeb);
    const bright = 1 - Math.abs(t - 0.27) * 1.2; // 正午最亮
    c.offsetHSL(0, 0, (Math.max(0, bright) - 1) * 0.03);
  } else if (t < 0.5) {
    c.set(0x87ceeb).lerp(new THREE.Color(0xd97b3f), (t - 0.45) / 0.055);
  } else if (t < 0.55) {
    c.set(0xd97b3f).lerp(new THREE.Color(0x0d1330), (t - 0.5) / 0.05);
  } else if (t < 0.95) {
    c.set(0x0d1330);
    // 午夜微亮
    const depth = 1 - Math.abs(t - 0.75) / 0.2;
    c.offsetHSL(0, 0, Math.max(0, depth) * 0.015);
  } else {
    c.set(0x0d1330).lerp(new THREE.Color(0x8a5a3b), (t - 0.95) / 0.05);
  }
  return c;
}

export class WeatherSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.DirectionalLight} sunLight 方向光（太阳/月光）
   * @param {THREE.AmbientLight} ambientLight 环境光
   * @param {THREE.HemisphereLight} hemiLight 半球光
   * @param {THREE.Fog} fog 场景雾
   * @param {object} opts { isMobile:boolean }
   */
  constructor(scene, sunLight, ambientLight, hemiLight, fog, opts = {}) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.ambientLight = ambientLight;
    this.hemiLight = hemiLight;
    this.fog = fog;
    this.isMobile = !!opts.isMobile;

    // 游戏时间 0~1（0=清晨 0.25=正午 0.5=黄昏 0.75=午夜）
    this.timeOfDay = 0.28;
    this.dayDuration = 30 * 60; // 现实30秒→游戏一天? 否：30分钟=游戏一天

    // 天气状态
    this.weather = WEATHERS.SUNNY;
    this.weatherTimer = 0;
    this.weatherDuration = 30 * 60; // 每种天气持续30分钟

    // 粒子系统
    this.rain = null;
    this.snow = null;
    this.rainDeltas = []; // 雨丝相对相机的 x/z 偏移
    this.snowDeltas = [];
    this.snowTime = 0;

    // 闪电
    this.lightningTimer = 5;
    this.flashTimer = 0;
    this.baseSunIntensity = sunLight ? sunLight.intensity : 0.9;
    this.baseAmbientIntensity = ambientLight ? ambientLight.intensity : 0.7;

    // 保存初始雾距并同步
    this.fogNear0 = fog ? fog.near : 20;
    this.fogFar0 = fog ? fog.far : 80;

    this._initParticles();
    this._apply();
  }

  /* ─────────── 粒子初始化 ─────────── */
  _initParticles() {
    // 雨丝
    const rainCount = this.isMobile ? 160 : 600;
    {
      const geom = new THREE.BufferGeometry();
      const pos = new Float32Array(rainCount * 2 * 3);
      this.rainDeltas = [];
      for (let i = 0; i < rainCount; i++) {
        const dx = (Math.random() - 0.5) * 46;
        const dz = (Math.random() - 0.5) * 46;
        const y = Math.random() * 28 - 14;
        this.rainDeltas.push([dx, dz]);
        pos[i * 6] = dx; pos[i * 6 + 1] = y; pos[i * 6 + 2] = dz;
        pos[i * 6 + 3] = dx; pos[i * 6 + 4] = y - 0.38; pos[i * 6 + 5] = dz;
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0x7fb0e0, transparent: true, opacity: 0.65,
      });
      this.rain = new THREE.LineSegments(geom, mat);
      this.rain.frustumCulled = false;
      this.rain.visible = false;
      this.rainCount = rainCount;
      this.scene.add(this.rain);
    }

    // 雪花
    const snowCount = this.isMobile ? 120 : 400;
    {
      const geom = new THREE.BufferGeometry();
      const pos = new Float32Array(snowCount * 3);
      this.snowDeltas = [];
      for (let i = 0; i < snowCount; i++) {
        const dx = (Math.random() - 0.5) * 46;
        const dz = (Math.random() - 0.5) * 46;
        const y = Math.random() * 28 - 14;
        this.snowDeltas.push([dx, dz, Math.random() * Math.PI * 2]);
        pos[i * 3] = dx; pos[i * 3 + 1] = y; pos[i * 3 + 2] = dz;
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xffffff, size: this.isMobile ? 0.12 : 0.16,
        transparent: true, opacity: 0.95, depthWrite: false,
        sizeAttenuation: true,
      });
      this.snow = new THREE.Points(geom, mat);
      this.snow.frustumCulled = false;
      this.snow.visible = false;
      this.snowCount = snowCount;
      this.scene.add(this.snow);
    }
  }

  /* ─────────── 暴露接口（存档/恢复用） ─────────── */
  getState() {
    return { weather: this.weather, weatherTimer: this.weatherTimer, timeOfDay: this.timeOfDay };
  }
  setWeather(w) {
    if (WEATHER_LIST.includes(w)) {
      this.weather = w;
      this.weatherTimer = 0;
      this._apply();
    }
  }
  setTimeOfDay(t) {
    this.timeOfDay = ((t % 1) + 1) % 1;
    this._apply();
  }

  /** 天气中文名 */
  getWeatherName() {
    return WEATHER_NAMES[this.weather] || '晴天';
  }

  /* ─────────── 主更新 ─────────── */
  /**
   * @param {number} dt 帧间隔(秒)
   * @param {THREE.Vector3} camPos 相机世界坐标（粒子跟随）
   */
  update(dt, camPos) {
    // 天气计时
    this.weatherTimer += dt;
    if (this.weatherTimer >= this.weatherDuration) {
      this.weatherTimer = 0;
      this.weather = pickWeather(this.weather);
    }

    // 昼夜推进
    this.timeOfDay = (this.timeOfDay + dt / this.dayDuration) % 1;

    this._updateSkyAndLight(dt);
    this._updateParticles(dt, camPos);
    this._updateLightning(dt);
  }

  _updateSkyAndLight() {
    const t = this.timeOfDay;

    // 天空颜色
    const sky = skyColorAt(t);
    // 天气灰度化
    const dim = this.weather === WEATHERS.SUNNY ? 1
      : this.weather === WEATHERS.RAIN ? 0.5
      : this.weather === WEATHERS.THUNDER ? 0.32
      : 0.6; // snow
    const mixSky = sky.clone().lerp(new THREE.Color(0x808080), 1 - dim);
    if (this.scene.background) this.scene.background.copy(mixSky);

    // 雾效：颜色跟随天空，雨雪天气压低雾距
    if (this.fog) {
      this.fog.color.copy(mixSky);
      const nearScale = (this.weather === WEATHERS.SUNNY ? 1 : 0.72);
      const farScale = (this.weather === WEATHERS.SUNNY ? 1 : 0.8);
      this.fog.near = this.fogNear0 * nearScale;
      this.fog.far = this.fogFar0 * farScale;
    }

    // 太阳高度（0.25 正午最高）
    const solar = Math.cos((t - 0.25) * Math.PI * 2); // 1正午 / -1午夜
    const dayFactor = THREE.MathUtils.clamp(solar * 1.15 + 0.15, 0.02, 1);

    // 方向光（白天=太阳，夜晚=月光）
    if (this.sunLight) {
      const base = this.baseSunIntensity * dim;
      const intensity = base * (0.12 + 0.88 * dayFactor);
      this.sunLight.intensity = intensity;
      // 白昼暖白 / 夜晚冷蓝
      const colorMix = THREE.MathUtils.clamp(solar, -0.2, 0.55);
      this.sunLight.color.setRGB(
        1, 0.95 * (0.55 + 0.45 * colorMix), 0.85 * (0.4 + 0.6 * colorMix)
      );
      // 太阳/月亮位置（随太阳高度旋转）
      this.sunLight.position.set(
        60 * Math.cos((t - 0.25) * Math.PI * 2),
        90 * Math.sin((t - 0.25) * Math.PI * 2) + 8,
        30
      );
    }

    // 环境光
    if (this.ambientLight) {
      this.ambientLight.intensity =
        Math.max(0.06, this.baseAmbientIntensity * (0.08 + 0.92 * dayFactor) * (0.35 + 0.65 * dim));
    }

    // 半球光
    if (this.hemiLight) {
      this.hemiLight.intensity = 0.1 + 0.3 * dayFactor * dim;
      this.hemiLight.color.setHex(0xbfd8ff);
      this.hemiLight.groundColor.setHex(0x4a5a33);
    }
  }

  _updateParticles(dt, camPos) {
    if (!camPos) return; // 非运行状态（无相机）时跳过粒子更新
    const camX = camPos.x, camY = camPos.y, camZ = camPos.z;
    const isRain = this.weather === WEATHERS.RAIN || this.weather === WEATHERS.THUNDER;
    const isSnow = this.weather === WEATHERS.SNOW;

    if (this.rain) {
      this.rain.visible = isRain;
      if (isRain) {
        const arr = this.rain.geometry.attributes.position.array;
        for (let i = 0; i < this.rainCount; i++) {
          const [dx, dz] = this.rainDeltas[i];
          let y1 = arr[i * 6 + 1] - 30 * dt;
          if (y1 < camY - 16) y1 = camY + 16;
          const y2 = y1 - 0.38;
          arr[i * 6] = camX + dx; arr[i * 6 + 1] = y1; arr[i * 6 + 2] = camZ + dz;
          arr[i * 6 + 3] = camX + dx; arr[i * 6 + 4] = y2; arr[i * 6 + 5] = camZ + dz;
        }
        this.rain.geometry.attributes.position.needsUpdate = true;
      }
    }

    if (this.snow) {
      this.snow.visible = isSnow;
      if (isSnow) {
        this.snowTime += dt;
        const arr = this.snow.geometry.attributes.position.array;
        for (let i = 0; i < this.snowCount; i++) {
          const [dx, dz, phase] = this.snowDeltas[i];
          let y = arr[i * 3 + 1] - 3.2 * dt;
          if (y < camY - 16) y = camY + 16;
          const driftX = Math.sin(this.snowTime * 0.8 + phase) * 0.6;
          const driftZ = Math.cos(this.snowTime * 0.6 + phase) * 0.6;
          arr[i * 3] = camX + dx + driftX;
          arr[i * 3 + 1] = y;
          arr[i * 3 + 2] = camZ + dz + driftZ;
        }
        this.snow.geometry.attributes.position.needsUpdate = true;
      }
    }
  }

  _updateLightning(dt) {
    if (this.weather !== WEATHERS.THUNDER) {
      // 恢复常规光照（由 _updateSkyAndLight 处理）
      return;
    }

    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.flashTimer = 0.16;
      this.lightningTimer = 4 + Math.random() * 10;
    }

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const p = Math.max(0, this.flashTimer / 0.16);
      const boost = 1 + p * 8;
      if (this.ambientLight) this.ambientLight.intensity = Math.min(4, this.ambientLight.intensity * (1 + p * 6));
      if (this.sunLight) {
        this.sunLight.intensity = Math.min(5, this.sunLight.intensity + p * 4);
        this.sunLight.color.setRGB(1, 1, 1);
      }
      if (this.hemiLight) this.hemiLight.intensity = Math.min(2, this.hemiLight.intensity + p * 2);
    }
  }

  /** 立即应用当前状态（构造/恢复后调用） */
  _apply() {
    this._updateSkyAndLight();
  }
}