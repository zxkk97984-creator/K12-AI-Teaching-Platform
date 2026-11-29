// ============================================================================
// 关卡设计 + 视频知识点提取结果
// ----------------------------------------------------------------------------
// 全部关卡都取自《火柴人 vs 编程》(抖音：火柴人AlanBecker) 中的真实代码片段：
//   print("hi") → 变量 a=1/2/3 → 3//2 与 3/2 → 字符串拼接 → TypeError →
//   str() → len() → 下标 a[0] → for i in a → while True/isDigit → 列表 *bomb →
//   import turtle 画几何图形。
// 每个关卡都附带「视频对照」时间戳，学生可以回到原片核对。
// ============================================================================

export const VIDEO_META = {
  title: '火柴人 vs 编程',
  author: '火柴人AlanBecker（动画原作者：Alan Becker）',
  source: '抖音 @火柴人AlanBecker（抖音号 38617767593）',
  duration: '03:05',
  description:
    '一个黄色火柴人掉进黑色的编程世界，靠敲 Python 代码解决一个又一个难题：从 print("hi") 开始，' +
    '经历 NameError、变量、整除、字符串、TypeError、下标、for、while、列表解包，最后用 turtle 海龟画出几何图形。',
};

// ---------------------------------------------------------------------------
// 知识点清单（按视频出现顺序）
// ---------------------------------------------------------------------------
export const KNOWLEDGE_POINTS = [
  {
    id: 'k01',
    order: 1,
    time: '00:00–00:19',
    title: '程序在等一条指令',
    type: 'concept',
    video: '黑色画面里先出现一个闪烁的光标，火柴人走近一台笔记本——编程世界在等待输入。',
    detail: '真正的程序可以一行一行执行；我们输入代码，电脑就按顺序执行，并把结果显示出来。',
    code: '# 等待输入…\nprint("hi")',
    tags: ['程序', '输入'],
  },
  {
    id: 'k02',
    order: 2,
    time: '00:27–00:45',
    title: 'print()：让电脑说话',
    type: 'concept',
    video: '火柴人敲出 print("hi")，屏幕吐出一个 hi；连敲三行，就吐出三个 hi。',
    detail: 'print() 用来把括号里的内容输出到屏幕上。它是最常用的 Python 指令。',
    code: 'print("hi")',
    output: 'hi',
    tags: ['print', '输出'],
  },
  {
    id: 'k03',
    order: 3,
    time: '00:19–00:27 / 00:38–00:45',
    title: 'NameError：文字要加引号',
    type: 'error',
    video: '火柴人直接敲下 hello，屏幕上立刻出现深红色的错误框和 NameError，把他吓得抱住头。',
    detail:
      '不加引号的 hello 会被 Python 当成"名字"去查找，找不到就抛出 NameError: name \'hello\' is not defined。' +
      '想输出一段文字，必须写成字符串：print("hello")。',
    code: 'print(hello)   # ❌ NameError\nprint("hello") # ✅ hello',
    errorType: 'NameError',
    tags: ['字符串', '错误'],
  },
  {
    id: 'k04',
    order: 4,
    time: '00:51–01:06',
    title: '变量：给数据起名字',
    type: 'concept',
    video: '火柴人试了 a = 1、a = 2、a = 3，每次 print(a) 都输出最新的值。',
    detail:
      'a = 3 不是"判断相等"，而是把 3 装进名字叫 a 的盒子。以后再写 a = 5，盒子里的值就被换成 5，' +
      '所以 print(a) 输出的是最后一次赋的值。',
    code: 'a = 1\nprint(a)   # 1\na = 3\nprint(a)   # 3',
    tags: ['变量', '赋值'],
  },
  {
    id: 'k05',
    order: 5,
    time: '01:06–01:12',
    title: '// 整除 与 / 浮点除法',
    type: 'concept',
    video: '火柴人先写 a = 3//2，输出 1；又写 a = 3/2，输出 1.5。两个斜杠和一个小数点，结果完全不同。',
    detail:
      '// 是整除：向下取整，3//2 得 1；/ 是普通除法：3/2 得 1.5（浮点数）。' +
      '整数和浮点数在 Python 里是两种不同的"类型"。',
    code: 'print(3//2)  # 1\nprint(3/2)   # 1.5\nprint(3.0)   # 3.0',
    tags: ['算术', '类型'],
  },
  {
    id: 'k06',
    order: 6,
    time: '01:12–01:18',
    title: '字符串拼接：用 + 接话',
    type: 'concept',
    video: 'b = "string"，再 print(b + "ing")，屏幕上接出了 stringing。',
    detail: '两个字符串可以用 + 连接成一个新字符串；这叫做字符串拼接。',
    code: 'b = "string"\nprint(b + "ing")  # stringing',
    tags: ['字符串', '运算'],
  },
  {
    id: 'k07',
    order: 7,
    time: '01:18–01:26',
    title: 'TypeError：字符串和数字不能直接加',
    type: 'error',
    video: '火柴人想把字符串 b 和数字 a 加在一起，print(b+a) 立刻爆出 TypeError。',
    detail:
      'Python 不会自动把 "string" 和 5 拼起来，类型不同就不能相加。' +
      '报错信息是 can only concatenate str (not "int") to str —— 只能把字符串和字符串拼接。',
    code: 'a = 3+2\nb = "string"\nprint(b + a)   # ❌ TypeError',
    errorType: 'TypeError',
    tags: ['类型', '错误'],
  },
  {
    id: 'k08',
    order: 8,
    time: '01:26–01:33',
    title: 'str()：把数字变成字符串',
    type: 'concept',
    video: '火柴人给 a 套上 str(a)，print(b+str(a)) 顺利输出 string5。',
    detail:
      'str() 把数字转换成字符串，转换后类型一致，就可以用 + 拼接了。' +
      '对应的还有 int()（把文字转整数）和 float()（转小数）。',
    code: 'a = 3+2\nb = "string"\nprint(b + str(a))  # string5',
    tags: ['类型转换', 'str'],
  },
  {
    id: 'k09',
    order: 9,
    time: '01:33–01:38',
    title: 'len()：数一数有多长',
    type: 'concept',
    video: '用 print(len(b+str(a))) 数出 string5 一共 7 个字符。',
    detail: 'len() 返回字符串里的字符个数（列表也能用）。"string5" 有 7 个字符。',
    code: 'print(len("string5"))  # 7',
    tags: ['len', '长度'],
  },
  {
    id: 'k10',
    order: 10,
    time: '01:38–01:52',
    title: '下标：取出字符串里的某个字符',
    type: 'concept',
    video: 'a = "string"；b = a[0] 取出 s，a[2] 取出 r。中途写成 a[] 还触发了 SyntaxError。',
    detail:
      '字符串像一排带编号的格子，编号从 0 开始。a[0] 是第 1 个字符，a[2] 是第 3 个字符，' +
      '负数下标从末尾数，a[-1] 是最后一个字符。',
    code: 'a = "string"\nprint(a[0])   # s\nprint(a[2])   # r\nprint(a[-1])  # g',
    tags: ['下标', '索引'],
  },
  {
    id: 'k11',
    order: 11,
    time: '01:52–02:00',
    title: 'for：把每个字符挨个拿出来',
    type: 'concept',
    video: 'for i in a: print(i) 让 s、t、r、i、n、g 一个接一个地蹦出来。',
    detail:
      'for 循环能遍历字符串：每轮把下一个字符装进 i，执行一次缩进的循环体。' +
      '循环体必须缩进（通常是 4 个空格），缩进是 Python 语法的一部分。',
    code: 'a = "string"\nfor i in a:\n    print(i)',
    tags: ['for', '循环', '缩进'],
  },
  {
    id: 'k12',
    order: 12,
    time: '02:00–02:18',
    title: 'while True：停不下来的死循环',
    type: 'error',
    video: 'a = "bark"；while True: print(a) 让 BARK 刷满屏幕，火柴人只好拔腿就跑。',
    detail:
      'while 循环只要条件为 True 就一直执行。while True 没有退出条件，就是死循环。' +
      '写循环时一定要让条件最终变成 False（比如加一个计数器）。',
    code: 'i = 0\nwhile i < 3:\n    print("BARK")\n    i = i + 1   # 别忘让条件变化',
    errorType: 'RuntimeError',
    tags: ['while', '死循环'],
  },
  {
    id: 'k13',
    order: 13,
    time: '02:18–02:28',
    title: '字符串方法：upper() / isdigit() / isprintable()',
    type: 'concept',
    video:
      '火柴人把 while 条件换成 a.isdigit()，又试了 while not a.isprintable(): print(a.upper()) —— BARK 突然不叫了，闹出一连串笑话。',
    detail:
      '方法就是"跟着数据走的函数"：a.upper() 变大写；a.isdigit() 判断是不是全是数字；' +
      'a.isprintable() 判断能不能直接打印。它们返回新的字符串或布尔值。',
    code: 'a = "bark"\nprint(a.upper())        # BARK\nprint("1234".isdigit())  # True\nprint(a.isdigit())       # False',
    tags: ['字符串方法', '布尔值'],
  },
  {
    id: 'k14',
    order: 14,
    time: '02:33–02:40',
    title: '列表与 * 解包：一次输出一排',
    type: 'concept',
    video:
      "bomb = ['BANG','BOOM','BAM','POW','POOF','PAH']；print(*bomb) 把六个拟声词一次全喊了出来。",
    detail:
      '列表用方括号把多个值装在一起。print(*bomb) 里的 * 是"解包"：把列表拆成一个个独立参数再交给 print。',
    code: "bomb = ['BANG', 'BOOM', 'BAM']\nprint(bomb)    # ['BANG', 'BOOM', 'BAM']\nprint(*bomb)   # BANG BOOM BAM",
    tags: ['列表', '解包'],
  },
  {
    id: 'k15',
    order: 15,
    time: '02:40–03:05',
    title: 'import turtle：把代码变成画',
    type: 'concept',
    video:
      "火柴人写下 import turtle、t = turtle.Turtle()，再用 t.forward(400)、t.left(135)、t.right(90) 等指令，让一支笔画出了巨大的几何图形。",
    detail:
      'import 把 turtle 模块请进来，turtle.Turtle() 创建一只"海龟画笔"。' +
      'forward(边长) 前进并画线，left(角度) / right(角度) 转向，speed("fast") 调速度。' +
      '用 for 循环重复"前进 + 转角"，就能画出三角形、五角星等图形。',
    code: 'import turtle\nt = turtle.Turtle()\nfor i in range(3):\n    t.forward(200)\n    t.left(120)',
    tags: ['turtle', 'import', '循环'],
  },
  {
    id: 'k16',
    order: 16,
    time: '全片',
    title: '看懂报错：红色框里的线索',
    type: 'error',
    video: '片中每一次失败都会弹出红色错误框：NameError、TypeError、SyntaxError……',
    detail:
      '报错不是失败，而是 Python 在告诉你哪里写错了：' +
      'NameError 名字没定义、TypeError 类型不匹配、SyntaxError 语法写错、' +
      'IndentationError 缩进不对、IndexError 下标越界、ZeroDivisionError 除以 0。',
    code: 'print(hello)   # NameError\nprint("a"+1)   # TypeError\nprint("hi"     # SyntaxError',
    errorType: '错误类型',
    tags: ['调试', '错误'],
  },
];

// ---------------------------------------------------------------------------
// 关卡
// ---------------------------------------------------------------------------
export const LEVELS = [
  {
    id: 1,
    index: 1,
    label: '第 1 关',
    chapter: '第一章 · 开口说话',
    title: 'Hello，代码世界',
    concept: 'print() 与字符串引号',
    videoRef: '00:19–00:45',
    videoMoment:
      '火柴人直接打出 hello，红色 NameError 弹出；他给文字加上引号，print("hi") 才成功输出。',
    task: '让火柴人的电脑输出一行 hi。',
    hint: [
      '直接写 hi 会被当成一个变量名，但这个名字还不存在 → NameError。',
      '文字要用英文引号包起来，比如 "hi"。',
      '完整答案：print("hi")',
    ],
    starter: 'print(hi)',
    solution: 'print("hi")',
    goal: { kind: 'output', target: ['hi'] },
    scene: 'stage',
    tokens: ['print(', 'hi', '"', ')', 'hello'],
    knowledge: ['k01', 'k02', 'k03'],
    success: {
      title: '第一句话成功！',
      summary: 'print() 负责输出，字符串必须用引号包起来。',
    },
  },
  {
    id: 2,
    index: 2,
    label: '第 2 关',
    chapter: '第二章 · 数据盒子',
    title: '变量会记住最后一次',
    concept: '变量赋值与重新赋值',
    videoRef: '00:51–01:06',
    videoMoment: '火柴人依次试了 a = 1、a = 2、a = 3，print(a) 每次都输出最新的值。',
    task: '用一个变量 a，让屏幕从上到下输出 1、2、3 三行。',
    hint: [
      '同一个变量可以反复赋值，后赋的值会覆盖前一个。',
      '每变换一次 a 的值，就 print(a) 一次。',
      '例如：a = 1 → print(a) → a = 2 → print(a) → a = 3 → print(a)。',
    ],
    starter: 'a = 1\nprint(a)',
    solution: 'a = 1\nprint(a)\na = 2\nprint(a)\na = 3\nprint(a)',
    goal: { kind: 'output', target: ['1', '2', '3'] },
    scene: 'stage',
    tokens: ['a = ', '1', '2', '3', 'print(a)'],
    knowledge: ['k04'],
    success: {
      title: '变量盒子已掌握',
      summary: 'a = 3 是把 3 装进变量 a；再次赋值会覆盖旧值。',
    },
  },
  {
    id: 3,
    index: 3,
    label: '第 3 关',
    chapter: '第三章 · 数字的两种样子',
    title: '两个斜杠的秘密',
    concept: '整除 // 与浮点除法 /',
    videoRef: '01:06–01:12',
    videoMoment: 'a = 3//2 输出 1；换成 a = 3/2 后输出 1.5。',
    task: '先输出 3 // 2 的结果，再输出 3 / 2 的结果（两行）。',
    hint: [
      '// 是整除，只保留商的整数部分，会向下取整。',
      '/ 是普通除法，结果是浮点数，会带小数点。',
      '第一行 print(3//2)，第二行 print(3/2)。',
    ],
    starter: 'a = 3//2\nprint(a)',
    solution: 'a = 3//2\nprint(a)\na = 3/2\nprint(a)',
    goal: { kind: 'output', target: ['1', '1.5'] },
    scene: 'stage',
    tokens: ['3', '//', '/', '2', 'print(', ')'],
    knowledge: ['k05'],
    success: {
      title: '整数与浮点数分清了',
      summary: '// 向下取整得到整数，/ 得到浮点数（1.5）。',
    },
  },
  {
    id: 4,
    index: 4,
    label: '第 4 关',
    chapter: '第四章 · 文字接龙',
    title: '把文字接起来',
    concept: '字符串拼接 + 与 str() 转换',
    videoRef: '01:12–01:33',
    videoMoment:
      'b + "ing" 接出 stringing；b + a 却爆出 TypeError；给 a 套上 str(a) 后，输出了 string5。',
    task: '输出两行：第一行 stringing，第二行 string5。',
    hint: [
      '两个字符串可以直接用 + 拼接。',
      '字符串和数字不能直接相加 → TypeError，用 str(a) 把数字变成字符串。',
      'print(b + "ing") 和 print(b + str(a))，其中 a = 3+2，b = "string"。',
    ],
    starter: 'a = 3+2\nb = "string"\nprint(b+a)',
    solution: 'a = 3+2\nb = "string"\nprint(b+"ing")\nprint(b+str(a))',
    goal: { kind: 'output', target: ['stringing', 'string5'] },
    scene: 'stage',
    tokens: ['b + ', '"ing"', 'str(a)', 'print(', ')'],
    knowledge: ['k06', 'k07', 'k08'],
    success: {
      title: '类型转换成功',
      summary: '字符串 + 字符串可以拼接；数字要先用 str() 变成字符串才能拼。',
    },
  },
  {
    id: 5,
    index: 5,
    label: '第 5 关',
    chapter: '第五章 · 字符编号',
    title: '数长度，取字符',
    concept: 'len() 与字符串下标',
    videoRef: '01:33–01:52',
    videoMoment: 'len(b+str(a)) 输出 7；b = a[0] 取出 s，a[2] 取出 r。',
    task: '输出三行：第一行 7，第二行 s，第三行 r。',
    hint: [
      'len() 数出字符串有几个字符。',
      '下标从 0 开始：第 1 个字符是 a[0]，第 3 个是 a[2]。',
      'a = 3+2，b = "string"：print(len(b+str(a)))、print(b[0])、print(b[2])。',
    ],
    starter: 'a = 3+2\nb = "string"\nprint(len(b+str(a)))',
    solution: 'a = 3+2\nb = "string"\nprint(len(b+str(a)))\nprint(b[0])\nprint(b[2])',
    goal: { kind: 'output', target: ['7', 's', 'r'] },
    scene: 'stage',
    tokens: ['b[0]', 'b[2]', 'len(', ')', 'print('],
    knowledge: ['k09', 'k10'],
    success: {
      title: '字符格子找到了',
      summary: 'len() 数长度；下标从 0 开始，a[0] 是第一个字符。',
    },
  },
  {
    id: 6,
    index: 6,
    label: '第 6 关',
    chapter: '第六章 · 让字符排队',
    title: 'for 循环点名',
    concept: 'for 循环遍历字符串',
    videoRef: '01:52–02:00',
    videoMoment: 'for i in a: print(i) 把 string 的每个字符一个接一个打印出来。',
    task: '用 for 循环，把 "string" 的每个字符逐行输出（s、t、r、i、n、g）。',
    hint: [
      'for i in a: 会依次把 a 的每个字符装进 i。',
      '循环体必须缩进 4 个空格。',
      'a = "string" 换行 for i in a: 换行缩进 print(i)。',
    ],
    starter: 'a = "string"\nfor i in a:\nprint(i)',
    solution: 'a = "string"\nfor i in a:\n    print(i)',
    goal: { kind: 'output', target: ['s', 't', 'r', 'i', 'n', 'g'] },
    scene: 'stage',
    tokens: ['for i in a:', '    print(i)', 'print(i)'],
    knowledge: ['k11'],
    success: {
      title: '循环开始转起来了',
      summary: 'for 循环遍历字符串，缩进的循环体每轮执行一次。',
    },
  },
  {
    id: 7,
    index: 7,
    label: '第 7 关',
    chapter: '第七章 · 别让它叫个不停',
    title: '给 while 一个刹车',
    concept: 'while 循环 + upper() 方法',
    videoRef: '02:00–02:28',
    videoMoment:
      'while True 让 BARK 刷屏；火柴人改成 while a.isdigit()，又试了 not a.isprintable()，闹出一串笑话。',
    task: '用 while 循环，让屏幕恰好输出三行 BARK（不能多也不能少）。',
    hint: [
      'while 需要一个计数器 i，每轮执行完让它 +1。',
      'bark 转大写用 a.upper()。',
      'i = 0；while i < 3: 缩进 print(a.upper())；再缩进 i = i + 1。',
    ],
    starter: 'a = "bark"\ni = 0\nwhile i < 3:\n    print(a)\n    i = i + 1',
    solution: 'a = "bark"\ni = 0\nwhile i < 3:\n    print(a.upper())\n    i = i + 1',
    goal: { kind: 'output', target: ['BARK', 'BARK', 'BARK'] },
    scene: 'stage',
    tokens: ['a.upper()', 'i = i + 1', 'while i < 3:', '    print(a.upper())'],
    knowledge: ['k12', 'k13'],
    success: {
      title: '循环有刹车了',
      summary: 'while 的条件要能变成 False；upper() 把字符串变成大写。',
    },
  },
  {
    id: 8,
    index: 8,
    label: '第 8 关',
    chapter: '第八章 · 一排拟声词',
    title: '列表解包炸弹',
    concept: '列表与 print(*list) 解包',
    videoRef: '02:33–02:40',
    videoMoment: "bomb = ['BANG','BOOM','BAM','POW','POOF','PAH']；print(*bomb) 一次全喊出来。",
    task: '把 bomb 列表里的六个词用一行输出：BANG BOOM BAM POW POOF PAH',
    hint: [
      '直接 print(bomb) 会连方括号和引号一起输出。',
      'print(*bomb) 里的 * 把列表拆成一个个参数。',
      '只需把最后一行改成 print(*bomb)。',
    ],
    starter:
      "bomb = ['BANG', 'BOOM', 'BAM', 'POW', 'POOF', 'PAH']\nprint(bomb)",
    solution:
      "bomb = ['BANG', 'BOOM', 'BAM', 'POW', 'POOF', 'PAH']\nprint(*bomb)",
    goal: { kind: 'output', target: ['BANG BOOM BAM POW POOF PAH'] },
    scene: 'stage',
    tokens: ['print(*bomb)', 'print(bomb)', 'bomb'],
    knowledge: ['k14'],
    success: {
      title: '解包成功，炸弹开喊',
      summary: '列表用 [ ] 装多个值；* 解包把列表拆开传给函数。',
    },
  },
  {
    id: 9,
    index: 9,
    label: '终章',
    chapter: '终章 · 让代码画画',
    title: '海龟画出三角形',
    concept: 'import turtle 与海龟绘图',
    videoRef: '02:40–03:05',
    videoMoment:
      'import turtle、t.forward(400)、t.left(135)、t.right(90)……火柴人用代码画出了巨大的几何图形。',
    task: '让海龟画笔画出三条边、首尾相接的三角形（每边至少 120 像素）。',
    hint: [
      '先 import turtle，再用 t = turtle.Turtle() 创建画笔。',
      't.forward(200) 前进画线；t.left(120) 向左转 120 度。',
      '用 for i in range(3): 重复三次“前进 + 左转 120 度”。',
    ],
    starter: 'import turtle\nt = turtle.Turtle()\nt.forward(200)',
    solution:
      'import turtle\nt = turtle.Turtle()\nt.speed("fast")\nfor i in range(3):\n    t.forward(200)\n    t.left(120)',
    goal: { kind: 'turtle', shape: 'triangle', minSides: 3, minSideLength: 120, closed: true },
    scene: 'turtle',
    tokens: ['t.forward(200)', 't.left(120)', 'for i in range(3):', '    '],
    knowledge: ['k15'],
    success: {
      title: '代码画出了图形！',
      summary: 'turtle 用“前进 + 转向”画图；for 循环让三条边自动完成，每次转 120°。',
    },
  },
];

export function getLevel(id) {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[0];
}

export function knowledgeById(id) {
  return KNOWLEDGE_POINTS.find((item) => item.id === id);
}

export function knowledgeForLevel(level) {
  return level.knowledge.map((id) => knowledgeById(id)).filter(Boolean);
}
