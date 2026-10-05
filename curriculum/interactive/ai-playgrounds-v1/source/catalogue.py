"""Original, synthetic AI-literacy activities; canonical authoring data."""
STAGES = {
    'PRIMARY_LOWER': ('小学低段', 'primary-ai', 'ch-003-lower', '#2167b3', '#fff4cf'),
    'PRIMARY_UPPER': ('小学高段', 'primary-unplugged', 'ch-001-upper', '#2b5e94', '#e7f1fa'),
    'JUNIOR': ('初中', 'junior-python', 'ch-005-main', '#805c20', '#fff2d8'),
    'SENIOR': ('高中', 'senior-algorithms', 'ch-008-main', '#234663', '#e7f0f8'),
}
ACTIVITIES = []
def add(key, stage, title, kind, summary, knowledge, rounds=None, purpose='GAME', **options):
    ACTIVITIES.append(dict(key=key, stage=stage, title=title, kind=kind, summary=summary,
                           knowledge=knowledge, rounds=rounds or [], purpose=purpose, **options))

add('game-pattern-garden', 'PRIMARY_LOWER', '图案花园·帮机器人找规律', 'pattern',
    '观察图形队列，为机器人补上下一张图卡；三关认识观察、预测和检查。',
    ['模式识别', '观察与预测', '人工核验'], [
        dict(sequence=['circle','square','circle','square'], choices=['circle','square','star'], target='circle', hint='圆圆、方方交替出现。'),
        dict(sequence=['star','star','circle','star','star'], choices=['circle','square','star'], target='circle', hint='每两颗星星后面跟一个圆。'),
        dict(sequence=['circle','square','star','circle','square'], choices=['circle','square','star'], target='star', hint='三个图案一组，看看这一组少了谁。'),
    ], discovery='根据已有例子可以提出预测，但要检查规律。这里按预设重复规则演示，并没有训练真正的 AI。')
add('game-robot-postman', 'PRIMARY_LOWER', '机器人邮递员·排好送信指令', 'route',
    '把方向按钮排成一串指令，带机器人绕开障碍送到信箱；走错后可以撤回重试。',
    ['指令与顺序', '机器人', '调试'], [
        dict(start=0, goal=8, walls=[4], hint='从左上角出发，绕开中间的石头。'),
        dict(start=2, goal=6, walls=[4], hint='这次从右上角出发，信箱在左下角。'),
        dict(start=6, goal=2, walls=[4], hint='反过来走时，方向也要重新想一想。'),
    ], discovery='机器人按指令行动，指令的顺序很重要。按规则执行的程序不等于会学习的 AI。')
add('game-shape-labels', 'PRIMARY_LOWER', '图卡整理员·给样例贴标签', 'labels',
    '为不同颜色的图卡贴上形状标签，不被颜色干扰；认识标签和样例的关系。',
    ['数据标签', '特征', '标签质量'], [
        dict(cards=['circle','square','circle'], colors=['#e98b6f','#e98b6f','#6f9ed0'], hint='只看形状：圆形贴“圆圆族”，有角贴“角角族”。'),
        dict(cards=['triangle','circle','square'], colors=['#86b49c','#e5bc64','#e5bc64'], hint='三角形和正方形都有角，它们可以放进同一类。'),
        dict(cards=['star','circle','triangle'], colors=['#6f9ed0','#6f9ed0','#e98b6f'], hint='同样的颜色不一定有同样的形状。'),
    ], discovery='标签告诉计算机我们想分的类别。标签要一致、准确，颜色不同也可能属于同一类。')
add('game-binary-lanterns', 'PRIMARY_UPPER', '二进制灯笼·点亮数字密码', 'bits',
    '切换四盏数值灯笼，用 0 和 1 表示指定数字；在三关中理解二进制位权。',
    ['二进制', '位权', '信息表示'], [dict(target=10),dict(target=7),dict(target=13)],
    discovery='亮灯表示 1，熄灯表示 0；把亮着的 8、4、2、1 相加，就得到数字。计算机用比特表示数据，编码本身不是智能。')
DOCUMENTS = [
    dict(title='花园机器人', words=['传感器','土壤','浇水'], text='机器人可以读取土壤湿度传感器。根据输入和规则，它判断是否需要浇水。'),
    dict(title='智能书架', words=['兴趣','推荐','图书'], text='推荐系统可以比较兴趣和图书特征。推荐结果依赖选定的特征，也需要保留不同内容的选择。'),
    dict(title='安全上网', words=['隐私','账号','核验'], text='账号和个人信息需要保护。面对未经核验的 AI 回答，要寻找可靠来源，不直接透露隐私。'),
]
add('game-keyword-library', 'PRIMARY_UPPER', '关键词寻宝·找到可靠的资料页', 'retrieval',
    '选关键词、查看检索排序，再找到对应的资料；体验搜索如何帮助我们核验信息。',
    ['关键词检索', '信息核验', '来源'], [
        dict(target=0, hint='寻找“机器人怎样根据湿度浇水”的资料，至少选两个相关关键词。'),
        dict(target=1, hint='寻找“怎样按阅读兴趣找书”的资料，至少选两个相关关键词。'),
        dict(target=2, hint='寻找“保护账号信息、检查 AI 回答”的资料，至少选两个相关关键词。'),
    ], documents=DOCUMENTS, discovery='关键词重合是一种简单检索方法；它不会像语言模型一样理解所有意思。找到资料后，还要阅读内容和来源。')
add('game-book-recommender', 'PRIMARY_UPPER', '推荐书屋·调一调兴趣天平', 'recommend',
    '调整科学与故事的兴趣权重，看三本书如何重新排序；发现推荐是怎样受设置影响的。',
    ['推荐系统', '特征与权重', '信息多样性'], [
        dict(target=0, hint='让“机器人实验室”排到第一位。'),
        dict(target=1, hint='让“星星的故事”排到第一位。'),
        dict(target=2, hint='同时兼顾科学和故事，让“宇宙探险记”排到第一位。'),
    ], books=[dict(title='机器人实验室',features=[5,1]),dict(title='星星的故事',features=[1,5]),dict(title='宇宙探险记',features=[4,4])],
    discovery='这里用“兴趣权重 × 图书特征”求和排序，是简化推荐。排名会随设置改变，不代表这本书一定最适合你。')
POINTS = [[4,4.1,'B'],[3,4,'A'],[5,4,'A'],[4,6,'B'],[7,4,'B']]
add('game-neighbor-rescue', 'JUNIOR', '邻居救援队·让模型听谁的', 'neighbors',
    '改变邻居数，比较附近样例的类别投票；观察一个近邻与多个近邻的不同判断。',
    ['K 近邻', '距离', '多数投票'], [
        dict(points=POINTS,query=[4,4],target='A',hint='最近的一个是 B，但附近另有两个 A。让判断变为 A。'),
        dict(points=[[6,6.1,'A'],[5,6,'B'],[7,6,'B'],[6,8,'A'],[9,6,'A']],query=[6,6],target='B',hint='比较 1、3、5 个邻居的投票，让判断变为 B。'),
        dict(points=[[2,2.1,'B'],[1,2,'A'],[3,2,'A'],[2,4,'A'],[5,2,'B']],query=[2,2],target='A',hint='这次多数附近样例支持 A，找出合适的邻居数。'),
    ], discovery='K 近邻按特征距离选样例、按类别投票；K 改变可能改变预测。本页只有两个等尺度特征，真实数据还要考虑尺度和噪声。')
add('game-binary-bookshelf', 'JUNIOR', '有序书架·二分查找挑战', 'search',
    '在有序编号中试探中点，选择保留哪一半，记录每一次比较并找到目标。',
    ['二分查找', '有序数据', '搜索效率'], [dict(target=21),dict(target=5),dict(target=29)],
    discovery='在有序数据中，一次比较可以排除一半候选。数据没排好序时，不能直接套用二分查找。')
add('game-message-gate', 'JUNIOR', '消息守门员·别把正常消息拦住', 'threshold',
    '调整合成消息的拦截阈值，比较误报和漏报，完成三种不同的守门任务。',
    ['分类阈值', '误报与漏报', '模型核验'], [
        dict(scores=[[.1,0],[.3,0],[.65,1],[.8,1]],maxFP=0,maxFN=0,hint='同时保住两条正常消息、拦住两条风险消息。'),
        dict(scores=[[.15,0],[.45,0],[.55,1],[.9,1]],maxFP=0,maxFN=0,hint='这次正常和风险分数更接近，仔细调节阈值。'),
        dict(scores=[[.2,0],[.6,0],[.5,1],[.85,1]],maxFP=1,maxFN=0,hint='分数发生重叠：优先不漏掉风险消息，最多允许一条误报。'),
    ], discovery='阈值越低通常拦截越多，但可能误报；阈值越高可能漏报。合成分数不是真实诈骗判断，也不是校准概率。')
add('game-evaluation-station', 'SENIOR', '模型检验站·选对评价目标', 'threshold',
    '在相同合成样例上切换评价要求，调整阈值，权衡误报、漏报和不同指标。',
    ['精确率', '召回率', '分类评价'], [
        dict(scores=[[.1,0],[.2,0],[.35,0],[.5,0],[.6,0],[.4,1],[.7,1],[.9,1]],maxFP=3,maxFN=0,hint='第一关优先召回：不漏掉任一正例，允许最多三次误报。'),
        dict(scores=[[.1,0],[.3,0],[.55,0],[.7,0],[.6,1],[.85,1],[.95,1]],maxFP=0,maxFN=1,hint='第二关优先精确：没有误报，同时至少找到三个正例中的两个。'),
        dict(scores=[[.1,0],[.35,0],[.52,0],[.4,1],[.65,1],[.9,1]],maxFP=1,maxFN=0,hint='第三关综合限制：不漏报，并把误报控制在一次以内。'),
    ], discovery='不同目标可能需要不同阈值。准确率不能单独代表效果，尤其是类别不均衡时；分母为零时指标应标为未定义。')
FIT_CASES = [
    dict(train=[[0,1],[1,3.3],[2,4.6],[3,7.4],[4,9]],test=[[.5,2],[1.5,4],[2.5,6],[3.5,8],[5,11]],hint='有噪声的直线数据：比较至少两种模型，再选新数据误差最低的一种。'),
    dict(train=[[0,0],[1,1],[2,4],[3,9],[4,16]],test=[[.5,.25],[1.5,2.25],[2.5,6.25],[3.5,12.25]],hint='这次规律是曲线：复杂模型不一定更差，用验证数据来判断。'),
    dict(train=[[0,2.1],[1,2.9],[2,4.2],[3,4.8],[4,6.1]],test=[[.5,2.5],[1.5,3.5],[2.5,4.5],[3.5,5.5],[5,7]],hint='再次遇到带噪声的数据：训练误差低，就一定能选它吗？'),
]
add('game-generalization-cup', 'SENIOR', '泛化挑战杯·谁能应对新数据', 'fit',
    '比较线性拟合、最近样例与插值模型，依据验证误差选择模型，而非只看训练表现。',
    ['训练与验证', '泛化', '过拟合'], FIT_CASES,
    discovery='选模型时要比较没有参与拟合的数据。插值模型可以完美经过训练点，但新数据误差未必小；某些真实规律也确实需要曲线模型。')
add('game-data-split-keeper', 'SENIOR', '数据分组守门员·挡住信息泄漏', 'split',
    '把同来源的样例分配到训练或验证区，避免同组泄漏，同时保留两类样例。',
    ['数据划分', '数据泄漏', '类别覆盖'], [
        dict(groups=['设备甲','设备乙','设备丙','设备丁'],hint='同一设备的两次观测必须留在同一区；训练和验证都需要 A、B 两类。'),
        dict(groups=['拍摄批次一','拍摄批次二','拍摄批次三','拍摄批次四'],hint='同批次照片不能跨两区；两边都应至少有两组、覆盖两类。'),
        dict(groups=['来源一','来源二','来源三','来源四'],hint='使用来源分组，避免同源样例让验证表现过于乐观。'),
    ], discovery='按样本随机划分有时仍会泄漏同来源信息。分组划分只是防泄漏的一种方法，还需要结合时间、任务和数据来源检查。')
add('lab-classification-boundary', 'JUNIOR', '浇水判断实验·移动分类边界', 'threshold',
    '移动需要浇水的判定阈值，看合成样例的预测和混淆矩阵如何变化，记录两次观察。',
    ['分类边界', '阈值', '误报与漏报'], purpose='EXPERIMENT',
    scores=[[.1,0],[.25,0],[.45,0],[.55,1],[.7,1],[.9,1]],
    discovery='模型分数只是简化输入，标签由合成样例预先给定。观察阈值变化，而不是把本页当成真实植物养护建议。')
add('lab-neighbor-map', 'JUNIOR', '邻居地图实验·距离怎样影响预测', 'neighbors',
    '改变待分类点的两个特征和邻居数，在坐标图与距离表中观察投票结果。',
    ['K 近邻', '欧氏距离', '特征尺度'], purpose='EXPERIMENT',points=POINTS,
    discovery='横纵轴是等尺度的合成特征。移动点会改变最近邻，改变 K 会改变投票；真实应用必须检查特征尺度和距离的适用性。')
add('lab-sample-variety', 'JUNIOR', '样例多样性实验·颜色会误导模型吗', 'bias',
    '给形状分类模型补充不同颜色的样例，测试四张独立图卡，比较同一模型的变化。',
    ['样本代表性', '特征偏差', '测试集'], purpose='EXPERIMENT',
    discovery='最近邻模型同时观察颜色和形状，颜色特征被刻意赋予较大尺度。样例单一会造成错误，补充样例在本教学数据上有效，不保证真实模型永远正确。')
add('lab-gradient-path', 'SENIOR', '梯度下降实验·步长与收敛轨迹', 'descent',
    '在 f(x)=(x−3)² 上调节初值、步长与迭代次数，对照计算值和目标函数轨迹。',
    ['梯度下降', '学习率', '收敛与振荡'], purpose='EXPERIMENT',
    discovery='本页逐步计算 x下一步=x−α·2(x−3)。对该二次函数，0<α<1 时收敛，α=1 时通常振荡，α>1 时通常发散；其他目标函数的稳定条件可能不同。')
add('lab-model-complexity', 'SENIOR', '模型复杂度实验·训练好还是泛化好', 'fit',
    '切换直线与曲线数据，对比三个实际计算模型的训练和验证均方误差。',
    ['模型复杂度', '均方误差', '泛化'], purpose='EXPERIMENT',cases=FIT_CASES,
    discovery='这些是有限合成样例的数值实验，不是对模型优劣的普遍证明。选择模型看验证数据，也要检查划分方式和任务目标。')
add('lab-imbalanced-metrics', 'SENIOR', '少数类检测实验·准确率之外还有什么', 'threshold',
    '在正例较少的合成检测数据中调节阈值，比较混淆矩阵、精确率、召回率与准确率。',
    ['类别不均衡', '混淆矩阵', '精确率与召回率'], purpose='EXPERIMENT',
    scores=[[.05,0],[.08,0],[.1,0],[.15,0],[.18,0],[.2,0],[.25,0],[.3,0],[.35,0],[.4,0],[.45,0],[.5,0],[.55,0],[.6,0],[.75,0],[.4,1],[.65,1],[.9,1]],
    discovery='十八个样例中只有三个正例，全部判负也能得到较高准确率，但召回率为零。指标需要结合类别比例与误判代价解释。')

# Bind each activity to a relevant existing chapter; do not create duplicate courses.
LINKS = {
    'game-robot-postman': ('primary-ai', 'ch-010-lower'),
    'game-keyword-library': ('primary-ai', 'ch-014-upper'),
    'game-book-recommender': ('primary-ai', 'ch-012-upper'),
    'game-neighbor-rescue': ('junior-algorithms', 'ch-010-main'),
    'game-binary-bookshelf': ('junior-algorithms', 'ch-001-main'),
    'game-message-gate': ('junior-ml', 'ch-002-main'),
    'lab-classification-boundary': ('junior-ml', 'ch-002-main'),
    'lab-neighbor-map': ('junior-algorithms', 'ch-010-main'),
    'lab-sample-variety': ('junior-ml', 'ch-002-main'),
    'game-evaluation-station': ('senior-ml', 'ch-003-main'),
    'game-generalization-cup': ('senior-ml', 'ch-002-main'),
    'game-data-split-keeper': ('senior-ml', 'ch-002-main'),
    'lab-gradient-path': ('senior-deep-learning', 'ch-011-main'),
    'lab-model-complexity': ('senior-ml', 'ch-002-main'),
    'lab-imbalanced-metrics': ('senior-ml', 'ch-003-main'),
}
