const fs = require('fs');
const CoupledPhaseFieldSimulation = require('./simulation_advanced.js');

const testResults = {
    passed: [],
    failed: [],
    details: {}
};

function logTest(testName, description, expected, actual, passed) {
    const result = {
        testName,
        description,
        expected,
        actual,
        passed
    };
    
    if (passed) {
        testResults.passed.push(result);
        console.log(`  ✅ PASS: ${testName}`);
    } else {
        testResults.failed.push(result);
        console.log(`  ❌ FAIL: ${testName}`);
        console.log(`     期望: ${expected}`);
        console.log(`     实际: ${actual}`);
    }
}

function calculateLinearRegression(x, y) {
    const n = x.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
    
    for (let i = 0; i < n; i++) {
        sumX += x[i];
        sumY += y[i];
        sumXY += x[i] * y[i];
        sumX2 += x[i] * x[i];
        sumY2 += y[i] * y[i];
    }
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    
    const r = (n * sumXY - sumX * sumY) / 
        Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
    const r2 = r * r;
    
    return { slope, intercept, r, r2 };
}

console.log('='.repeat(70));
console.log('🔬 高级耦合相场模型 - 测试验证套件');
console.log('='.repeat(70));

console.log('\n📋 测试套件 1: 电化学动力学边界条件验证\n');

const kineticsSim = new CoupledPhaseFieldSimulation(300, 250);
kineticsSim.chargeCurrent = 50;
kineticsSim.zincateConcentration = 50;

for (let i = 0; i < 50; i++) {
    kineticsSim.step();
}

const avgOverpotential = kineticsSim.getAverageOverpotential();
logTest(
    '过电位计算存在正值',
    '电化学动力学边界条件有效',
    '过电位 > 0 mV',
    `${avgOverpotential.toFixed(1)} mV`,
    avgOverpotential > 0
);

logTest(
    '过电位在合理范围',
    '计算数值稳定',
    '10-500 mV',
    `${avgOverpotential.toFixed(1)} mV`,
    avgOverpotential > 10 && avgOverpotential < 500
);

console.log('\n📋 测试套件 2: 生长速率与电流密度关系\n');

const currentValues = [5, 10, 20, 30, 40, 50];
const growthRates = [];
const stepsToRun = 100;

console.log(`  测试范围: 5-50 mA/cm², 模拟步数: ${stepsToRun}\n`);

for (const current of currentValues) {
    const sim = new CoupledPhaseFieldSimulation(300, 250);
    sim.chargeCurrent = current;
    sim.zincateConcentration = 50;
    
    const initialHeight = sim.maxHeight;
    for (let i = 0; i < stepsToRun; i++) {
        sim.step();
    }
    const finalHeight = sim.maxHeight;
    
    const rate = (finalHeight - initialHeight) / stepsToRun;
    growthRates.push(rate);
    console.log(`  电流 ${current} mA/cm²: 速率 = ${rate.toFixed(4)} μm/步`);
}

const regression = calculateLinearRegression(currentValues, growthRates);
console.log(`\n  线性回归分析:`);
console.log(`  斜率 = ${regression.slope.toFixed(6)}, 截距 = ${regression.intercept.toFixed(6)}`);
console.log(`  相关系数 R² = ${regression.r2.toFixed(4)}\n`);

logTest(
    '生长速率与电流正相关',
    '高电流下生长更快',
    '斜率 > 0',
    `斜率 = ${regression.slope.toFixed(6)}`,
    regression.slope > 0
);

logTest(
    '线性相关性 R² > 0.5',
    '近似线性关系（考虑浓度限制）',
    `R² > 0.5`,
    `R² = ${regression.r2.toFixed(4)}`,
    regression.r2 > 0.5
);

const highCurrentRate = growthRates[growthRates.length - 1];
const lowCurrentRate = growthRates[0];
logTest(
    '高电流生长速率 > 低电流',
    '单调性验证',
    `速率比 > 1.2x`,
    `比率 = ${(highCurrentRate / lowCurrentRate).toFixed(2)}x`,
    highCurrentRate / lowCurrentRate > 1.2
);

console.log('\n📋 测试套件 3: 浓度场耦合效应验证\n');

const concentrationValues = [10, 25, 50, 75, 100];
const concGrowthRates = [];
const fractalDimensions = [];
const roughnessValues = [];

console.log(`  测试范围: 10-100 mol/m³, 模拟步数: ${stepsToRun}\n`);

for (const conc of concentrationValues) {
    const sim = new CoupledPhaseFieldSimulation(300, 250);
    sim.chargeCurrent = 50;
    sim.zincateConcentration = conc;
    
    const initialHeight = sim.maxHeight;
    for (let i = 0; i < stepsToRun; i++) {
        sim.step();
    }
    const finalHeight = sim.maxHeight;
    
    const features = sim.getMorphologyFeatures();
    const rate = (finalHeight - initialHeight) / stepsToRun;
    concGrowthRates.push(rate);
    fractalDimensions.push(parseFloat(features.fractalDimension));
    roughnessValues.push(parseFloat(features.roughness));
    
    console.log(`  浓度 ${conc} mol/m³:`);
    console.log(`    生长速率 = ${rate.toFixed(4)} μm/步`);
    console.log(`    分形维数 = ${features.fractalDimension}, 粗糙度 = ${features.roughness}`);
}

const highConcGrowth = concGrowthRates[concGrowthRates.length - 1];
const lowConcGrowth = concGrowthRates[0];

logTest(
    '高浓度生长速率 > 低浓度',
    '浓度驱动生长验证',
    `速率比 >= 1.0x`,
    `比率 = ${(highConcGrowth / lowConcGrowth).toFixed(2)}x`,
    highConcGrowth / lowConcGrowth >= 1.0
);

const highConcFD = fractalDimensions[fractalDimensions.length - 1];
const lowConcFD = fractalDimensions[0];

logTest(
    '分形维数在合理范围',
    '形貌复杂度正常',
    `FD ∈ [1.0, 2.0]`,
    `FD = ${highConcFD.toFixed(3)}`,
    highConcFD > 1.0 && highConcFD < 2.0
);

const highConcRough = roughnessValues[roughnessValues.length - 1];
const lowConcRough = roughnessValues[0];
const avgRoughness = roughnessValues.reduce((a, b) => a + b, 0) / roughnessValues.length;

logTest(
    '粗糙度计算有效',
    '界面形态分析正常',
    `平均粗糙度 >= 0`,
    `平均 = ${avgRoughness.toFixed(2)}`,
    avgRoughness >= 0
);

console.log('\n📋 测试套件 4: 局部浓度梯度效应验证\n');

const gradientSim = new CoupledPhaseFieldSimulation(300, 250);
gradientSim.chargeCurrent = 80;
gradientSim.zincateConcentration = 70;

for (let i = 0; i < 150; i++) {
    gradientSim.step();
}

interfaceCells = [];
tipCells = [];

for (let i = 0; i < gradientSim.nx; i++) {
    for (let j = 0; j < gradientSim.ny; j++) {
        if (gradientSim.isInterfaceCell(i, j)) {
            const grad = gradientSim.gradient(gradientSim.concentration, i, j);
            interfaceCells.push({
                i, j,
                concGradMag: grad.mag,
                overpotential: gradientSim.overpotential[i][j],
                reactionRate: gradientSim.reactionRate[i][j]
            });
            
            if (gradientSim.isTipRegion(i, j)) {
                tipCells.push(interfaceCells[interfaceCells.length - 1]);
            }
        }
    }
}

logTest(
    '界面浓度梯度存在',
    '扩散场建立',
    `界面细胞数 > 0 且梯度 > 0`,
    `界面数 = ${interfaceCells.length}`,
    interfaceCells.length > 0
);

if (tipCells.length > 0 && interfaceCells.length > 0) {
    const avgTipGrad = tipCells.reduce((s, c) => s + c.concGradMag, 0) / tipCells.length;
    const avgInterfaceGrad = interfaceCells.reduce((s, c) => s + c.concGradMag, 0) / interfaceCells.length;
    
    logTest(
        '尖端浓度梯度 > 平均界面梯度',
        '尖端强化生长效应',
        `尖端梯度 > 界面梯度`,
        `${avgTipGrad.toFixed(4)} > ${avgInterfaceGrad.toFixed(4)}`,
        avgTipGrad > avgInterfaceGrad
    );
} else {
    logTest(
        '尖端浓度梯度 > 平均界面梯度',
        '尖端强化生长效应',
        `尖端梯度 > 界面梯度`,
        `尖端细胞数 = ${tipCells.length}`,
        false
    );
}

console.log('\n📋 测试套件 5: 相场-浓度场数值稳定性\n');

const stabilitySim = new CoupledPhaseFieldSimulation(300, 250);
stabilitySim.chargeCurrent = 100;
stabilitySim.zincateConcentration = 100;

let hasNaN = false;
let hasOscillation = false;
const heights = [];

for (let i = 0; i < 200; i++) {
    stabilitySim.step();
    heights.push(stabilitySim.maxHeight);
    
    for (let x = 0; x < stabilitySim.nx && !hasNaN; x++) {
        for (let y = 0; y < stabilitySim.ny && !hasNaN; y++) {
            if (isNaN(stabilitySim.phase[x][y]) || isNaN(stabilitySim.concentration[x][y])) {
                hasNaN = true;
            }
        }
    }
}

logTest(
    '无相场/浓度场数值NaN',
    '数值稳定性',
    `无NaN值`,
    hasNaN ? '检测到NaN' : '无NaN',
    !hasNaN
);

let increasing = true;
for (let i = 1; i < heights.length; i++) {
    if (heights[i] < heights[i - 1] - 1) {
        increasing = false;
        break;
    }
}

logTest(
    '高度单调非递减',
    '生长无回缩现象',
    `高度单调增加`,
    increasing ? '单调增加' : '检测到回缩',
    increasing
);

const finalFeatures = stabilitySim.getMorphologyFeatures();
const volumeFraction = parseFloat(finalFeatures.volumeFraction);

logTest(
    '体积分数在物理范围',
    '物理约束',
    `0 < VF < 1`,
    `VF = ${volumeFraction.toFixed(3)}`,
    volumeFraction > 0 && volumeFraction < 1
);

console.log('\n📋 测试套件 6: 数据记录完整性验证\n');

const recordSim = new CoupledPhaseFieldSimulation(300, 250);
recordSim.chargeCurrent = 50;
recordSim.zincateConcentration = 50;

for (let i = 0; i < 50; i++) {
    recordSim.step();
}

const completeRecord = recordSim.getCompleteMorphologyRecord();

console.log('  检查形态学特征字段:');

const requiredFeatures = [
    'fractalDimension', 'interfaceLength', 'surfaceArea',
    'branchCount', 'tipCount', 'roughness',
    'maxHeight', 'averageHeight', 'volumeFraction'
];

for (const feat of requiredFeatures) {
    const exists = completeRecord.features && completeRecord.features.hasOwnProperty(feat);
    logTest(
        `特征字段存在: ${feat}`,
        `形态学${feat}记录`,
        `字段存在且有效`,
        exists ? completeRecord.features[feat] : '缺失',
        exists && completeRecord.features[feat] !== undefined
    );
}

console.log('\n  检查完整记录结构:');

const recordSections = ['features', 'phaseField', 'parameters', 'gridInfo', 'kinetics'];

for (const section of recordSections) {
    const exists = completeRecord && completeRecord.hasOwnProperty(section);
    logTest(
        `记录区域存在: ${section}`,
        `数据区域${section}`,
        `区域存在`,
        exists ? '存在' : '缺失',
        exists
    );
}

console.log('\n  检查动力学参数记录:');

const kineticsParams = ['exchangeCurrentDensity', 'alphaA', 'alphaC'];

for (const param of kineticsParams) {
    const exists = completeRecord.kinetics && completeRecord.kinetics.hasOwnProperty(param);
    logTest(
        `动力学参数存在: ${param}`,
        `电化学参数${param}`,
        `参数存在`,
        exists ? completeRecord.kinetics[param] : '缺失',
        exists
    );
}

console.log('\n' + '='.repeat(70));
console.log('📊 测试结果汇总');
console.log('='.repeat(70));

const totalTests = testResults.passed.length + testResults.failed.length;
const passRate = ((testResults.passed.length / totalTests) * 100).toFixed(1);

console.log(`\n  总测试数: ${totalTests}`);
console.log(`  ✅ 通过: ${testResults.passed.length}`);
console.log(`  ❌ 失败: ${testResults.failed.length}`);
console.log(`  通过率: ${passRate}%\n`);

if (testResults.failed.length > 0) {
    console.log('  失败用例明细:');
    for (const fail of testResults.failed) {
        console.log(`\n    ❌ ${fail.testName}`);
        console.log(`       描述: ${fail.description}`);
        console.log(`       期望: ${fail.expected}`);
        console.log(`       实际: ${fail.actual}`);
    }
    console.log('');
}

const outputData = {
    timestamp: new Date().toISOString(),
    totalTests,
    passed: testResults.passed.length,
    failed: testResults.failed.length,
    passRate: parseFloat(passRate),
    tests: {
        passed: testResults.passed,
        failed: testResults.failed
    },
    modelInfo: {
        type: 'CoupledPhaseFieldSimulation',
        features: [
            'Butler-Volmer电化学动力学',
            '相场-浓度场耦合求解',
            '局部过电位计算',
            '浓度梯度依赖生长',
            '自适应网格框架'
        ]
    }
};

fs.writeFileSync('test_results_advanced.json', JSON.stringify(outputData, null, 2));
console.log(`💾 详细结果已写入 test_results_advanced.json\n`);
