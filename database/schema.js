const crypto = require('crypto');

const SCHEMA_VERSION = '1.0.0';

class DomainSnapshot {
    constructor(options = {}) {
        this.id = options.id || null;
        this.name = options.name || 'Untitled';
        this.gridSize = options.gridSize || 100;
        this.spins = options.spins || new Int8Array(this.gridSize * this.gridSize);
        this.magneticField = options.magneticField || 0;
        this.temperature = options.temperature || 2.27;
        this.anisotropy = options.anisotropy || 0.5;
        this.magnetization = options.magnetization || 0;
        this.energy = options.energy || 0;
        this.createdAt = options.createdAt || new Date().toISOString();
        this.metadata = options.metadata || {};
        this.checksum = options.checksum || this.computeChecksum();
    }

    computeChecksum() {
        const hash = crypto.createHash('sha256');
        hash.update(this.spins.buffer);
        hash.update(Buffer.from([
            this.magneticField * 1000,
            this.temperature * 1000,
            this.anisotropy * 1000
        ]));
        return hash.digest('hex').substring(0, 16);
    }

    validate() {
        const errors = [];
        
        if (this.gridSize < 10 || this.gridSize > 1000) {
            errors.push('Grid size must be between 10 and 1000');
        }
        
        if (this.spins.length !== this.gridSize * this.gridSize) {
            errors.push('Spin array size mismatch');
        }
        
        if (Math.abs(this.magneticField) > 100) {
            errors.push('Magnetic field out of valid range');
        }
        
        if (this.temperature <= 0 || this.temperature > 100) {
            errors.push('Temperature out of valid range');
        }
        
        return {
            valid: errors.length === 0,
            errors
        };
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            gridSize: this.gridSize,
            magneticField: this.magneticField,
            temperature: this.temperature,
            anisotropy: this.anisotropy,
            magnetization: this.magnetization,
            energy: this.energy,
            createdAt: this.createdAt,
            checksum: this.checksum,
            metadata: this.metadata
        };
    }

    toBinary() {
        const header = Buffer.alloc(32);
        header.write('DSNP', 0);
        header.writeUInt8(1, 4);
        header.writeUInt32BE(this.gridSize, 5);
        header.writeDoubleBE(this.magneticField, 9);
        header.writeDoubleBE(this.temperature, 17);
        header.writeDoubleBE(this.anisotropy, 25);
        
        const spinBuffer = Buffer.from(this.spins.buffer);
        
        return Buffer.concat([header, spinBuffer]);
    }

    static fromBinary(buffer) {
        if (buffer.toString('utf8', 0, 4) !== 'DSNP') {
            throw new Error('Invalid snapshot format');
        }
        
        const gridSize = buffer.readUInt32BE(5);
        const magneticField = buffer.readDoubleBE(9);
        const temperature = buffer.readDoubleBE(17);
        const anisotropy = buffer.readDoubleBE(25);
        const spins = new Int8Array(buffer.slice(32).buffer);
        
        return new DomainSnapshot({
            gridSize,
            spins,
            magneticField,
            temperature,
            anisotropy
        });
    }

    toSVG(cellSize = 4) {
        const width = this.gridSize * cellSize;
        const height = this.gridSize * cellSize;
        
        let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" 
     viewBox="0 0 ${width} ${height}" 
     width="${width}" 
     height="${height}">
  <rect width="100%" height="100%" fill="#000000"/>
`;
        
        for (let i = 0; i < this.gridSize; i++) {
            for (let j = 0; j < this.gridSize; j++) {
                const spin = this.spins[i * this.gridSize + j];
                const color = spin === 1 ? '#ff4444' : '#4444ff';
                const x = j * cellSize;
                const y = i * cellSize;
                svg += `  <rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" fill="${color}"/>\n`;
            }
        }
        
        svg += `</svg>`;
        return svg;
    }

    toCSV() {
        let csv = 'i,j,spin,magnetic_field,temperature\n';
        
        for (let i = 0; i < this.gridSize; i++) {
            for (let j = 0; j < this.gridSize; j++) {
                const spin = this.spins[i * this.gridSize + j];
                csv += `${i},${j},${spin},${this.magneticField},${this.temperature}\n`;
            }
        }
        
        return csv;
    }
}

class HysteresisData {
    constructor(points = []) {
        this.points = points;
        this.createdAt = new Date().toISOString();
    }

    addPoint(field, magnetization) {
        this.points.push({ field, magnetization, timestamp: Date.now() });
    }

    toJSON() {
        return {
            createdAt: this.createdAt,
            pointCount: this.points.length,
            points: this.points
        };
    }

    toCSV() {
        let csv = 'field,magnetization,timestamp\n';
        for (const p of this.points) {
            csv += `${p.field},${p.magnetization},${p.timestamp}\n`;
        }
        return csv;
    }

    toSVG(width = 800, height = 600) {
        const padding = 60;
        const plotWidth = width - padding * 2;
        const plotHeight = height - padding * 2;
        
        let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#1a1a2e"/>
  
  <rect x="${padding}" y="${padding}" width="${plotWidth}" height="${plotHeight}" 
        fill="#000" stroke="#333" stroke-width="2"/>
  
  <line x1="${padding}" y1="${height/2}" x2="${width-padding}" y2="${height/2}" 
        stroke="#00d4ff" stroke-width="1.5"/>
  <line x1="${width/2}" y1="${padding}" x2="${width/2}" y2="${height-padding}" 
        stroke="#00d4ff" stroke-width="1.5"/>
  
  <text x="${width/2}" y="${height - 15}" fill="#aaa" text-anchor="middle" font-family="Arial" font-size="14">
    Magnetic Field (H)
  </text>
  <text x="20" y="${height/2}" fill="#aaa" text-anchor="middle" font-family="Arial" font-size="14" 
        transform="rotate(-90, 20, ${height/2})">
    Magnetization (M)
  </text>
  
  <polyline fill="none" stroke="#ff4444" stroke-width="3" stroke-linecap="round"
            points="`;
        
        for (const p of this.points) {
            const x = padding + (p.field + 5) / 10 * plotWidth;
            const y = height / 2 - p.magnetization * (plotHeight / 2);
            svg += `${x},${y} `;
        }
        
        svg += `"/>
</svg>`;
        return svg;
    }

    getCoercivity() {
        const positiveM = this.points.filter(p => p.magnetization > 0 && p.field < 0);
        const negativeM = this.points.filter(p => p.magnetization < 0 && p.field > 0);
        
        return {
            positive: positiveM.length > 0 ? Math.max(...positiveM.map(p => p.field)) : 0,
            negative: negativeM.length > 0 ? Math.min(...negativeM.map(p => p.field)) : 0
        };
    }

    getRemanence() {
        const zeroField = this.points.filter(p => Math.abs(p.field) < 0.1);
        if (zeroField.length >= 2) {
            return {
                positive: Math.max(...zeroField.map(p => p.magnetization)),
                negative: Math.min(...zeroField.map(p => p.magnetization))
            };
        }
        return { positive: 0, negative: 0 };
    }
}

module.exports = {
    SCHEMA_VERSION,
    DomainSnapshot,
    HysteresisData
};
