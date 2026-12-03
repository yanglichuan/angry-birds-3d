# Feather Fury 3D（愤怒的小鸟 3D）

基于 **Three.js + Rapier3D (WASM) + TypeScript + Vite** 构建的 3D 物理弹弓攻城小游戏，全程遵循 [`threejs-game-skills`](https://github.com/majidmanzarpour/threejs-game-skills) 的 10 技能分阶段游戏交付标准（设计简报 → 物理循环与手感 → 3D PBR 美术与合批优化 → 五拍招牌特效与音效 → 响应式 UI → 真浏览器硬件 GPU 像素验收与 10 项评分卡）。

---

## 实机截图

### 瞄准与实时抛物线（Desktop）
![Gameplay Aiming](docs/screenshots/gameplay-aiming.png)

### 五拍招牌爆炸与浮空加分（Explosion VFX）
![Explosion VFX](docs/screenshots/explosion-vfx.png)

### 标题界面与过关结算
| 标题与选关界面 | 过关星级结算 |
| :---: | :---: |
| ![Title Screen](docs/screenshots/title.png) | ![Victory Screen](docs/screenshots/victory.png) |

### 移动端自适应布局（390×844）
<p align="center">
  <img src="docs/screenshots/mobile.png" alt="Mobile Portrait View" width="300" />
</p>

---

## 核心特色

- **真实刚体物理（Rapier3D WASM）**：固定 `60Hz` 物理步长与防抖动时间累加器；锁定游戏平面 Z 轴位移与 X/Y 旋转确保叠塔稳定，所有发射小鸟开启 **CCD（连续碰撞检测）** 防止高速穿模。
- **4 种特色小鸟 + 空中主动技能**：
  - **Red（怒红鸟）**：均衡冲击，空中触发 **Battle Cry（战吼冲击波）** 推开周围建筑与绿猪。
  - **Chuck（冲刺黄鸟）**：三角流线造型，空中触发 **Turbo Dash（极速冲刺）** 击穿木质结构并附带 FOV 冲击感。
  - **Blues（分身蓝鸟）**：空中触发 **Triple Split（三连分身）**，专克冰玻璃建筑。
  - **Bomb（爆裂黑鸟）**：重型爆破，空中触发或落地引信倒计时后执行 **五拍招牌爆破**，专克石块堡垒。
- **4 种建筑材质与 3 种目标猪**：
  - **玻璃 / 木材 / 石块 / TNT 炸药箱**：各自拥有独立的生命值、密度、摩擦与受击裂纹贴图状态；TNT 受击触发连锁五拍爆炸。
  - **普通猪 / 头盔猪 / 皇冠猪王**：多部件 3D 建模，受伤变色反馈，击败时绿色烟雾消散并弹出世界坐标投影加分。
- **3 个递进手工关卡**：
  1. **Sunlit Outpost（阳光哨所）** — 木材与玻璃拱门 + 中央 TNT 连锁教学关。
  2. **Twin Watchtowers（双子哨塔）** — 石木双塔与玻璃天桥 + 头盔猪与双 TNT。
  3. **King Pig's Citadel（猪王堡垒）** — 多层石砌要塞与皇冠猪王决战。
- **五拍招牌特效与手感系统**：
  - **5-Beat 爆炸节奏**：蓄力内吸火花 → 地面/平面预警范围环 → 75ms Hitstop 顿帧 + 光爆 + 定向冲击弧 → 火焰与黑烟对比扩散 + 3D 碎片弹跳 → 焦痕衰减与上升余烟。
  - **Game Feel**：Trauma² 震屏、FOV 冲击、挤压拉伸（Squash & Stretch）、命中顿帧时 Web Audio 自动压低混音（Ducking）与确定性音高微调。
- **纯程序化 3D 美术与渲染优化**：
  - 零外部付费 API 依赖：程序化 PBR `CanvasTexture`（木纹、冰玻璃、石砖、TNT、草地、泥土剖面、树皮）、渐变天空球 Shader、`RoomEnvironment` IBL 与 2048px 软阴影。
  - 场景围栏、松树、野花与石块全面采用 `THREE.InstancedMesh` 合批，桌面 Draw Calls 降低 42%（`525 → 305`），移动端渲染预算完全达标（`budget=ok`）。

---

## 操作说明

| 操作 | 桌面端 | 移动端 / 触屏 |
| --- | --- | --- |
| 瞄准与发射 | 鼠标按住弹弓向后拖拽，松开释放 | 手指按住弹弓向后拖拽，松手发射 |
| 触发空中技能 | 飞行中点击画布 / 按 `Space` / 点击底部技能按钮 | 飞行中点击屏幕 / 点击底部技能按钮 |
| 平移观察堡垒 | 在右侧空白处左右拖拽，或按 `A` / `D` / `←` / `→` | 在右侧空白处左右滑动 |
| 切换全景视角 | 按 `V` 或点击右上角望远镜图标 | 点击右上角望远镜图标 |
| 重开当前关卡 | 按 `R` 或点击右上角刷新图标 | 点击右上角刷新图标 |
| 静音切换 | 按 `M` 或点击右上角音量图标 | 点击右上角音量图标 |

---

## 技术栈与项目结构

- **渲染引擎**：Three.js (`^0.184.0`) + `RoomEnvironment`
- **物理引擎**：`@dimforge/rapier3d-compat` (`^0.21.0`)
- **构建工具**：Vite 8 + TypeScript 6
- **自动化验收**：Playwright (`@playwright/test`) + Canvas 像素/渲染预算检测器

```text
angry-birds-3d/
├── docs/screenshots/          # README 展示用实机截图
├── scripts/                   # Three.js Canvas 像素与渲染预算检测脚本
├── src/
│   ├── assets/
│   │   ├── Models.ts          # 4 种小鸟、3 种猪、双皮筋 Y 型弹弓 3D 建模
│   │   └── Textures.ts        # 程序化 PBR CanvasTexture 材质库（含破损裂纹态）
│   ├── core/
│   │   ├── Loop.ts            # requestAnimationFrame 主循环
│   │   └── Renderer.ts        # WebGLRenderer、ACESFilmic 色调映射与自适应 DPR
│   ├── game/
│   │   ├── Game.ts            # 主控状态机、弹弓交互、物理同步与测试 Hook
│   │   ├── levels.ts          # 3 个手工物理关卡蓝图
│   │   └── types.ts           # 核心类型与数值配置表
│   ├── systems/
│   │   ├── AudioSystem.ts     # Web Audio 程序化合成音效矩阵
│   │   ├── CameraRig.ts       # 瞄准 / 飞行追踪 / 全景平滑相机
│   │   ├── Environment.ts     # InstancedMesh 合批的高山草谷与动态云层
│   │   ├── FeelSystem.ts      # Hitstop、Trauma² 震屏、FOV 冲击与缓动管理
│   │   ├── Hud.ts             # 响应式 HUD、星级进度条、小鸟队列与结算弹窗
│   │   ├── PhysicsWorld.ts    # Rapier3D 物理世界、碰撞冲量与径向爆炸
│   │   └── VfxSystem.ts       # 五拍招牌爆炸、定向冲击弧、3D 碎片与浮空加分
│   ├── utils/                 # 确定性 Mulberry32 随机数等工具
│   ├── main.ts
│   └── styles.css
└── tests/
    └── playtest.spec.ts       # 桌面 + 移动端真实拖拽发射与五拍爆炸端到端测试
```

---

## 快速开始

### 1. 安装依赖与本地开发
```bash
npm install
npm run dev
```

### 2. 生产构建与本地预览
```bash
npm run build
npm run preview
```

### 3. 运行自动化验收与测试
```bash
# 安装 Playwright Chromium（首次运行）
npx playwright install --no-shell chromium

# 运行桌面与移动端端到端真实交互测试（需先启动 npm run preview）
npx playwright test tests/playtest.spec.ts
```

---

## QA 验收摘要（`threejs-game-skills` 标准）

- **10 项视觉评分卡**：最低单项 `2.3`，综合均分 **`2.42 / 3.0`**（达到 Premium 及格线 `>= 2.3`）。
- **真浏览器像素指标（硬件 GPU）**：桌面与移动端 5 组状态色熵 `5.26–5.57`、边缘密度 `0.098–0.207`、亮度对比度 `79–102`，零控制台与页面报错。
- **端到端交互测试**：Playwright `desktop-chrome` 与 `mobile-chrome` 均通过（`2/2 passed`）。

## License

MIT
