class IsingModelWorker {
    constructor(size = 100) {
        this.size = size;
        this.spins = new Int8Array(size * size);
        this.magneticField = 0;
        this.lastMagneticField = 0;
        this.temperature = 2.0;
        this.anisotropy = 0.5;
        this.steps = 0;
        this.isRunning = false;
        this.iterationsPerBatch = 5;
        this.hysteresisData = [];
        this.rawHysteresisData = [];
        this.lastSampleField = 0;
        this.sampleCounter = 0;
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

    setSpin(i, j, value) {
        this.spins[i * this.size + j] = value;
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

    monteCarloStep() {
        const size = this.size;
        const totalSpins = size * size;
        const stepsPerBatch = Math.floor(totalSpins * 0.1);

        for (let k = 0; k < stepsPerBatch; k++) {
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

        this.steps++;
    }

    getMagnetization() {
        let sum = 0;
        for (let i = 0; i < this.spins.length; i++) {
            sum += this.spins[i];
        }
        return sum / this.spins.length;
    }

    calculateCurvature(p1, p2, p3) {
        const dx1 = p2.field - p1.field;
        const dy1 = p2.magnetization - p1.magnetization;
        const dx2 = p3.field - p2.field;
        const dy2 = p3.magnetization - p2.magnetization;
        
        const k1 = dy1 / Math.max(0.001, dx1);
        const k2 = dy2 / Math.max(0.001, dx2);
        
        const curvature = Math.abs(k2 - k1) / (1 + k1 * k2);
        return curvature;
    }

    adaptiveResample() {
        if (this.rawHysteresisData.length < 3) {
            return [...this.rawHysteresisData];
        }

        const result = [this.rawHysteresisData[0]];
        let lastKept = 0;

        for (let i = 1; i < this.rawHysteresisData.length - 1; i++) {
            const curvature = this.calculateCurvature(
                this.rawHysteresisData[i - 1],
                this.rawHysteresisData[i],
                this.rawHysteresisData[i + 1]
            );

            const fieldDelta = Math.abs(this.rawHysteresisData[i].field - this.rawHysteresisData[lastKept].field);
            
            const CURVATURE_THRESHOLD = 0.1;
            const MIN_FIELD_STEP = 0.02;
            const MAX_FIELD_STEP = 0.5;

            if (curvature > CURVATURE_THRESHOLD && fieldDelta > MIN_FIELD_STEP) {
                result.push(this.rawHysteresisData[i]);
                lastKept = i;
            } else if (fieldDelta > MAX_FIELD_STEP) {
                result.push(this.rawHysteresisData[i]);
                lastKept = i;
            }
        }

        result.push(this.rawHysteresisData[this.rawHysteresisData.length - 1]);

        const maxPoints = 200;
        if (result.length > maxPoints) {
            const step = Math.floor(result.length / maxPoints);
            return result.filter((_, idx) => idx % step === 0 || idx === result.length - 1);
        }

        return result;
    }

    shouldSampleHysteresis() {
        const fieldDelta = Math.abs(this.magneticField - this.lastSampleField);
        const fieldChangeRate = Math.abs(this.magneticField - this.lastMagneticField);
        
        const baseStep = 0.02;
        const adaptiveStep = Math.max(baseStep, baseStep * 2 / (1 + fieldChangeRate * 50));
        
        this.lastMagneticField = this.magneticField;
        
        if (fieldDelta >= adaptiveStep) {
            this.lastSampleField = this.magneticField;
            return true;
        }
        return false;
    }

    addHysteresisPoint() {
        if (this.shouldSampleHysteresis()) {
            const magnetization = this.getMagnetization();
            const point = {
                field: this.magneticField,
                magnetization: magnetization,
                timestamp: Date.now()
            };
            
            this.rawHysteresisData.push(point);
            
            if (this.rawHysteresisData.length > 1000) {
                this.rawHysteresisData.shift();
            }

            this.sampleCounter++;
            if (this.sampleCounter % 10 === 0) {
                this.hysteresisData = this.adaptiveResample();
            }
        }
    }

    start() {
        this.isRunning = true;
        this.runLoop();
    }

    pause() {
        this.isRunning = false;
    }

    runLoop() {
        if (!this.isRunning) return;

        for (let i = 0; i < this.iterationsPerBatch; i++) {
            this.monteCarloStep();
        }
        
        this.addHysteresisPoint();

        postMessage({
            type: 'stateUpdate',
            spins: this.spins.buffer,
            steps: this.steps,
            magnetization: this.getMagnetization(),
            hysteresisData: this.hysteresisData.slice(-100)
        }, [this.spins.buffer]);

        this.spins = new Int8Array(this.spins.buffer);

        setTimeout(() => this.runLoop(), 16);
    }

    setParameter(name, value) {
        if (name === 'magneticField') this.magneticField = value;
        else if (name === 'temperature') this.temperature = value;
        else if (name === 'anisotropy') this.anisotropy = value;
        else if (name === 'iterationsPerBatch') this.iterationsPerBatch = value;
    }
}

let model;

self.onmessage = function(e) {
    const message = e.data;
    
    switch(message.type) {
        case 'init':
            model = new IsingModelWorker(message.size || 100);
            postMessage({
                type: 'initialized',
                size: model.size
            });
            break;
            
        case 'start':
            model.start();
            break;
            
        case 'pause':
            model.pause();
            break;
            
        case 'reset':
            model.initSpins();
            postMessage({
                type: 'stateUpdate',
                spins: model.spins.buffer,
                steps: model.steps,
                magnetization: model.getMagnetization(),
                hysteresisData: []
            }, [model.spins.buffer]);
            model.spins = new Int8Array(model.spins.buffer);
            break;
            
        case 'setParameter':
            model.setParameter(message.name, message.value);
            break;
            
        case 'getSnapshot':
            const spinsCopy = new Int8Array(model.spins);
            const spinsArray = [];
            for (let i = 0; i < model.size; i++) {
                spinsArray[i] = [];
                for (let j = 0; j < model.size; j++) {
                    spinsArray[i][j] = spinsCopy[i * model.size + j];
                }
            }
            postMessage({
                type: 'snapshotData',
                spins: spinsArray,
                magneticField: model.magneticField,
                temperature: model.temperature,
                anisotropy: model.anisotropy,
                size: model.size,
                magnetization: model.getMagnetization(),
                steps: model.steps
            });
            break;
            
        case 'loadSnapshot':
            const { spins, magneticField, temperature, anisotropy } = message;
            model.magneticField = magneticField;
            model.temperature = temperature;
            model.anisotropy = anisotropy;
            for (let i = 0; i < spins.length; i++) {
                for (let j = 0; j < spins[i].length; j++) {
                    model.spins[i * model.size + j] = spins[i][j];
                }
            }
            postMessage({
                type: 'stateUpdate',
                spins: model.spins.buffer,
                steps: model.steps,
                magnetization: model.getMagnetization(),
                hysteresisData: model.hysteresisData.slice(-100)
            }, [model.spins.buffer]);
            model.spins = new Int8Array(model.spins.buffer);
            break;
    }
};
