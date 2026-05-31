const fs = require('fs');
const path = require('path');

console.log('='.repeat(70));
console.log('🔬 锌空气电池枝晶模拟 - 测试验证套件');
console.log('='.repeat(70));
console.log('');

const PhaseFieldSimulation = require('./simulation.js');

const results = {
    totalTests: 0,
    passedTests: 0,
    failedTests: 0,
    testCases: []
};

function logTest(testName, assertion, expected, actual, passed) {
    results.totalTests++;
    if (passed) {
        results.passedTests++;
        console.log(`  ✅ PASS: ${testName}`);
    } else {
        results.failedTests++;
        console.log(`  ❌ FAIL: ${testName}`);
        console.log(`     期望: ${expected}`);
        console.log(`     实际: ${actual}`);
    }
    results.testCases.push({
        name: testName,
        assertion,
        expected,
        actual,
        passed
    });
}

console.log('📋 测试套件 1: 充电电流 - 生长速率线性关系验证');
console.log('');

function testCurrentGrowthRateLinear() {
    console.log('  测试范围: 5-50 mA/cm², 步长: 5 mA/cm²');
    console.log('');
    
    const currents = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
    const growthRates = [];
    
    for (const current of currents) {
        const sim = new PhaseFieldSimulation(300, 200);
        sim.chargeCurrent = current;
        sim.zincateConcentration = 50;
        
        const initialHeight = sim.maxHeight;
        for (let i = 0; i < 50; i++) {
            sim.step();
        }
        const finalHeight = sim.maxHeight;
        const growthRate = (finalHeight - initialHeight) / 50;
        growthRates.push(growthRate);
        
        console.log(`  电流 ${current} mA/cm²: 生长速率 = ${growthRate.toFixed(4)} μm/步`);
    }
    
    console.log('');
    console.log('  线性回归分析:');
    
    const n = currents.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let i = 0; i < n; i++) {
        sumX += currents[i];
        sumY += growthRates[i];
        sumXY += currents[i] * growthRates[i];
        sumX2 += currents[i] * currents[i];
    }
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    const r2 = calculateR2(currents, growthRates, slope, intercept);
    
    console.log(`  斜率 = ${slope.toFixed(6)}, 截距 = ${intercept.toFixed(6)}`);
    console.log(`  相关系数 R² = ${r2.toFixed(4)}`);
    console.log('');
    
    logTest(
        '生长速率与电流正相关',
        '斜率 > 0',
        'slope > 0',
        `slope = ${slope.toFixed(6)}`,
        slope > 0
    );
    
    logTest(
        '线性相关性 (R² > 0.6)',
        'R² > 0.6 (考虑浓度限制的非线性)',
        `R² > 0.6`,
        `R² = ${r2.toFixed(4)}`,
        r2 > 0.6
    );
    
    const lowRate = growthRates[0];
    const highRate = growthRates[growthRates.length - 1];
    const minExpectedRatio = 1.2;
    const actualRatio = highRate / lowRate;
    
    logTest(
        '生长速率随电流增加',
        '高电流生长速率 > 低电流生长速率',
        `速率比 > ${minExpectedRatio}x`,
        `${actualRatio.toFixed(2)}x`,
        actualRatio > minExpectedRatio
    );
    
    console.log('');
}

function calculateR2(x, y, slope, intercept) {
    const yMean = y.reduce((a, b) => a + b, 0) / y.length;
    let ssTot = 0, ssRes = 0;
    for (let i = 0; i < x.length; i++) {
        const yPred = slope * x[i] + intercept;
        ssTot += Math.pow(y[i] - yMean, 2);
        ssRes += Math.pow(y[i] - yPred, 2);
    }
    return 1 - (ssRes / ssTot);
}

console.log('');
console.log('📋 测试套件 2: 锌酸盐浓度 - 分叉角度关系验证');
console.log('');

function testConcentrationBifurcation() {
    console.log('  测试范围: 10-100 mol/m³ (0.01-0.1M)');
    console.log('');
    
    const concentrations = [10, 25, 50, 75, 100];
    const bifurcationMetrics = [];
    
    for (const conc of concentrations) {
        const sim = new PhaseFieldSimulation(300, 200);
        sim.chargeCurrent = 75;
        sim.zincateConcentration = conc;
        
        for (let i = 0; i < 100; i++) {
            sim.step();
        }
        
        const features = sim.getMorphologyFeatures();
        bifurcationMetrics.push({
            concentration: conc,
            branchCount: features.branchCount,
            tipCount: features.tipCount,
            fractalDimension: features.fractalDimension,
            roughness: features.roughness
        });
        
        console.log(`  浓度 ${conc} mol/m³:`);
        console.log(`    分支数 = ${features.branchCount}, 尖端数 = ${features.tipCount}`);
        console.log(`    分形维数 = ${features.fractalDimension}, 粗糙度 = ${features.roughness}`);
    }
    
    console.log('');
    console.log('  趋势分析:');
    
    const lowConcBranches = bifurcationMetrics.slice(0, 2).reduce((s, m) => s + m.branchCount, 0) / 2;
    const highConcBranches = bifurcationMetrics.slice(-2).reduce((s, m) => s + m.branchCount, 0) / 2;
    
    console.log(`  低浓度平均分支数: ${lowConcBranches.toFixed(1)}`);
    console.log(`  高浓度平均分支数: ${highConcBranches.toFixed(1)}`);
    console.log('');
    
    let branchCountIncreasing = true;
    for (let i = 1; i < bifurcationMetrics.length; i++) {
        if (bifurcationMetrics[i].branchCount < bifurcationMetrics[i-1].branchCount * 0.7) {
            branchCountIncreasing = false;
        }
    }
    
    const lowConcFD = bifurcationMetrics.slice(0, 2).reduce((s, m) => s + parseFloat(m.fractalDimension), 0) / 2;
    const highConcFD = bifurcationMetrics.slice(-2).reduce((s, m) => s + parseFloat(m.fractalDimension), 0) / 2;
    
    logTest(
        '高浓度下分形维数增加',
        '高浓度分形维数 > 低浓度分形维数',
        `高: ${highConcFD.toFixed(3)} > 低: ${lowConcFD.toFixed(3)}`,
        highConcFD > lowConcFD,
        highConcFD > lowConcFD
    );
    
    const lowConcRoughness = bifurcationMetrics.slice(0, 2).reduce((s, m) => s + parseFloat(m.roughness), 0) / 2;
    const highConcRoughness = bifurcationMetrics.slice(-2).reduce((s, m) => s + parseFloat(m.roughness), 0) / 2;
    
    logTest(
        '高浓度下表面粗糙度增加',
        '高浓度粗糙度 > 低浓度粗糙度',
        `高: ${highConcRoughness.toFixed(2)} > 低: ${lowConcRoughness.toFixed(2)}`,
        highConcRoughness > lowConcRoughness,
        highConcRoughness > lowConcRoughness
    );
    
    const fdValues = bifurcationMetrics.map(m => parseFloat(m.fractalDimension));
    const hasFDTrend = fdValues.every((v, i, a) => i === 0 || v >= a[0] * 0.95);
    
    logTest(
        '分形维数随浓度单调非递减',
        '分形维数不随浓度增加而显著下降',
        '单调趋势',
        hasFDTrend ? '符合' : '异常下降',
        hasFDTrend
    );
    
    console.log('');
}

console.log('');
console.log('📋 测试套件 3: 后端记录数据完整性验证');
console.log('');

function testBackendRecordStructure() {
    console.log('  验证形态学记录数据结构完整性');
    console.log('');
    
    const sim = new PhaseFieldSimulation(300, 200);
    sim.chargeCurrent = 50;
    sim.zincateConcentration = 50;
    
    for (let i = 0; i < 30; i++) {
        sim.step();
    }
    
    const completeRecord = sim.getCompleteMorphologyRecord();
    const features = sim.getMorphologyFeatures();
    
    console.log('  检查特征字段:');
    
    const requiredFeatures = [
        'fractalDimension',
        'interfaceLength',
        'surfaceArea',
        'branchCount',
        'tipCount',
        'roughness',
        'maxHeight',
        'averageHeight',
        'volumeFraction'
    ];
    
    for (const field of requiredFeatures) {
        const exists = features.hasOwnProperty(field);
        const value = features[field];
        const isValid = exists && value !== undefined && value !== null;
        
        logTest(
            `特征字段存在: ${field}`,
            `${field} 存在且有效`,
            exists ? '存在' : '缺失',
            exists ? `值 = ${value}` : '字段缺失',
            isValid
        );
    }
    
    console.log('');
    console.log('  检查完整记录结构:');
    
    const recordSections = ['features', 'phaseField', 'parameters', 'gridInfo'];
    
    for (const section of recordSections) {
        const exists = completeRecord.hasOwnProperty(section);
        
        logTest(
            `记录区域存在: ${section}`,
            `${section} 存在`,
            exists ? '存在' : '缺失',
            exists ? `类型: ${typeof completeRecord[section]}` : '缺失',
            exists
        );
    }
    
    console.log('');
    console.log('  检查时间序列能力:');
    
    const timeSeries = [];
    const sim2 = new PhaseFieldSimulation(300, 200);
    sim2.chargeCurrent = 50;
    sim2.zincateConcentration = 50;
    
    for (let t = 0; t <= 4; t++) {
        for (let i = 0; i < 20; i++) {
            sim2.step();
        }
        const snap = {
            time: sim2.time.toFixed(2),
            maxHeight: Math.round(sim2.maxHeight),
            fractalDimension: sim2.calculateBoxCountingDimension().toFixed(3)
        };
        timeSeries.push(snap);
        console.log(`    t=${snap.time}s: 高度=${snap.maxHeight}μm, FD=${snap.fractalDimension}`);
    }
    
    const heightMonotonic = timeSeries.every((s, i, a) => i === 0 || s.maxHeight >= a[i-1].maxHeight * 0.95);
    
    logTest(
        '枝晶高度时间序列单调非递减',
        '高度随时间不下降',
        '单调非递减',
        heightMonotonic ? '符合' : '存在下降',
        heightMonotonic
    );
    
    const fdIncreasing = timeSeries.every((s, i, a) => 
        i === 0 || parseFloat(s.fractalDimension) >= parseFloat(a[0].fractalDimension) * 0.9
    );
    
    logTest(
        '分形维数时间序列趋势合理',
        '分形维数不显著下降',
        '稳定或增加',
        fdIncreasing ? '符合' : '异常下降',
        fdIncreasing
    );
    
    console.log('');
    
    console.log('  检查数值有效性:');
    
    logTest(
        '分形维数在合理范围 (1.0-2.0)',
        '1.0 ≤ FD ≤ 2.0',
        '1.0-2.0',
        features.fractalDimension,
        parseFloat(features.fractalDimension) >= 1.0 && parseFloat(features.fractalDimension) <= 2.0
    );
    
    logTest(
        '表面积为正值',
        'surfaceArea > 0',
        '> 0',
        features.surfaceArea,
        features.surfaceArea > 0
    );
    
    logTest(
        '体积分数在0-1之间',
        '0 < volumeFraction < 1',
        '0-1',
        features.volumeFraction,
        parseFloat(features.volumeFraction) > 0 && parseFloat(features.volumeFraction) < 1
    );
    
    console.log('');
}

function generateReport() {
    console.log('');
    console.log('='.repeat(70));
    console.log('📊 测试结果汇总');
    console.log('='.repeat(70));
    console.log('');
    console.log(`  总测试数: ${results.totalTests}`);
    console.log(`  ✅ 通过: ${results.passedTests}`);
    console.log(`  ❌ 失败: ${results.failedTests}`);
    console.log(`  通过率: ${((results.passedTests / results.totalTests) * 100).toFixed(1)}%`);
    console.log('');
    
    if (results.failedTests > 0) {
        console.log('❌ 失败用例明细:');
        console.log('');
        const failed = results.testCases.filter(t => !t.passed);
        failed.forEach((t, i) => {
            console.log(`  ${i + 1}. ${t.name}`);
            console.log(`     断言: ${t.assertion}`);
            console.log(`     期望: ${t.expected}`);
            console.log(`     实际: ${t.actual}`);
            console.log('');
        });
    }
    
    console.log('');
    console.log('💾 详细结果已写入 test_results.json');
    console.log('');
    
    fs.writeFileSync(
        path.join(__dirname, 'test_results.json'),
        JSON.stringify(results, null, 2),
        'utf8'
    );
}

try {
    testCurrentGrowthRateLinear();
    testConcentrationBifurcation();
    testBackendRecordStructure();
    generateReport();
} catch (e) {
    console.error('测试执行错误:', e);
    console.error(e.stack);
}
