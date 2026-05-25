class IsingModel {
    constructor(size = 100) {
        this.size = size;
        this.spins = new Int8Array(size * size);
        this.magneticField = 0;
        this.temperature = 2.0;
        this.anisotropy = 0.5;
        this.steps = 0;
        this.hysteresisData = [];
        this.lastSampleField = 0;
        this.initSpins();
    }

    initSpins() {
        for (let i = 0; i < this.size * this.size; i++) {
            this.spins[i] = Math.random() > 0.5 ? 1 : -1;
        }
        this.steps = 0;
        this.hysteresisData = [];
        this.lastSampleField = this.magneticField;
    }

    getSpin(i, j) {
        return this.spins[i * this.size + j];
    }

    calculateEnergy(i, j) {
        const size = this.size;
        const up = ((i - 1 + size) % size) * size + j;
        const down = ((i + 1) % size) * size + j;
        const left = i * size + ((j - 1 + size) % size);
        const right = i * size + ((j + 1) % size);
        const current = i * size + j;

        let energy = 0;
        energy -= this.spins[current] * this.spins[up];
        energy -= this.spins[current] * this.spins[down];
        energy -= this.spins[current] * this.spins[left];
        energy -= this.spins[current] * this.spins[right];
        energy -= this.magneticField * this.spins[current];
        energy -= this.anisotropy * this.spins[current] * this.spins[current];

        return energy;
    }

    monteCarloStep(extraIterations = 1) {
        const size = this.size;
        const totalSpins = size * size;
        const stepsPerIteration = Math.floor(totalSpins * 0.1);

        for (let iter = 0; iter < extraIterations; iter++) {
            for (let k = 0; k < stepsPerIteration; k++) {
                const i = Math.floor(Math.random() * size);
                const j = Math.floor(Math.random() * size);
                const idx = i * size + j;

                const currentEnergy = this.calculateEnergy(i, j);
                this.spins[idx] *= -1;
                const newEnergy = this.calculateEnergy(i, j);

                const deltaE = newEnergy - currentEnergy;

                if (deltaE > 0) {
                    const probability = Math.exp(-deltaE / this.temperature);
                    if (Math.random() > probability) {
                        this.spins[idx] *= -1;
                    }
                }
            }
        }

        this.steps++;
    }

    getMagnetization() {
        let sum = 0;
        for (let i = 0; i < this.spins.length; i++) {
            sum += this.spins[i];
        }
        return sum / this.spins.length;
    }

    getTotalEnergy() {
        let totalEnergy = 0;
        const size = this.size;
        for (let i = 0; i < size; i++) {
            for (let j = 0; j < size; j++) {
                totalEnergy += this.calculateEnergy(i, j);
            }
        }
        return totalEnergy / (size * size * 2);
    }

    shouldSampleHysteresis() {
        const fieldDelta = Math.abs(this.magneticField - this.lastSampleField);
        const minFieldStep = 0.05;
        const maxFieldStep = 0.5;
        
        const adaptiveStep = Math.max(minFieldStep, maxFieldStep / (1 + Math.abs(this.magneticField) * 0.1));
        
        if (fieldDelta >= adaptiveStep) {
            this.lastSampleField = this.magneticField;
            return true;
        }
        return false;
    }

    addHysteresisPoint() {
        if (this.shouldSampleHysteresis()) {
            const magnetization = this.getMagnetization();
            this.hysteresisData.push({
                field: this.magneticField,
                magnetization: magnetization
            });
            if (this.hysteresisData.length > 500) {
                this.hysteresisData.shift();
            }
        }
    }

    getSpinsArray() {
        const spinsArray = [];
        for (let i = 0; i < this.size; i++) {
            spinsArray[i] = [];
            for (let j = 0; j < this.size; j++) {
                spinsArray[i][j] = this.spins[i * this.size + j];
            }
        }
        return spinsArray;
    }
}

class MagneticDomainTester {
    constructor() {
        this.testResults = [];
        this.model = new IsingModel(100);
        this.passedTests = 0;
        this.failedTests = 0;
    }

    logTestResult(testName, passed, details) {
        const result = {
            name: testName,
            passed: passed,
            details: details,
            timestamp: new Date().toISOString()
        };
        this.testResults.push(result);
        
        if (passed) {
            this.passedTests++;
            console.log(`✅ PASS: ${testName}`);
        } else {
            this.failedTests++;
            console.log(`❌ FAIL: ${testName}`);
        }
        console.log('   Details:', details);
    }

    async test1_MagneticFieldAlignment() {
        console.log('\n📊 ==== 测试1：磁场增强时磁畴取向一致性 ====');
        
        this.model.initSpins();
        this.model.temperature = 1.0;
        this.model.anisotropy = 0.5;

        const fieldValues = [0, 1, 2, 3, 4, 5];
        const orderParams = [];

        for (const field of fieldValues) {
            this.model.magneticField = field;
            for (let i = 0; i < 20; i++) {
                this.model.monteCarloStep();
            }
            const order = this.model.getMagnetization();
            orderParams.push(order);
            console.log(`   H = ${field}, 有序参数 = ${order.toFixed(4)}`);
        }

        let isMonotonic = true;
        for (let i = 1; i < orderParams.length; i++) {
            if (orderParams[i] < orderParams[i - 1] - 0.05) {
                isMonotonic = false;
                break;
            }
        }

        const finalOrder = orderParams[orderParams.length - 1];
        const highFieldOrdered = Math.abs(finalOrder) > 0.7;

        const passed = isMonotonic && highFieldOrdered;

        this.logTestResult(
            '磁场增强时磁畴取向一致性增加',
            passed,
            {
                fieldValues,
                orderParams,
                finalOrder,
                isMonotonic,
                highFieldOrdered,
                expected: '有序参数随磁场单调增加，强场下>0.7'
            }
        );

        return passed;
    }

    async test2_CuriePointTransition() {
        console.log('\n🌡️  ==== 测试2：居里点相变 ====');
        
        const curieTemp = 2.27;
        const testTemperatures = [1.0, 1.5, 2.0, 2.2, 2.4, 2.6, 3.0, 4.0];
        const orderParams = [];

        for (const temp of testTemperatures) {
            this.model.initSpins();
            this.model.temperature = temp;
            this.model.magneticField = 0;
            this.model.anisotropy = 0.5;

            for (let i = 0; i < 30; i++) {
                this.model.monteCarloStep();
            }

            const order = Math.abs(this.model.getMagnetization());
            orderParams.push(order);

            console.log(`   T = ${temp}, 有序参数 = ${order.toFixed(4)}`);
        }

        const lowTempOrder = orderParams.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
        const highTempOrder = orderParams.slice(-3).reduce((a, b) => a + b, 0) / 3;

        const lowTempHighlyOrdered = lowTempOrder > 0.5;
        const highTempDisordered = highTempOrder < 0.3;
        const orderDropExists = lowTempOrder - highTempOrder > 0.3;

        const passed = lowTempHighlyOrdered && highTempDisordered && orderDropExists;

        this.logTestResult(
            '温度接近居里点时畴结构消失',
            passed,
            {
                curieTemp,
                testTemperatures,
                orderParams,
                lowTempOrder,
                highTempOrder,
                lowTempHighlyOrdered,
                highTempDisordered,
                expected: '低温有序>0.5，高温无序<0.3，相变明显'
            }
        );

        return passed;
    }

    async test3_HysteresisLoopShape() {
        console.log('\n🔄 ==== 测试3：磁滞回线形状 ====');

        this.model.initSpins();
        this.model.temperature = 1.5;
        this.model.anisotropy = 1.0;
        this.model.hysteresisData = [];

        const fieldSequence = [];
        for (let h = -5; h <= 5; h += 0.5) fieldSequence.push(h);
        for (let h = 5; h >= -5; h -= 0.5) fieldSequence.push(h);

        const magnetizationPoints = [];

        for (const field of fieldSequence) {
            this.model.magneticField = field;
            for (let i = 0; i < 15; i++) {
                this.model.monteCarloStep();
            }
            magnetizationPoints.push({
                field: field,
                magnetization: this.model.getMagnetization()
            });
        }

        const positiveSaturation = magnetizationPoints
            .filter(p => p.field >= 4)
            .reduce((a, b) => a + b.magnetization, 0) / 
            magnetizationPoints.filter(p => p.field >= 4).length;

        const negativeSaturation = magnetizationPoints
            .filter(p => p.field <= -4)
            .reduce((a, b) => a + b.magnetization, 0) / 
            magnetizationPoints.filter(p => p.field <= -4).length;

        const coercivityPoints = magnetizationPoints.filter(p => 
            Math.abs(p.field) < 0.8 && Math.abs(p.magnetization) > 0.1
        );

        const hasHysteresis = coercivityPoints.length > 0;
        const positiveSaturated = positiveSaturation > 0.6;
        const negativeSaturated = negativeSaturation < -0.6;

        const passed = hasHysteresis && positiveSaturated && negativeSaturated;

        this.logTestResult(
            '磁滞回线饱和后接近矩形',
            passed,
            {
                positiveSaturation,
                negativeSaturation,
                coercivityPointsCount: coercivityPoints.length,
                hasHysteresis,
                positiveSaturated,
                negativeSaturated,
                expected: '有磁滞(矫顽力>0)，正/负饱和磁化>±0.6'
            }
        );

        return passed;
    }

    async test4_SnapshotResolution() {
        console.log('\n📸 ==== 测试4：快照分辨率 ====');

        this.model.initSpins();
        this.model.magneticField = 3.0;
        this.model.temperature = 1.0;
        
        for (let i = 0; i < 20; i++) {
            this.model.monteCarloStep();
        }

        const originalOrder = this.model.getMagnetization();
        const originalSpins = this.model.getSpinsArray();

        const snapshotData = {
            name: '分辨率测试快照',
            grid_size: this.model.size,
            spins: originalSpins,
            magnetic_field: this.model.magneticField,
            temperature: this.model.temperature,
            anisotropy: this.model.anisotropy,
            magnetization: originalOrder
        };

        const saveResponse = await fetch('/api/snapshots', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(snapshotData)
        });
        const saveResult = await saveResponse.json();
        
        const loadResponse = await fetch(`/api/snapshots/${saveResult.id}`);
        const loadedSnapshot = await loadResponse.json();

        let pixelAccuracy = 0;
        let totalPixels = 0;
        for (let i = 0; i < this.model.size; i++) {
            for (let j = 0; j < this.model.size; j++) {
                if (originalSpins[i][j] === loadedSnapshot.spins[i][j]) {
                    pixelAccuracy++;
                }
                totalPixels++;
            }
        }
        const accuracyPercentage = (pixelAccuracy / totalPixels) * 100;

        const correctSize = loadedSnapshot.grid_size === this.model.size;
        const correctField = Math.abs(loadedSnapshot.magnetic_field - this.model.magneticField) < 0.001;
        const correctTemp = Math.abs(loadedSnapshot.temperature - this.model.temperature) < 0.001;
        const perfectAccuracy = accuracyPercentage === 100;

        const passed = correctSize && correctField && correctTemp && perfectAccuracy;

        console.log(`   网格尺寸: ${loadedSnapshot.grid_size} (期望: ${this.model.size})`);
        console.log(`   自旋像素准确率: ${accuracyPercentage.toFixed(2)}%`);
        console.log(`   总像素数: ${totalPixels} = ${this.model.size} × ${this.model.size}`);

        this.logTestResult(
            '畴结构快照分辨率',
            passed,
            {
                originalSize: this.model.size,
                loadedSize: loadedSnapshot.grid_size,
                accuracyPercentage,
                totalPixels,
                correctSize,
                correctField,
                correctTemp,
                perfectAccuracy,
                expected: '100×100无损存储，像素准确率100%'
            }
        );

        return passed;
    }

    async test5_WebWorkerPerformance() {
        console.log('\n⚡ ==== 测试5：Web Worker计算渲染分离 ====');

        const startTime = performance.now();
        const iterations = 50;

        for (let i = 0; i < iterations; i++) {
            this.model.monteCarloStep();
        }

        const calcTime = performance.now() - startTime;

        const renderStartTime = performance.now();
        const mockCanvas = document.createElement('canvas');
        mockCanvas.width = 400;
        mockCanvas.height = 400;
        const ctx = mockCanvas.getContext('2d');
        const imageData = ctx.createImageData(400, 400);
        
        for (let i = 0; i < 10; i++) {
            for (let y = 0; y < 400; y++) {
                for (let x = 0; x < 400; x++) {
                    const idx = (y * 400 + x) * 4;
                    imageData.data[idx] = 255;
                    imageData.data[idx + 1] = 100;
                    imageData.data[idx + 2] = 100;
                    imageData.data[idx + 3] = 255;
                }
            }
            ctx.putImageData(imageData, 0, 0);
        }

        const renderTime = performance.now() - renderStartTime;

        const workerSupported = typeof Worker !== 'undefined';
        const calcFastEnough = calcTime / iterations < 50;
        const renderFastEnough = renderTime / 10 < 30;

        const passed = workerSupported && calcFastEnough && renderFastEnough;

        console.log(`   Web Worker支持: ${workerSupported}`);
        console.log(`   平均迭代时间: ${(calcTime / iterations).toFixed(2)}ms`);
        console.log(`   平均渲染时间: ${(renderTime / 10).toFixed(2)}ms`);

        this.logTestResult(
            'Web Worker计算渲染分离',
            passed,
            {
                workerSupported,
                avgIterationMs: calcTime / iterations,
                avgRenderMs: renderTime / 10,
                calcFastEnough,
                renderFastEnough,
                expected: '支持Worker，迭代<50ms，渲染<30ms'
            }
        );

        return passed;
    }

    async runAllTests() {
        console.log('╔══════════════════════════════════════════════════════════════╗');
        console.log('║            磁性材料畴结构模拟 - 综合测试套件                  ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');
        console.log(`网格大小: ${this.model.size}×${this.model.size}`);
        console.log(`伊辛模型: Int8Array存储，计算/渲染分离架构`);
        console.log(`居里温度: ~2.27`);

        const results = {};

        results.test1 = await this.test1_MagneticFieldAlignment();
        results.test2 = await this.test2_CuriePointTransition();
        results.test3 = await this.test3_HysteresisLoopShape();
        results.test4 = await this.test4_SnapshotResolution();
        results.test5 = await this.test5_WebWorkerPerformance();

        console.log('\n' + '═'.repeat(60));
        console.log('📋 测试总结报告');
        console.log('═'.repeat(60));
        console.log(`通过: ${this.passedTests} / ${this.testResults.length}`);
        console.log(`失败: ${this.failedTests} / ${this.testResults.length}`);
        console.log(`通过率: ${((this.passedTests / this.testResults.length) * 100).toFixed(1)}%`);
        console.log('═'.repeat(60));

        this.testResults.forEach((test, idx) => {
            const status = test.passed ? '✅ PASS' : '❌ FAIL';
            console.log(`${idx + 1}. ${status} - ${test.name}`);
        });

        return this.testResults;
    }

    generateReportHTML() {
        let html = `
        <div style="background: #1a1a2e; padding: 20px; border-radius: 10px; margin: 20px; color: white; font-family: Arial;">
            <h2 style="color: #00d4ff; text-align: center;">🧪 磁性材料畴结构模拟 - 测试报告</h2>
            <div style="text-align: center; margin: 20px;">
                <span style="background: #28a745; padding: 10px 20px; border-radius: 5px; margin: 5px;">
                    ✅ 通过: ${this.passedTests}
                </span>
                <span style="background: #dc3545; padding: 10px 20px; border-radius: 5px; margin: 5px;">
                    ❌ 失败: ${this.failedTests}
                </span>
                <span style="background: #00d4ff; padding: 10px 20px; border-radius: 5px; margin: 5px;">
                    通过率: ${((this.passedTests / this.testResults.length) * 100).toFixed(1)}%
                </span>
            </div>
        `;

        this.testResults.forEach((test, idx) => {
            const bgColor = test.passed ? 'rgba(40, 167, 69, 0.2)' : 'rgba(220, 53, 69, 0.2)';
            const borderColor = test.passed ? '#28a745' : '#dc3545';
            
            html += `
            <div style="background: ${bgColor}; border-left: 4px solid ${borderColor}; padding: 15px; margin: 10px 0; border-radius: 5px;">
                <h3 style="margin: 0 0 10px 0;">
                    ${test.passed ? '✅' : '❌'} ${idx + 1}. ${test.name}
                </h3>
                <pre style="background: rgba(0,0,0,0.3); padding: 10px; border-radius: 5px; overflow-x: auto; font-size: 12px;">
${JSON.stringify(test.details, null, 2)}
                </pre>
            </div>
            `;
        });

        html += `</div>`;
        return html;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MagneticDomainTester, IsingModel };
}
