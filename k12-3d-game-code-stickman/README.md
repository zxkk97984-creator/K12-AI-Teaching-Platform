# 代码火柴人 · Python 大冒险

> 基于 three.js 的 K12 编程互动教学游戏 · 还原《火柴人 vs 编程》的黑色虚空 + 荧光黄火柴人视觉
>
> 玩家写 Python 代码 → 火柴人逐行执行 → 输出从笔记本飞出来 → 读懂红色报错 → 最终用 turtle 画出图形世界

![开始界面](screenshots/01-start.png)

## 一、这是什么

一个把**真实可执行的 Python 代码**当作核心玩法的 3D 互动教学游戏。

视频里那个掉进编程世界的黄色火柴人，只能靠敲代码活下去：`print("hi")` 让他开口说话，
`NameError` 把他吓得抱住头，`while True` 逼得他拔腿就跑，最后还是 `import turtle` 让他画出了整个图形世界。
本游戏把这条学习路线完整做成了 9 个可玩关卡：

- 主题学科：小学高年级 ~ 初中信息科技 / 编程启蒙（Python 基础）
- 单局时长：约 12–20 分钟
- 交互方式：键盘输入代码 + 鼠标点击运行（移动端可用代码块快速插入）
- 技术栈：three.js + 原生 ES Modules + Vite，**无任何外部图片 / 音频 / 字体资源**
- 关键实现：**自带一个迷你 Python 解释器**（`src/python.js`），代码是真的在跑，报错是真的在报

## 二、怎么运行

### 方式 A：直接双击（推荐给课堂和演示）

打开 `standalone/code-stickman.html` 即可。它是**完全自包含的单文件**（three.js、样式、脚本、音效全部内联），
不需要 Node.js、npm、网络或本地服务器。

### 方式 B：开发模式

```bash
npm install
npm run dev        # http://127.0.0.1:5198
```

### 构建单文件离线版

```bash
npm run build
# 产物：dist/index.html（单文件，可直接双击）
copy dist\index.html standalone\code-stickman.html
```

## 三、操作方式

| 操作 | 按键 / 鼠标 |
| --- | --- |
| 编写代码 | 直接在编辑器里输入（支持 Tab 缩进） |
| 运行代码 | 点击「运行」或 `Ctrl + Enter` |
| 插入常用代码块 | 点击编辑器下方的小块（如 `print(`、`t.forward(200)`） |
| 阶梯提示 | 点击任务面板的「提示」 |
| 知识手册 | 点击「知识手册」或按 `K` |
| 玩法说明 | 点击「玩法」或按 `H` |
| 开关音效 | 点击「音效」或按 `S` |
| 关闭弹窗 | `Esc` |

## 四、从视频里提取的知识点（16 条）

视频：《火柴人 vs 编程》（抖音 @火柴人AlanBecker，抖音号 38617767593，时长 03:05）

逐条提取结果都写进了游戏内的**知识手册**（按 `K` 打开），并标注了对应的原片时间戳：

| # | 时间 | 知识点 | 类型 | 对应关卡 |
| --- | --- | --- | --- | --- |
| 01 | 00:00–00:19 | 程序在等一条指令（输入 → 执行 → 显示） | 概念 | 第 1 关 |
| 02 | 00:27–00:45 | `print()`：让电脑说话 | 概念 | 第 1 关 |
| 03 | 00:19–00:45 | **NameError**：文字必须加引号 | 报错 | 第 1 关 |
| 04 | 00:51–01:06 | 变量：`a = 1` / `a = 2` / `a = 3` 与重新赋值 | 概念 | 第 2 关 |
| 05 | 01:06–01:12 | `//` 整除 与 `/` 浮点除法（`3//2 == 1`，`3/2 == 1.5`） | 概念 | 第 3 关 |
| 06 | 01:12–01:18 | 字符串拼接：`b + "ing"` → `stringing` | 概念 | 第 4 关 |
| 07 | 01:18–01:26 | **TypeError**：字符串和数字不能直接相加 | 报错 | 第 4 关 |
| 08 | 01:26–01:33 | `str()`：把数字转成字符串后再拼接 | 概念 | 第 4 关 |
| 09 | 01:33–01:38 | `len()`：数一数字符串有多长（`string5` → 7） | 概念 | 第 5 关 |
| 10 | 01:38–01:52 | 下标：`a[0]` → `s`，`a[2]` → `r`，以及 `a[]` 的 SyntaxError | 概念 | 第 5 关 |
| 11 | 01:52–02:00 | `for` 循环遍历字符串 + 循环体缩进 | 概念 | 第 6 关 |
| 12 | 02:00–02:18 | `while True` 死循环停不下来 | 报错 | 第 7 关 |
| 13 | 02:18–02:28 | 字符串方法：`upper()` / `isdigit()` / `isprintable()` | 概念 | 第 7 关 |
| 14 | 02:33–02:40 | 列表与 `print(*bomb)` 解包 | 概念 | 第 8 关 |
| 15 | 02:40–03:05 | `import turtle` 海龟绘图：`forward` / `left` / `right` / `speed` | 概念 | 第 9 关 |
| 16 | 全片 | 看懂报错：NameError / TypeError / SyntaxError / IndentationError / IndexError / ZeroDivisionError | 报错 | 全关卡 |

## 五、9 个关卡是怎么设计的

每一关都复刻了视频里的一段真实代码，初始代码故意保留视频中的**错误写法**，
让学生先撞上同样的坑，再自己改对：

| 关卡 | 标题 | 初始代码（视频里的错误） | 正确解法 |
| --- | --- | --- | --- |
| 1 | Hello，代码世界 | `print(hi)` → NameError | `print("hi")` |
| 2 | 变量会记住最后一次 | `a = 1` / `print(a)` | 补上 `a = 2`、`a = 3` 两轮 |
| 3 | 两个斜杠的秘密 | 只输出 `3//2` | 再输出 `3/2` → `1.5` |
| 4 | 把文字接起来 | `print(b+a)` → TypeError | `print(b+"ing")` + `print(b+str(a))` |
| 5 | 数长度，取字符 | 只输出 `len(...)` | 再取 `b[0]`、`b[2]` |
| 6 | for 循环点名 | 循环体没缩进 → 报错 | 缩进 4 个空格的 `print(i)` |
| 7 | 给 while 一个刹车 | `print(a)` 输出小写 | `a.upper()` 输出三行 BARK |
| 8 | 列表解包炸弹 | `print(bomb)` 带括号和引号 | `print(*bomb)` |
| 9 | 海龟画出三角形 | `t.forward(200)` 只画一条线段 | `for i in range(3)` + `left(120)` |

通关判定不是"代码里有没有关键字"，而是**真的运行代码后对比结果**：
输出型关卡逐行比对输出内容，绘图关卡检查线段数量、边长和首尾是否闭合。

## 六、游戏里应用了哪些提取出的知识点

这里说明「视频知识点 → 游戏机制」的对应关系，也就是知识点如何变成玩法：

| 知识点 | 在游戏里的应用方式 |
| --- | --- |
| `print()` 输出 | 火柴人的笔记本会**吐出文字气泡**（3D 精灵贴图），文字从屏幕里飞出来，还原原片的表达手法 |
| 字符串与引号 / NameError | 第 1 关初始代码就是 `print(hi)`；运行后 3D 场景弹出**深红色 NameError 面板**，画面红色闪一下、镜头抖动、火柴人做出抱头姿态——完全复刻原片的"错误框吓到人" |
| 变量与重新赋值 | 每执行一次赋值，右侧「变量口袋」就多一个变量胶囊；同一变量被覆盖时胶囊数值实时刷新 |
| `//` 与 `/` | 第 3 关必须分别输出 `1` 和 `1.5`，让学生亲手看见整数与浮点数的差别 |
| 字符串拼接 / `str()` | 第 4 关初始代码触发 TypeError，学生必须先理解类型不匹配，再用 `str()` 修好 |
| `len()` / 下标 | 第 5 关用 `b[0]`、`b[2]` 取出指定字符，同时演示"下标从 0 开始" |
| `for` + 缩进 | 第 6 关初始代码缺少缩进，解释器抛出 IndentationError / SyntaxError，编辑器行号高亮到出错行 |
| `while` + `upper()` | 第 7 关必须让循环恰好转 3 次，用 `i = i + 1` 给死循环装刹车 |
| 列表与 `*` 解包 | 第 8 关对比 `print(bomb)` 与 `print(*bomb)` 两种输出形态 |
| `import turtle` | 终章切换到**海龟画布模式**：右侧画出白色线条，笔尖是星形标记，每画一条边触发一次音效；算完三角形自动缩放居中以适配画面 |
| 看懂报错 | 所有 6 类报错都带**中文友好提示**（如"文字要加引号""下标从 0 开始"），终端里同时给出错误类型、原始英文消息和解释 |
| 逐行执行 | 运行时代码逐行高亮（3D 浮动代码面板 + DOM 编辑器行号同步），火柴人做出打字姿态，输出按顺序一个个飞出 |

## 七、代码结构与技术实现

```
k12-3d-game-code-stickman/
├── index.html                # 页面结构（HUD / 任务 / 编辑器 / 终端 / 弹窗）
├── src/
│   ├── main.js               # 入口：关卡流程、运行调度、逐行动画、存档
│   ├── python.js             # ⭐ 迷你 Python 解释器（词法 → 语法 → 求值 → 轨迹事件）
│   ├── levels.js             # 16 条知识点 + 9 个关卡数据（含原片时间戳）
│   ├── goal.js               # 通关判定（输出比对 / 图形几何校验）
│   ├── scene.js              # three.js 3D 舞台：火柴人骨骼、笔记本、浮动代码、输出气泡、错误卡、海龟画布
│   ├── ui.js                 # DOM 界面层：任务面板、编辑器、终端、知识手册、弹窗
│   ├── highlight.js          # 代码高亮（DOM 编辑器与 3D 面板共用）
│   ├── audio.js              # WebAudio 实时合成音效（无音频文件）
│   └── style.css             # 黑色虚空 + 终端质感 UI
├── tests/
│   ├── python.test.mjs       # 解释器单元测试（54 条）
│   ├── levels.test.mjs       # 关卡数据自检（36 条）
│   ├── verify.mjs            # Playwright 端到端验收（12 项）
│   ├── standalone.mjs        # 单文件离线版验证（file:// + 零外部请求）
│   └── gallery.mjs           # 截图脚本（九关一览 + 运行画面 + 移动端）
├── standalone/
│   └── code-stickman.html    # 构建产物：双击即玩的单文件
└── test-results/             # 验收截图（自动生成）
```

### 迷你 Python 解释器（核心技术点）

为了让"写代码 → 火柴人执行 → 看到真实报错"成立，`src/python.js` 从零实现了 Python 的教学子集：

- **词法分析**：缩进 / 去缩进 token（INDENT / DEDENT）、浮点数、字符串转义、注释
- **语法分析**：递归下降，支持 `for` / `while` / `if-elif-else` / `import` / 赋值 / 运算符优先级（`**` > 一元 > `* / // %` > `+ -` > 比较 > `not` > `and` > `or`）
- **求值器**：真值判断、类型系统（int / float / str / bool / list / None）、字符串与列表下标、`print(*args)` 解包
- **报错还原**：`NameError`、`TypeError`（含 CPython 原文 `can only concatenate str (not "int") to str`）、`SyntaxError`、`IndentationError`、`IndexError`、`ZeroDivisionError`、`ValueError`、`AttributeError`、`ModuleNotFoundError`
- **死循环保护**：单次运行最多 2000 步、最多 300 行输出，超限抛 `RuntimeError`
- **轨迹事件**：解释器不直接操作画面，而是产出一串事件（`line` / `assign` / `print` / `turtle` / `error`），
  由 `main.js` 消费并驱动 3D 动画 —— 这就是"逐行执行"效果的来源

### 3D 场景

- **火柴人**：用 `CapsuleGeometry` + `SphereGeometry` 搭骨骼（髋 / 胸 / 头 / 双臂 / 双肘 / 双腿 / 双膝 共 13 个关节组），
  6 种姿态预设（idle / typing / celebrate / error / run / watch），关节角度用指数阻尼插值，并叠加呼吸、打字抖手、跳跃等程序化动画
- **舞台**：黑色虚空 + 单点光 + 边缘轮廓光，程序化 Canvas 纹理生成地面光晕、粒子尘埃、星形笔尖
- **浮动代码面板**：Canvas 2D 实时绘制高亮代码、自动按最长行缩放字号、当前执行行高亮 + 闪烁光标
- **输出气泡**：每次 `print` 生成一个 Canvas 文字精灵，从笔记本位置向右上飘出并淡出
- **错误卡**：Canvas 绘制深红圆角面板 + 抖动入场，展示错误类型、消息与行号
- **海龟画布**：把 turtle 的坐标系自动缩放居中到 3D 场景，逐段生长白色线条

### 其它实现细节

- **音效**：WebAudio 实时合成——打字声、运行扫描声、输出音阶（五声音阶依次上行）、错误低频下坠、通关和弦，**零音频文件**
- **存档**：`localStorage` 记录已完成关卡，刷新后续玩
- **响应式**：桌面端三栏（任务 / 编辑器 / 终端），移动端切换为编辑器 + 抽屉式任务面板，竖屏时自动调整相机构图
- **可访问性**：`prefers-reduced-motion` 时关闭动画，所有按钮有 `aria-label`，支持纯键盘操作

## 八、验收与测试

```bash
# 解释器单元测试（54 条，覆盖视频里每个知识点与报错）
node tests/python.test.mjs

# 关卡数据自检（36 条：答案必须能通关、初始代码必须不能通关）
node tests/levels.test.mjs

# 端到端验收（需先 npm run dev）
node tests/verify.mjs

# 单文件离线版验证（file:// 打开 + 断言零外部网络请求）
node tests/standalone.mjs

# 重新生成界面截图
node tests/gallery.mjs
```

最近一次结果：

- 解释器测试：**54 / 54 通过**
- 关卡数据测试：**36 / 36 通过**
- 端到端验收：**12 / 12 通过**
- 单文件离线版：**2 / 2 通过**（零外部请求）

`tests/verify.mjs` 覆盖：开始页加载 → 第 1 关 NameError → 输出动画 → 通关弹窗 →
第 2–9 关逐关通关（含海龟绘图）→ 通关结算 → 知识手册 16 条 → 玩法说明 →
目标不符反馈 → 代码块 / 提示 / 重置 → 移动端布局 → 控制台零错误。

## 九、界面速览

| 开始界面 | 第一关 |
| --- | --- |
| ![](screenshots/01-start.png) | ![](screenshots/02-level1.png) |

| NameError 错误框（3D + 终端） | 输出文字从笔记本里飞出来 |
| --- | --- |
| ![](screenshots/03-nameerror.png) | ![](screenshots/04-outputs.png) |

| 输出正确后通关 | 海龟逐边画出三角形 |
| --- | --- |
| ![](screenshots/05-success.png) | ![](screenshots/07-turtle-drawing.png) |

| 知识手册（16 条视频知识点） | 通关结算 |
| --- | --- |
| ![](screenshots/11-codex.png) | ![](screenshots/10-victory.png) |

| 移动端开始页 | 移动端任务抽屉 |
| --- | --- |
| ![](screenshots/14-mobile-start.png) | ![](screenshots/16-mobile-mission.png) |

### 九个关卡一览

| 1 · print / 引号 | 2 · 变量赋值 | 3 · 整除与浮点除法 |
| --- | --- | --- |
| ![](screenshots/level-01.png) | ![](screenshots/level-02.png) | ![](screenshots/level-03.png) |

| 4 · 字符串拼接 + str() | 5 · len() 与下标 | 6 · for 循环与缩进 |
| --- | --- | --- |
| ![](screenshots/level-04.png) | ![](screenshots/level-05.png) | ![](screenshots/level-06.png) |

| 7 · while + upper() | 8 · 列表与 * 解包 | 9 · import turtle |
| --- | --- | --- |
| ![](screenshots/level-07.png) | ![](screenshots/level-08.png) | ![](screenshots/level-09.png) |

### 运行中的画面

| 第 5 关：len() 与下标输出 7 / s / r | 第 7 关：while 循环输出三行 BARK |
| --- | --- |
| ![](screenshots/run-05.png) | ![](screenshots/run-07.png) |

| 第 8 关：`print(*bomb)` 把六个拟声词一次喊出来 | 竖屏手机：海龟画三角形 |
| --- | --- |
| ![](screenshots/run-08-bomb.png) | ![](screenshots/17-mobile-turtle.png) |

| 竖屏手机：通关提示 |
| --- |
| ![](screenshots/18-mobile-turtle-done.png) |

## 十、已知限制

- 解释器是**教学子集**，不追求完整实现 Python（不支持自定义函数、类、字典、切片、`while/for` 的 `break/continue` 等），
  但报错信息尽量与 CPython 一致，不误导学生。
- 第 9 关的 turtle 绘图只校验几何结果（3 条边、边长、闭合），不限制必须用 `for` 循环写法。
- 视频画面为竖屏 720×960 动画短片，游戏按桌面 16:9 设计主界面，移动端为适配布局。
- 知识点的"原片时间戳"按 03:05 完整版标注；短视频平台上的剪辑版时间点可能不同。
