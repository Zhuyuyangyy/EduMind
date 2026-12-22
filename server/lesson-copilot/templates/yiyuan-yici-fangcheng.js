// 手写离线模板：人教版 七年级上册「一元一次方程」
// 只引用 curriculum/math-2022.json 中已收录的条目 id；例题答案由测试代入 check.equation 自动核算。

export const CHAPTER_KEYWORDS = ['一元一次方程', 'Linear equations', 'linear equations', 'Linear equation', 'linear equation']

export const objectives = [
  {
    id: 'O1',
    dimension: '知识与建模',
    text: '能根据现实情境理解方程的意义，从实际问题中找出等量关系，设未知数列出一元一次方程。',
    curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'],
  },
  {
    id: 'O2',
    dimension: '概念理解',
    text: '理解方程的解的意义，会通过代入检验一个数是否为方程的解，并能对方程的解进行估计。',
    curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'],
  },
  {
    id: 'O3',
    dimension: '技能与运算',
    text: '掌握等式的基本性质，能依据等式的基本性质通过移项、合并同类项、去括号、去分母解一元一次方程。',
    curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01', 'M22-4-GOAL-01'],
  },
  {
    id: 'O4',
    dimension: '模型观念',
    text: '能根据具体问题的实际意义检验方程的解是否合理，体会算术方法与列方程方法的差异，初步建立模型观念。',
    curriculumIds: ['M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02', 'M22-4-ALG-EQ-TIP-01', 'M22-4-GOAL-01'],
  },
]

export const keyPoints = [
  { text: '等式的基本性质及其在解方程中的依据作用', curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
  { text: '一元一次方程的一般解法步骤：去分母、去括号、移项、合并同类项、系数化为1', curriculumIds: ['M22-4-ALG-EQ-02'] },
  { text: '从实际问题中找等量关系并列出方程', curriculumIds: ['M22-4-ALG-EQ-01'] },
]

export const difficulties = [
  {
    text: '从文字情境中分析数量关系、找出等量关系',
    strategy: '用线段图/表格梳理已知量、未知量，先用算术思路说一遍，再改写为方程，对比两种思路。',
    curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-TIP-01'],
  },
  {
    text: '去分母时漏乘不含分母的项、去括号或移项时符号出错',
    strategy: '每一步变形都要求学生说出所依据的等式性质，并用“代入原方程”自查。',
    curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'],
  },
  {
    text: '求出解后忽略实际意义（如人数、件数须为正整数）',
    strategy: '把“检验”作为固定步骤写进解题格式。',
    curriculumIds: ['M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02'],
  },
]

export const activities = [
  {
    id: 'A1', phase: '情境导入', title: '买笔记本：算术与方程两种思路', durationMin: 5,
    description: '呈现“付20元找回2元，每本3元，买了几本”情境，请学生先用算术方法求解，再尝试设未知数列式，比较两种思路。',
    objectiveIds: ['O1', 'O4'],
  },
  {
    id: 'A2', phase: '探究新知', title: '天平实验探究等式的基本性质', durationMin: 10,
    description: '借助天平（实物或动画），观察两边同时加减同一个量、同时乘除同一个不为0的数后是否仍平衡，小组归纳等式的基本性质。',
    objectiveIds: ['O3'],
  },
  {
    id: 'A3', phase: '例题精讲', title: '依据等式性质逐步解方程', durationMin: 12,
    description: '教师示范例题，学生口述每一步变形依据；随后学生独立完成含括号、分母的方程，同桌互查并代入检验。',
    objectiveIds: ['O2', 'O3'],
  },
  {
    id: 'A4', phase: '应用建模', title: '分练习本：列方程并检验合理性', durationMin: 10,
    description: '小组合作完成分配类实际问题：找等量关系、列方程、求解，并讨论“解是否符合实际意义”。',
    objectiveIds: ['O1', 'O4'],
  },
  {
    id: 'A5', phase: '小结与反思', title: '解题流程图与易错点清单', durationMin: 5,
    description: '学生绘制“审题—设元—列方程—解方程—检验—作答”流程图，并写下本节课自己最容易出错的一步。',
    objectiveIds: ['O2', 'O3', 'O4'],
  },
]

export const examples = [
  {
    id: 'E1', level: 'core',
    problem: '一种笔记本每本3元，小明买了若干本，付了20元，找回2元。小明买了几本？',
    solution: '设小明买了x本。等量关系：付款 − 找回 = 总价，得 3x + 2 = 20。解得 3x = 18，x = 6。检验：6为正整数，符合题意。答：买了6本。',
    check: { equation: '3*x + 2 = 20', solution: 6 },
    curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'],
  },
  {
    id: 'E2', level: 'core',
    problem: '解方程：5x − 3 = 2x + 9',
    solution: '移项（等式两边同时加3、减2x）：5x − 2x = 9 + 3；合并同类项：3x = 12；系数化为1（两边同除以3）：x = 4。',
    check: { equation: '5*x - 3 = 2*x + 9', solution: 4 },
    curriculumIds: ['M22-4-ALG-EQ-02'],
  },
  {
    id: 'E3', level: 'core',
    problem: '解方程：(x + 1)/2 − (2x − 1)/3 = 1',
    solution: '去分母（两边同乘6）：3(x + 1) − 2(2x − 1) = 6；去括号：3x + 3 − 4x + 2 = 6；移项合并：−x = 1；x = −1。',
    check: { equation: '(x + 1)/2 - (2*x - 1)/3 = 1', solution: -1 },
    curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'],
  },
  {
    id: 'E4', level: 'core',
    problem: '把一批练习本分给某班学生，如果每人分3本，则剩余20本；如果每人分4本，则还缺25本。这个班有多少名学生？',
    solution: '设有x名学生。练习本总数不变：3x + 20 = 4x − 25，解得 x = 45。检验：45为正整数，且总数3×45+20=155本，符合实际意义。答：有45名学生。',
    check: { equation: '3*x + 20 = 4*x - 25', solution: 45 },
    curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02'],
  },
]

// 按学情追加的例题
export const scaffoldExample = {
  id: 'E0', level: 'scaffold',
  problem: '解方程：x + 5 = 12，并说出每一步的依据。',
  solution: '等式两边同时减5（等式的基本性质1）：x = 7。代入检验：7 + 5 = 12，成立。',
  check: { equation: 'x + 5 = 12', solution: 7 },
  curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-01'],
}

export const challengeExample = {
  id: 'E5', level: 'challenge',
  problem: '某工程甲队单独做需12天完成，乙队单独做需18天完成。两队合作若干天后，甲队离开，乙队又单独做了3天完成全部工程。两队合作了几天？',
  solution: '设合作x天。工作总量为1：x/12 + x/18 + 3/18 = 1，两边同乘36：3x + 2x + 6 = 36，x = 6。检验：6天为正数且合作量 6/12 + 6/18 = 5/6 < 1，符合实际。答：合作了6天。',
  check: { equation: 'x/12 + x/18 + 3/18 = 1', solution: 6 },
  curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-08'],
}
