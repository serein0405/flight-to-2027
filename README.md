# 内蒙古大学 · 2027 跨年烟花（南校区 + 北校区）

> **在线体验链接（南校区 + 北校区完整版）**：<https://serein0405.github.io/flight-to-2027/>
> 北校区直达：<https://serein0405.github.io/flight-to-2027/?campus=north>

> 基于开源项目 **flight-to-2027** 二次创作
> 原作者：**吮指原味小p**（GitHub：`cccwinp` · 抖音：<https://v.douyin.com/0xs1NcfouF0/> · 原仓库：<https://github.com/cccwinp/flight-to-2027>）
> 开源协议：**CC BY-NC-SA 4.0（署名 - 非商业性使用 - 相同方式共享）**，请保留页面左下角 `by 吮指原味小p` 署名，二次分发请沿用同一协议。
> 二次创作者入口：页面左下角原作者署名下方另设「我的抖音」（<https://www.douyin.com/user/MS4wLjABAAAAkI_h2Yyoo2we7x7lXl3Yw4HN3_ug5M-RSMrrF4a2AM4?from_tab_name=main>），新窗口打开且不影响原作者署名。

用 Three.js（WebGL2）+ Blender 精细建模重建的内蒙古大学校园跨年互动烟花网页。包含**南校区**与**北校区（本部）**两套完整三维夜景，可一键切换，支持巡航与无人机自由飞两种模式。

## 场景与建模内容

- **南校区**
  - **南卓越楼**（红砖三穹顶、精细校徽龛：上方镂空浅框深芯方饰与三根竖石条、左右蓝格窗、下方额枋方饰、深铜鎏金校徽），底层中央通道可直接飞穿。
  - **南校区东门**（Blender 精模 `imu-south-gate.glb`）：暖灰弧形石材墙、左侧深铜鎏金校徽、右侧蒙/汉/英鎏金校名（内外两侧均完整正立不镜像）、3 个等高可穿行门洞、两端文化墙、花带红盆锥形常绿；门前衔接外环黄花环岛、内黄花环岛与白石灯笼、辅道与锡林南路。
  - 南图书馆（`imu-library.glb`）、艺术楼（`imu-art-building.glb`）等原有 Blender 精细模型与校园环境。
- **北校区（本部）**（依据卫星图、实拍照片与 [720云《内蒙古大学校园文化之旅》](https://www.720yun.com/t/dd2j5ssusy0?scene_id=11543370) 重建）
  - **北卓越楼**（Blender 精模 `imu-north-zhuoyue.glb`，VR 精修版 `vr-11543370-r2`）：36 级大台阶、中央石拱玻璃门厅与金铭牌、三穹顶、同款方饰校徽龛与深铜鎏金校徽；本轮补齐两侧柱廊后方上下两层 44 樘退进门、18 道主翼细砖线脚与山墙窗框。
  - **北体育馆 / 文体馆**（`imu-north-gym.glb`）：八角折面银白哑光屋面与天窗阵列、斜角白色 V 形折带、青色玻璃横带、东侧深青玻璃悬挑盒与白竖梃、柱廊。
  - **北图书馆**（`imu-north-library.glb`，实拍精修版 `photo-library-r1`）：位于桃李湖北岸，按用户实拍重建四层弧形绿玻璃配楼、中央浅灰高楼、蓝绿色折面玻璃幕与拱形入口；移除旧版红色横幅，加入清晰「图书馆」馆名，隔湖可见镜面倒影。
  - 桃李湖镜面水、湖心岛重檐六角亭与石拱桥、西田径场、篮球/网球场、北校区南门（校名石碑）与城市天际线、大青山剪影。

## 操控说明（无人机手感，手势只放烟花）

- 默认 **巡航模式** 自动运镜；按 **`V`** 或点击右下角「巡航」切换 **自由飞模式**。
- **自由飞 / 巡航接管**：
  - `W` / `A` / `S` / `D`：前 / 左 / 后 / 右平移（无人机手感）
  - `Shift`：升高；`Ctrl`（或 `C`）：降低
  - **鼠标方向跟随转向**：鼠标移向屏幕哪侧，机头就向哪侧平滑转向（**不需要按住拖动**）；`Q`/`E` 也可辅助左右转向
- **南北校区切换**（巡航、自由飞模式均可）：
  - 点击 **左下角「南校区 / 北校区」按钮**
  - 快捷键：`N` 南北往返，`1` 切到南校区，`3` 切到北校区
  - URL 参数：在网址后加 `?campus=north` 可直接打开北校区

| 操作 / 按键 | 效果 |
| :--- | :--- |
| 单击画面 | 在点击处发射一枚烟花 |
| 右下角「齐射」（或 `F`） | 扇面齐射 |
| 右下角「2027」（或 `2`） | 绽放 `2027` 数字烟花 |
| 右下角「I❤IMU」（或 `I`） | 绽放 `I` + 红色爱心 + `IMU` 图案烟花（单字母、单心，不叠双心） |
| `G` / 右下角「手势」 | 开启 / 关闭摄像头手势（本地离线 MediaPipe 识别，画面不上传） |
| `M` | 开启 / 静音音乐 |
| `H` | 纯净模式（隐藏界面与署名，用于录屏） |
| `P` | 纯净模式下开关手势小窗 |

### 三种摄像头手势（只放烟花，绝不控制移动）

点击「手势」并授权摄像头后可用（**所有手势均只触发烟花，不移动镜头/位置**）：

| 手势 | 烟花效果 |
| :--- | :--- |
| **捏合（👌）** | 四连炫彩烟花连射（捏住可连续发射） |
| **握拳蓄力后松开（✊→🖐）** | 扇面齐射 |
| **食指伸出（☝️）** | 指尖指向处定点发射礼花（`pointShot`） |

## 本地运行

必须通过 **HTTP（`localhost` 或 HTTPS）** 打开，不能直接双击 `file://`（ES Module 与 GLB 加载会被浏览器拦截）：

```powershell
# 方式一：使用自带 PowerShell 脚本
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 8777

# 方式二：使用 Python
python -m http.server 8777
```

然后浏览器访问 `http://localhost:8777/`（北校区直达：`http://localhost:8777/?campus=north`）。

## 部署到静态托管

本工程是纯静态多文件站点（无后端、无需构建）。上传时请上传**整个解压后的目录内容**（保证 `index.html` 与 `css/`、`js/`、`assets/`、`vendor/` 在同一级），不要只上传单个 `index.html`：

- **Cloudflare Pages / Netlify Drop**：将整个目录或 ZIP 直接拖入部署；已自带 `_headers`（如部署平台支持）。
- **宝塔 / Nginx / 自有服务器**：上传到站点根目录并覆盖解压即可，确保 `.wasm`、`.glb`、`.mp3` 等静态资源可正常访问。

## 用 Blender 重新生成建筑模型

建模脚本位于 `tools/`（使用 `bpy`，已在 Blender 5.x 无头模式下验证导出 `export_yup=True`）：

```powershell
# 南东门、北卓越楼、北体育馆、北图书馆 四个模型
& "你的Blender路径\blender.exe" -b --factory-startup -P "tools/build_imu_campus_models.py"

# 南图书馆、艺术楼 原有模型（按需重跑）
& "你的Blender路径\blender.exe" -b --factory-startup -P "tools/build_imu_models.py"

# 仅重建本轮 VR 精修后的北卓越楼（不触碰其他 GLB）
& "你的Blender路径\blender.exe" -b --factory-startup -P "tools/refine_north_zhuoyue_vr.py"

# 仅重建用户实拍精修后的北图书馆（不触碰其他 GLB）
& "你的Blender路径\blender.exe" -b --factory-startup -P "tools/refine_north_library_photo.py"
```

导出的 GLB 位于 `assets/models/`。如需修改学校配色或构件细节，编辑对应 `build_*.py` 后重跑，刷新网页即可生效。

## 项目结构

```text
├── index.html                  # 入口（importmap 指向本地 Three.js）
├── _headers / serve.ps1        # 静态托管响应头 / 本地 HTTP 启动脚本
├── css/style.css               # HUD、左下校区切换器、底部按钮栏样式
├── js/
│   ├── main.js                 # 渲染管线、Bloom、校区切换、按键与手势分发
│   ├── fpvFlight.js            # 巡航轨迹与无人机自由飞物理（WSAD/Shift/Ctrl、鼠标跟随转向、碰撞）
│   ├── pyroEngine.js           # 烟花粒子引擎（含 I❤IMU 点阵图案与 2027）
│   ├── southCampus.js          # 南校区场景、南东门校徽/校名、南卓越楼校徽龛与道路环岛
│   ├── northCampus.js          # 北校区场景、桃李湖/湖心亭、北 GLB 材质与灯光
│   ├── northSiteData.js        # 北校区基于卫星图标定的场地数据
│   ├── skyHorizon.js           # 星空、天际线与单层镜面反射
│   └── gestures.js             # 本地离线 MediaPipe 手势识别（捏合 / 握拳松开 / 食指）
├── assets/
│   ├── models/*.glb            # 6 个 Blender 精模 GLB
│   ├── imu-emblem-bronze.png   # 两座卓越楼与南东门共用深铜鎏金校徽贴图
│   └── south-gate-sign-tight.png  # 南东门蒙汉英鎏金校名紧凑贴图
├── vendor/                     # 本地 Three.js 与离线 MediaPipe 模型/WASM
├── tools/                      # Blender Python 建模脚本
└── docs/                       # 本 README 与终版实拍展示图
```

## 展示图

### 南校区烟花全景
![南校区烟花全景](./docs/south-campus-hero.png)

### 南校区东门（左校徽、右蒙汉英鎏金校名、3 可穿行门洞、黄花环岛）
![南校区东门](./docs/south-east-gate.png)

### 北校区烟花全景与左下角切换器
![北校区烟花全景](./docs/north-campus-hero.png)

### 北卓越楼 VR 精修版（柱廊双层门窗、主翼线脚、山墙窗框）
![北卓越楼 VR 精修版](./docs/north-zhuoyue-vr-refined.png)

### 北校区 I❤IMU 烟花
![北校区 I❤IMU](./docs/north-imu-fireworks.png)

### 北体育馆（八角折面银白屋面、V 形白带、深青玻璃盒）
![北体育馆](./docs/north-gym.png)

### 北图书馆实拍精修版（弧形配楼、蓝绿玻璃幕、拱形入口与馆名）
![北图书馆实拍精修版](./docs/north-library-refined.png)

---

**许可与署名**：保留原作者 **吮指原味小p**（<https://v.douyin.com/0xs1NcfouF0/>）署名与原仓库 <https://github.com/cccwinp/flight-to-2027> 出处，遵循 `CC BY-NC-SA 4.0`（非商业使用、相同方式共享），详见 `LICENSE`。
