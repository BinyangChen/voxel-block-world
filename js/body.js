/**
 * 像素方块世界 - 第一人称身体系统
 * - 双臂挂载到相机：低头/转头都跟随视角，行走时摆动
 * - 右手工具：放置时持所选方块，破坏时持锤子
 * - 腰带+双腿挂载到场景：低头只看到胯部/裤腿/鞋子，转身身体跟随 yaw
 *   （第一人称不应看到自己的胸口，故不渲染胸部方板）
 */

import * as THREE from 'three';
import { BlockType, getBlockColor } from './voxel.js?v=7';

const COLOR_SLEEVE = 0x3e87c8;   // 袖子（蓝色）
const COLOR_SKIN = 0xf0c8a0;     // 肤色
const COLOR_PANTS = 0x2d4a66;    // 裤子（深蓝）
const COLOR_SHOE = 0x4a3226;     // 鞋子（深棕）
const COLOR_TOOL_WOOD = 0x8d6e63; // 锤柄（木色）
const COLOR_TOOL_STONE = 0x9e9e9e; // 锤头（石色）

export class PlayerBody {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {object} player 提供 position/yaw/keys 等
   * @param {THREE.Scene} scene
   */
  constructor(camera, player, scene) {
    this.camera = camera;
    this.player = player;
    this.scene = scene;

    this.mode = 'build'; // 'build' | 'break'
    this.buildBlock = BlockType.GRASS;

    this.walkPhase = 0;
    this.wasMoving = false;

    // 场景组：腰带+双腿+鞋子（低头可见）
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.visible = true;
    scene.add(this.torsoGroup);

    // 相机组：双臂+工具（跟随视角）
    this.armGroup = new THREE.Group();
    camera.add(this.armGroup);

    this._buildTorso();
    this._buildArms();
    this._buildTool();
    this._updateArmPose(0);
  }

  /* ─── 躯干 + 双腿（低身视角） ─── */
  _buildTorso() {
    const g = this.torsoGroup;
    const lambert = (color) => new THREE.MeshLambertMaterial({ color });

    // 注意：第一人称平视/低头都不应看到自己的胸口。
    // 原实现在 y=1.1 放了一块 0.55×0.62×0.26 的蓝色胸部方板，
    // 俯视时正对镜头，看起来就是"一块突兀的蓝色面板"。直接移除。

    // 腰带（胯部）——低头时只露出一小条深色裤腰，而非蓝色方板
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.16, 0.28), lambert(COLOR_PANTS)
    );
    belt.position.y = 0.9;
    g.add(belt);

    // 双腿：pivot 在胯部（腿的顶端），摆动时绕胯旋转。
    // 关键修复：两条腿共用同一份 geometry，旧代码对每条腿各 translate 一次，
    // 实际把共享 geometry 平移了两次，导致裤腿浮在 y∈[0.64,1.32]、
    // 与鞋子(y≤0.09)之间出现 0.55 的空隙。这里只 translate 一次。
    const legGeo = new THREE.BoxGeometry(0.18, 0.8, 0.18);
    legGeo.translate(0, -0.4, 0); // 顶点区间 [-0.8, 0]，原点落在腿根
    const legMat = lambert(COLOR_PANTS);
    this.leftLeg = new THREE.Mesh(legGeo, legMat);
    this.leftLeg.position.set(-0.135, 0.89, 0);
    this.rightLeg = new THREE.Mesh(legGeo, legMat);
    this.rightLeg.position.set(0.135, 0.89, 0);
    g.add(this.leftLeg);
    g.add(this.rightLeg);

    // 鞋子
    const shoeGeo = new THREE.BoxGeometry(0.2, 0.09, 0.3);
    const shoeMat = lambert(COLOR_SHOE);
    const ls = new THREE.Mesh(shoeGeo, shoeMat);
    ls.position.set(-0.135, 0.045, 0.03);
    const rs = new THREE.Mesh(shoeGeo, shoeMat);
    rs.position.set(0.135, 0.045, 0.03);
    g.add(ls);
    g.add(rs);
  }

  /* ─── 双臂（挂相机） ─── */
  _buildArms() {
    const g = this.armGroup;
    const lambert = (color) => new THREE.MeshLambertMaterial({ color });

    // 关键修复：旧代码手臂 z=-0.05，位于相机 near=0.1 之内，被近裁剪面直接切掉，
    // 所以手永远看不到。视模型统一前移到 z=-0.6（> near，且仍在 15~130 FOV 下大致可见）。
    const VIEW_Z = -0.6;
    const armGeo = new THREE.BoxGeometry(0.14, 0.28, 0.14);
    const armMat = lambert(COLOR_SLEEVE);
    const handGeo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    const handMat = lambert(COLOR_SKIN);

    // 左臂：屏幕下方偏左；x=±0.23 兼顾桌面宽屏与移动端竖屏（竖屏 FOV=90 时手部仍在框内）
    this.leftArm = new THREE.Mesh(armGeo, armMat);
    this.leftArm.position.set(-0.23, -0.13, VIEW_Z);
    g.add(this.leftArm);
    const lHand = new THREE.Mesh(handGeo, handMat);
    lHand.position.set(0, -0.15, 0);
    this.leftArm.add(lHand);

    // 右臂（持有工具）
    this.rightArm = new THREE.Mesh(armGeo, armMat);
    this.rightArm.position.set(0.23, -0.13, VIEW_Z);
    g.add(this.rightArm);
    const rHand = new THREE.Mesh(handGeo, handMat);
    rHand.position.set(0, -0.15, 0);
    this.rightArm.add(rHand);

    // 工具挂载点（右臂末端，位于手的正下方）
    this.toolAnchor = new THREE.Group();
    this.toolAnchor.position.set(0, -0.19, 0);
    this.rightArm.add(this.toolAnchor);
  }

  /* ─── 手持工具 ─── */
  setMode(mode) {
    this.mode = (mode === 'break') ? 'break' : 'build';
    this._buildTool();
  }

  /** 设置放置模式手持的方块类型 */
  setBuildBlock(type) {
    this.buildBlock = type;
    if (this.mode === 'build') this._buildTool();
  }

  _buildTool() {
    // 清空旧工具
    while (this.toolAnchor.children.length) {
      const c = this.toolAnchor.children[0];
      this.toolAnchor.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }

    if (this.mode === 'break') {
      // 锤子：木柄 + 石锤头
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.34, 0.05),
        new THREE.MeshLambertMaterial({ color: COLOR_TOOL_WOOD })
      );
      handle.position.y = 0.08;
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.1, 0.1),
        new THREE.MeshLambertMaterial({ color: COLOR_TOOL_STONE })
      );
      head.position.y = 0.22;
      this.toolAnchor.add(handle);
      this.toolAnchor.add(head);
    } else {
      // 手中方块（使用所选方块主色）
      const color = getBlockColor(this.buildBlock);
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.2, 0.2),
        new THREE.MeshLambertMaterial({ color })
      );
      cube.position.y = -0.02;
      // 白色边框线框，突出方块轮廓
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(cube.geometry),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
      );
      cube.add(edges);
      this.toolAnchor.add(cube);
    }
  }

  /* ─── 每帧更新 ─── */
  /**
   * @param {number} dt 帧间隔
   * @param {boolean} moving 是否在移动
   * @param {number} speedRatio 移动速度比例 0~1
   */
  update(dt, moving, speedRatio = 1) {
    const p = this.player;

    // 躯干/腿跟随玩家位置与朝向
    this.torsoGroup.position.set(p.position.x, p.position.y, p.position.z);
    this.torsoGroup.rotation.y = p.yaw;

    // 行走周期
    const isMoving = moving && speedRatio > 0.05;
    if (isMoving) {
      this.walkPhase += dt * (7 + 6 * speedRatio);
    } else {
      // 缓慢恢复默认姿势
      this.walkPhase *= 1 - Math.min(1, dt * 6);
    }

    const swing = Math.sin(this.walkPhase);
    const swingAmount = isMoving ? (0.35 + 0.3 * speedRatio) : 0;

    // 腿摆动（左右反向）
    if (this.leftLeg) this.leftLeg.rotation.x = swing * swingAmount;
    if (this.rightLeg) this.rightLeg.rotation.x = -swing * swingAmount;

    // 手臂摆动（与腿反向，右手拿工具摆动幅度略小）
    this._updateArmPose(swing * swingAmount);

    this.wasMoving = isMoving;
  }

  _updateArmPose(swing) {
    if (!this.leftArm) return;
    const idleL = -0.18;
    const idleR = -0.14;
    this.leftArm.rotation.x = idleL + swing * 0.9;
    this.rightArm.rotation.x = idleR - swing * 0.55;
    // 轻微内收更自然
    this.leftArm.rotation.z = 0.04;
    this.rightArm.rotation.z = -0.04;
  }
}