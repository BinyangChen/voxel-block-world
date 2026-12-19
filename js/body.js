/**
 * 像素方块世界 - 第一人称身体系统
 * - 双臂挂载到相机：低头/转头都跟随视角，行走时摆动
 * - 右手工具：放置时持所选方块，破坏时持锤子
 * - 躯干+双腿挂载到场景：低头可以看到自己的双脚，转身身体跟随 yaw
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

    // 场景组：躯干+双腿（低头可见）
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

    // 胸部/腹部
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.62, 0.26), lambert(COLOR_SLEEVE)
    );
    torso.position.y = 1.1;
    g.add(torso);

    // 腰带
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.16, 0.28), lambert(COLOR_PANTS)
    );
    belt.position.y = 0.72;
    g.add(belt);

    // 双腿
    const legGeo = new THREE.BoxGeometry(0.18, 0.68, 0.18);
    const legMat = lambert(COLOR_PANTS);
    this.leftLeg = new THREE.Mesh(legGeo, legMat);
    this.leftLeg.position.set(-0.135, 0.3, 0);
    this.rightLeg = new THREE.Mesh(legGeo, legMat);
    this.rightLeg.position.set(0.135, 0.3, 0);
    // 腿 pivot 在胯部：旋转中心上移到腿根部
    this.leftLeg.geometry.translate(0, 0.34, 0);
    this.rightLeg.geometry.translate(0, 0.34, 0);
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

    const armGeo = new THREE.BoxGeometry(0.15, 0.42, 0.15);
    const armMat = lambert(COLOR_SLEEVE);
    const handGeo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    const handMat = lambert(COLOR_SKIN);

    // 左臂
    this.leftArm = new THREE.Mesh(armGeo, armMat);
    this.leftArm.position.set(-0.32, -0.32, -0.05);
    g.add(this.leftArm);
    const lHand = new THREE.Mesh(handGeo, handMat);
    lHand.position.set(0, -0.27, 0);
    this.leftArm.add(lHand);

    // 右臂（持有工具）
    this.rightArm = new THREE.Mesh(armGeo, armMat);
    this.rightArm.position.set(0.32, -0.32, -0.05);
    g.add(this.rightArm);
    const rHand = new THREE.Mesh(handGeo, handMat);
    rHand.position.set(0, -0.27, 0);
    this.rightArm.add(rHand);

    // 工具挂载点（右臂末端）
    this.toolAnchor = new THREE.Group();
    this.toolAnchor.position.set(0, -0.36, 0);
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