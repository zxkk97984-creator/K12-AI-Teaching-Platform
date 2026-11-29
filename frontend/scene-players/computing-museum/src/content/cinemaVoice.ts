export const CINEMA_VOICE = {
  opening: '欢迎来到计算机文明探索馆。我们从一把算盘出发，看看计算机怎样走到今天。',
  transitions: {
    abacus: '先到计算的起源展厅，看看人怎样用算珠记住和计算数字。',
    eniac: '接下来看看电子计算机。电信号代替了机械动作，计算速度大大提高。',
    'logic-lab': '电路也能做判断。我们用两个开关，看看电路怎样表达规则。',
    'ibm-pc': '当计算机走上办公桌，人们开始用键盘和文字命令与它交流。',
    'network-topology': '电脑连在一起之后，一次网页请求是怎样到达远端服务器的？',
    'neural-network': '最后做一个人工智能实验，看看一个神经元怎样根据输入做出判断。',
    'ai-history': '回到中央大厅，沿着人工智能的发展时间线，把这些技术串起来。',
  },
  abacus: [
    '在百位拨起三颗下珠，表示三百。',
    '十位拨下一颗上珠，再拨起一颗下珠，表示六十。',
    '个位拨下一颗上珠，表示五。三档合起来，就是三百六十五。',
  ],
  eniacWiring: {
    'p0-a1i': '第一根线把程序脉冲送给第一个累加器，让它开始工作。',
    'a1o-a2i': '第二根线把第一个累加器的输出送给第二个累加器。',
    'clk-pci': '第三根线接通时钟和程序控制，让各个部件按节拍配合。',
  },
  eniacRun: '现在启动计算。电子管接连亮起，机器正在算二十一加三十四。',
  eniacResult: '数码管显示五十五。早期的程序员要靠这些插线来安排计算步骤。',
  logic: {
    neither: '先选与门。两个输入都是零，输出灯不亮。',
    first: '打开第一个开关。只有一个输入为一，灯还是不亮。',
    both: '再打开第二个开关。两个输入都为一，灯才亮。这就是与门。',
    bits: '再看二进制。我们依次打开代表八、二和一的开关。',
    result: '亮起的三位组成一零一一。八加二再加一，等于十一。',
  },
  pc: {
    power: '按下电源，等待电脑启动。屏幕上的提示符表示它已经在等命令了。',
    directory: '输入 DIR，列出电脑里的文件。我们找到了说明文件。',
    readme: '输入 TYPE 和文件名，屏幕就会显示说明文件的内容。',
    run: '输入 RUN DEMO，启动演示程序。早期用户得记住这些命令。',
  },
  network: [
    '先从电脑出发，把网络请求交给家里的路由器。',
    '路由器先请 DNS 查询网站名称对应的网络地址。',
    '查询结果回到路由器。现在我们知道请求要送到哪儿了。',
    '路由器把网页请求交给运营商的网络，继续往外转发。',
    '请求到达网站服务器。服务器收到请求，就可以把网页数据送回来了。',
  ],
  neuron: [
    '把两个输入的权重都设为一，偏置设为负零点五。两个输入都关着，输出是零。',
    '打开第一个输入。加权和越过零，输出灯亮了。',
    '只打开第二个输入，灯也会亮。任意一个输入为一，输出就为一，这就是或逻辑。',
  ],
  closing: '七站讲解结束了。现在你可以自由参观，亲手试试刚才看过的实验。',
} as const;

export const CINEMA_VOICE_TEXTS = [
  CINEMA_VOICE.opening,
  ...Object.values(CINEMA_VOICE.transitions),
  ...CINEMA_VOICE.abacus,
  ...Object.values(CINEMA_VOICE.eniacWiring),
  CINEMA_VOICE.eniacRun,
  CINEMA_VOICE.eniacResult,
  ...Object.values(CINEMA_VOICE.logic),
  ...Object.values(CINEMA_VOICE.pc),
  ...CINEMA_VOICE.network,
  ...CINEMA_VOICE.neuron,
  CINEMA_VOICE.closing,
];
