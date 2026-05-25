class Renderer {
    constructor(domainCanvas, hysteresisCanvas) {
        this.domainCtx = domainCanvas.getContext('2d', { alpha: false });
        this.hysteresisCtx = hysteresisCanvas.getContext('2d', { alpha: false });
        this.domainSize = Math.min(domainCanvas.width, domainCanvas.height);
        this.imageData = this.domainCtx.createImageData(this.domainSize, this.domainSize);
        this.gridSize = 100;
    }

    renderDomains(spins) {
        const cellSize = this.domainSize / this.gridSize;
        const data = this.imageData.data;
        const size = this.gridSize;

        for (let i = 0; i < size; i++) {
            for (let j = 0; j < size; j++) {
                const spin = spins[i * size + j];
                const r = spin === 1 ? 255 : 68;
                const g = spin === 1 ? 68 : 68;
                const b = spin === 1 ? 68 : 255;

                const xStart = Math.floor(j * cellSize);
                const xEnd = Math.floor((j + 1) * cellSize);
                const yStart = Math.floor(i * cellSize);
                const yEnd = Math.floor((i + 1) * cellSize);

                for (let y = yStart; y < yEnd && y < this.domainSize; y++) {
                    for (let x = xStart; x < xEnd && x < this.domainSize; x++) {
                        const idx = (y * this.domainSize + x) * 4;
                        data[idx] = r;
                        data[idx + 1] = g;
                        data[idx + 2] = b;
                        data[idx + 3] = 255;
                    }
                }
            }
        }

        this.domainCtx.putImageData(this.imageData, 0, 0);
    }

    renderHysteresis(hysteresisData, currentField, currentMag) {
        const canvas = this.hysteresisCtx.canvas;
        const width = canvas.width;
        const height = canvas.height;
        const padding = 40;

        this.hysteresisCtx.fillStyle = '#000';
        this.hysteresisCtx.fillRect(0, 0, width, height);

        this.hysteresisCtx.strokeStyle = '#333';
        this.hysteresisCtx.lineWidth = 1;

        for (let i = 0; i <= 4; i++) {
            const x = padding + (i / 4) * (width - 2 * padding);
            this.hysteresisCtx.beginPath();
            this.hysteresisCtx.moveTo(x, padding);
            this.hysteresisCtx.lineTo(x, height - padding);
            this.hysteresisCtx.stroke();

            const y = padding + (i / 4) * (height - 2 * padding);
            this.hysteresisCtx.beginPath();
            this.hysteresisCtx.moveTo(padding, y);
            this.hysteresisCtx.lineTo(width - padding, y);
            this.hysteresisCtx.stroke();
        }

        this.hysteresisCtx.strokeStyle = '#00d4ff';
        this.hysteresisCtx.lineWidth = 2;
        this.hysteresisCtx.beginPath();
        this.hysteresisCtx.moveTo(padding, height / 2);
        this.hysteresisCtx.lineTo(width - padding, height / 2);
        this.hysteresisCtx.stroke();

        this.hysteresisCtx.beginPath();
        this.hysteresisCtx.moveTo(width / 2, padding);
        this.hysteresisCtx.lineTo(width / 2, height - padding);
        this.hysteresisCtx.stroke();

        this.hysteresisCtx.fillStyle = '#aaa';
        this.hysteresisCtx.font = '12px Arial';
        this.hysteresisCtx.textAlign = 'center';
        this.hysteresisCtx.fillText('H (磁场)', width / 2, height - 10);
        this.hysteresisCtx.save();
        this.hysteresisCtx.translate(15, height / 2);
        this.hysteresisCtx.rotate(-Math.PI / 2);
        this.hysteresisCtx.fillText('M (磁化)', 0, 0);
        this.hysteresisCtx.restore();

        if (hysteresisData && hysteresisData.length > 1) {
            this.hysteresisCtx.strokeStyle = '#ff4444';
            this.hysteresisCtx.lineWidth = 2.5;
            this.hysteresisCtx.lineJoin = 'round';
            this.hysteresisCtx.beginPath();

            for (let i = 0; i < hysteresisData.length; i++) {
                const point = hysteresisData[i];
                const x = padding + ((point.field + 5) / 10) * (width - 2 * padding);
                const y = height / 2 - (point.magnetization * (height / 2 - padding));

                if (i === 0) {
                    this.hysteresisCtx.moveTo(x, y);
                } else {
                    this.hysteresisCtx.lineTo(x, y);
                }
            }
            this.hysteresisCtx.stroke();
        }

        const currentX = padding + ((currentField + 5) / 10) * (width - 2 * padding);
        const currentY = height / 2 - (currentMag * (height / 2 - padding));

        this.hysteresisCtx.fillStyle = '#00ff00';
        this.hysteresisCtx.beginPath();
        this.hysteresisCtx.arc(currentX, currentY, 5, 0, Math.PI * 2);
        this.hysteresisCtx.fill();
    }

    getHighQualityImage(canvas) {
        return canvas.toDataURL('image/png', 1.0);
    }
}

class App {
    constructor() {
        this.worker = null;
        this.renderer = null;
        this.spins = new Int8Array(100 * 100);
        this.hysteresisData = [];
        this.steps = 0;
        this.magnetization = 0;
        this.isRunning = false;
        this.simSpeed = 50;
        this.magneticField = 0;
        this.temperature = 2.0;
        this.anisotropy = 0.5;
        this.lastRenderTime = 0;
        this.targetFPS = 30;
        this.frameInterval = 1000 / this.targetFPS;

        this.initWorker();
        this.initControls();
        this.loadSnapshots();
    }

    initWorker() {
        if (typeof Worker !== 'undefined') {
            this.worker = new Worker('ising-worker.js');
            
            this.worker.onmessage = (e) => {
                const message = e.data;
                
                switch(message.type) {
                    case 'initialized':
                        this.renderer = new Renderer(
                            document.getElementById('domainCanvas'),
                            document.getElementById('hysteresisCanvas')
                        );
                        this.renderer.gridSize = message.size;
                        break;
                        
                    case 'stateUpdate':
                        this.spins = new Int8Array(message.spins);
                        this.steps = message.steps;
                        this.magnetization = message.magnetization;
                        if (message.hysteresisData) {
                            this.hysteresisData = message.hysteresisData;
                        }
                        this.scheduleRender();
                        break;
                        
                    case 'snapshotData':
                        this.handleSnapshotData(message);
                        break;
                }
            };

            this.worker.postMessage({ type: 'init', size: 100 });
        } else {
            console.error('Web Worker is not supported');
        }
    }

    scheduleRender() {
        const now = performance.now();
        if (now - this.lastRenderTime >= this.frameInterval) {
            this.render();
            this.lastRenderTime = now;
        }
    }

    render() {
        if (this.renderer) {
            this.renderer.renderDomains(this.spins);
            this.renderer.renderHysteresis(
                this.hysteresisData, 
                this.magneticField, 
                this.magnetization
            );
            this.updateStats();
        }
    }

    updateStats() {
        document.getElementById('magnetization').textContent = this.magnetization.toFixed(3);
        document.getElementById('steps').textContent = this.steps;
    }

    initControls() {
        document.getElementById('magneticField').addEventListener('input', (e) => {
            this.magneticField = parseFloat(e.target.value);
            document.getElementById('fieldValue').textContent = e.target.value;
            if (this.worker) {
                this.worker.postMessage({ 
                    type: 'setParameter', 
                    name: 'magneticField', 
                    value: this.magneticField 
                });
            }
        });

        document.getElementById('temperature').addEventListener('input', (e) => {
            this.temperature = parseFloat(e.target.value);
            document.getElementById('tempValue').textContent = e.target.value;
            if (this.worker) {
                this.worker.postMessage({ 
                    type: 'setParameter', 
                    name: 'temperature', 
                    value: this.temperature 
                });
            }
        });

        document.getElementById('anisotropy').addEventListener('input', (e) => {
            this.anisotropy = parseFloat(e.target.value);
            document.getElementById('anisValue').textContent = e.target.value;
            if (this.worker) {
                this.worker.postMessage({ 
                    type: 'setParameter', 
                    name: 'anisotropy', 
                    value: this.anisotropy 
                });
            }
        });

        document.getElementById('simSpeed').addEventListener('input', (e) => {
            this.simSpeed = parseInt(e.target.value);
            document.getElementById('speedValue').textContent = e.target.value;
            if (this.worker) {
                const iterations = Math.max(1, Math.floor(this.simSpeed / 10));
                this.worker.postMessage({ 
                    type: 'setParameter', 
                    name: 'iterationsPerBatch', 
                    value: iterations 
                });
            }
        });

        document.getElementById('startBtn').addEventListener('click', () => this.start());
        document.getElementById('pauseBtn').addEventListener('click', () => this.pause());
        document.getElementById('resetBtn').addEventListener('click', () => this.reset());
        document.getElementById('saveSnapshotBtn').addEventListener('click', () => this.saveSnapshot());
        
        document.querySelectorAll('.btn-export').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const type = e.target.dataset.type;
                const format = e.target.dataset.format;
                this.exportData(type, format);
            });
        });
    }

    async exportData(type, format) {
        try {
            if (type === 'hysteresis') {
                if (!this.hysteresisData || this.hysteresisData.length < 2) {
                    alert('请先生成足够的磁滞回线数据');
                    return;
                }
                const pointsParam = encodeURIComponent(JSON.stringify(this.hysteresisData));
                window.location.href = `/api/hysteresis/export/${format}?points=${pointsParam}`;
            } else if (type === 'domain') {
                const snapshotId = this.getLatestSnapshotId();
                if (snapshotId) {
                    window.location.href = `/api/snapshots/${snapshotId}/export/${format}`;
                } else {
                    alert('请先保存一个快照');
                }
            }
        } catch (error) {
            console.error('导出失败:', error);
            alert('导出失败: ' + error.message);
        }
    }

    getLatestSnapshotId() {
        const buttons = document.querySelectorAll('[data-snap]');
        if (buttons.length > 0) {
            const firstSnap = JSON.parse(buttons[0].dataset.snap);
            return firstSnap.id;
        }
        return null;
    }

    start() {
        if (this.worker && !this.isRunning) {
            this.isRunning = true;
            this.worker.postMessage({ type: 'start' });
        }
    }

    pause() {
        if (this.worker) {
            this.isRunning = false;
            this.worker.postMessage({ type: 'pause' });
        }
    }

    reset() {
        if (this.worker) {
            this.pause();
            this.hysteresisData = [];
            this.worker.postMessage({ type: 'reset' });
        }
    }

    async saveSnapshot() {
        const name = document.getElementById('snapshotName').value || '快照';
        
        this.pendingSnapshotName = name;
        if (this.worker) {
            this.worker.postMessage({ type: 'getSnapshot' });
        }
    }

    async handleSnapshotData(data) {
        const highQualityImage = this.renderer.getHighQualityImage(
            document.getElementById('domainCanvas')
        );
        
        const postData = {
            name: this.pendingSnapshotName,
            grid_size: data.size,
            spins: data.spins,
            magnetic_field: data.magneticField,
            temperature: data.temperature,
            anisotropy: data.anisotropy,
            magnetization: data.magnetization,
            image_data: highQualityImage
        };

        try {
            await fetch('/api/snapshots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(postData)
            });
            document.getElementById('snapshotName').value = '';
            this.loadSnapshots();
        } catch (error) {
            console.error('保存快照失败:', error);
        }
    }

    async loadSnapshots() {
        try {
            const response = await fetch('/api/snapshots');
            const snapshots = await response.json();
            this.displaySnapshots(snapshots);
        } catch (error) {
            console.error('加载快照失败:', error);
        }
    }

    displaySnapshots(snapshots) {
        const list = document.getElementById('snapshotList');
        list.innerHTML = '';

        snapshots.forEach(snap => {
            const item = document.createElement('div');
            item.className = 'snapshot-item';
            item.style.alignItems = 'center';
            
            const hasImage = snap.image_data && snap.image_data.length > 0;
            
            item.innerHTML = `
                <div style="display: flex; align-items: center; gap: 10px; flex: 1;">
                    ${hasImage ? `<img src="${snap.image_data}" style="width: 40px; height: 40px; border-radius: 4px; image-rendering: pixelated;" />` : ''}
                    <div>
                        <div style="font-weight: bold; color: #fff;">${snap.name}</div>
                        <div style="font-size: 10px; color: #888;">M: ${snap.magnetization.toFixed(2)} | H: ${snap.magnetic_field.toFixed(1)}</div>
                    </div>
                </div>
                <div style="display: flex; gap: 5px;">
                    <button class="btn btn-primary btn-sm" data-snap='${JSON.stringify(snap)}' style="padding: 4px 8px; font-size: 11px;">加载</button>
                    <button class="btn btn-danger btn-sm" data-id="${snap.id}" style="padding: 4px 8px; font-size: 11px;">删除</button>
                </div>
            `;

            const buttons = item.querySelectorAll('button');
            buttons[0].addEventListener('click', (e) => {
                const snapData = JSON.parse(e.target.dataset.snap);
                this.loadSnapshot(snapData);
            });
            buttons[1].addEventListener('click', (e) => {
                this.deleteSnapshot(parseInt(e.target.dataset.id));
            });

            list.appendChild(item);
        });
    }

    async loadSnapshot(snapData) {
        try {
            const response = await fetch(`/api/snapshots/${snapData.id}`);
            const fullSnapshot = await response.json();

            this.magneticField = fullSnapshot.magnetic_field;
            this.temperature = fullSnapshot.temperature;
            this.anisotropy = fullSnapshot.anisotropy;

            document.getElementById('magneticField').value = fullSnapshot.magnetic_field;
            document.getElementById('fieldValue').textContent = fullSnapshot.magnetic_field;
            document.getElementById('temperature').value = fullSnapshot.temperature;
            document.getElementById('tempValue').textContent = fullSnapshot.temperature;
            document.getElementById('anisotropy').value = fullSnapshot.anisotropy;
            document.getElementById('anisValue').textContent = fullSnapshot.anisotropy;

            if (this.worker) {
                this.worker.postMessage({
                    type: 'loadSnapshot',
                    spins: fullSnapshot.spins,
                    magneticField: this.magneticField,
                    temperature: this.temperature,
                    anisotropy: this.anisotropy
                });
            }
        } catch (error) {
            console.error('加载快照失败:', error);
        }
    }

    async deleteSnapshot(id) {
        try {
            await fetch(`/api/snapshots/${id}`, { method: 'DELETE' });
            this.loadSnapshots();
        } catch (error) {
            console.error('删除快照失败:', error);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new App();
});
