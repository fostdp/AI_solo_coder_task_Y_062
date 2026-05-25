const express = require('express');
const cors = require('cors');
const path = require('path');
const zlib = require('zlib');
const { DomainSnapshot, HysteresisData, SCHEMA_VERSION } = require('./database/schema');

const app = express();
const PORT = 3001;

app.use(cors({
    maxAge: 86400,
    credentials: true
}));

app.use(express.json({ 
    limit: '10mb',
    strict: true
}));

app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: '1h',
    etag: true
}));

const snapshots = new Map();
let snapshotIdCounter = 1;

class ApiError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
        this.name = 'ApiError';
    }
}

function asyncHandler(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: SCHEMA_VERSION,
        timestamp: new Date().toISOString(),
        snapshotCount: snapshots.size
    });
});

app.post('/api/parameters', (req, res) => {
    const { magnetic_field, temperature, anisotropy, magnetization } = req.body;
    res.json({ id: Date.now(), success: true, received: req.body });
});

app.get('/api/parameters', (req, res) => {
    res.json([]);
});

app.post('/api/snapshots', asyncHandler(async (req, res) => {
    const { name, grid_size, spins, magnetic_field, temperature, anisotropy, magnetization, image_data } = req.body;

    if (!spins || !Array.isArray(spins)) {
        throw new ApiError('Invalid spins data');
    }

    const flatSpins = new Int8Array(grid_size * grid_size);
    for (let i = 0; i < grid_size; i++) {
        for (let j = 0; j < grid_size; j++) {
            flatSpins[i * grid_size + j] = spins[i][j];
        }
    }

    const snapshot = new DomainSnapshot({
        id: snapshotIdCounter++,
        name: name || 'Untitled',
        gridSize: grid_size,
        spins: flatSpins,
        magneticField: magnetic_field,
        temperature,
        anisotropy,
        magnetization,
        metadata: {
            imageData: image_data || null,
            exportedAt: null
        }
    });

    const validation = snapshot.validate();
    if (!validation.valid) {
        throw new ApiError(`Validation failed: ${validation.errors.join(', ')}`);
    }

    snapshots.set(snapshot.id, snapshot);

    res.json({ 
        id: snapshot.id, 
        success: true,
        checksum: snapshot.checksum,
        size: snapshot.gridSize
    });
}));

app.get('/api/snapshots', (req, res) => {
    const result = Array.from(snapshots.values()).map(s => ({
        id: s.id,
        name: s.name,
        gridSize: s.gridSize,
        magneticField: s.magneticField,
        temperature: s.temperature,
        anisotropy: s.anisotropy,
        magnetization: s.magnetization,
        checksum: s.checksum,
        createdAt: s.createdAt,
        hasImage: !!s.metadata.imageData
    })).sort((a, b) => b.id - a.id);
    
    res.json(result);
});

app.get('/api/snapshots/:id', asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id);
    const snapshot = snapshots.get(id);
    
    if (!snapshot) {
        throw new ApiError('Snapshot not found', 404);
    }

    const spinsArray = [];
    for (let i = 0; i < snapshot.gridSize; i++) {
        spinsArray[i] = [];
        for (let j = 0; j < snapshot.gridSize; j++) {
            spinsArray[i][j] = snapshot.spins[i * snapshot.gridSize + j];
        }
    }

    res.json({
        ...snapshot.toJSON(),
        spins: spinsArray
    });
}));

app.delete('/api/snapshots/:id', asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id);
    const existed = snapshots.delete(id);
    res.json({ success: existed, deletedId: id });
}));

app.get('/api/snapshots/:id/export/:format', asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id);
    const format = req.params.format.toLowerCase();
    const snapshot = snapshots.get(id);

    if (!snapshot) {
        throw new ApiError('Snapshot not found', 404);
    }

    const filename = `${snapshot.name.replace(/\s+/g, '_')}_${snapshot.id}`;
    let contentType, data;

    switch (format) {
        case 'json':
            contentType = 'application/json';
            const spinsArray = [];
            for (let i = 0; i < snapshot.gridSize; i++) {
                spinsArray[i] = [];
                for (let j = 0; j < snapshot.gridSize; j++) {
                    spinsArray[i][j] = snapshot.spins[i * snapshot.gridSize + j];
                }
            }
            data = JSON.stringify({
                ...snapshot.toJSON(),
                spins: spinsArray
            }, null, 2);
            res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
            break;

        case 'csv':
            contentType = 'text/csv';
            data = snapshot.toCSV();
            res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
            break;

        case 'svg':
            contentType = 'image/svg+xml';
            data = snapshot.toSVG();
            res.setHeader('Content-Disposition', `attachment; filename="${filename}.svg"`);
            break;

        case 'bin':
            contentType = 'application/octet-stream';
            data = snapshot.toBinary();
            res.setHeader('Content-Disposition', `attachment; filename="${filename}.dsnp"`);
            break;

        case 'bin.gz':
            contentType = 'application/gzip';
            const binaryData = snapshot.toBinary();
            data = zlib.gzipSync(binaryData, { level: 9 });
            res.setHeader('Content-Disposition', `attachment; filename="${filename}.dsnp.gz"`);
            break;

        default:
            throw new ApiError(`Unsupported format: ${format}. Use json, csv, svg, bin, or bin.gz`);
    }

    res.setHeader('Content-Type', contentType);
    res.send(data);
}));

app.get('/api/hysteresis/export/:format', asyncHandler(async (req, res) => {
    const { points } = req.query;
    
    if (!points) {
        throw new ApiError('Points data required');
    }

    const parsedPoints = JSON.parse(points);
    const hysteresis = new HysteresisData(parsedPoints);
    
    const format = req.params.format.toLowerCase();
    const timestamp = new Date().toISOString().slice(0, 10);
    let contentType, data;

    switch (format) {
        case 'json':
            contentType = 'application/json';
            data = JSON.stringify(hysteresis.toJSON(), null, 2);
            res.setHeader('Content-Disposition', `attachment; filename="hysteresis_${timestamp}.json"`);
            break;

        case 'csv':
            contentType = 'text/csv';
            data = hysteresis.toCSV();
            res.setHeader('Content-Disposition', `attachment; filename="hysteresis_${timestamp}.csv"`);
            break;

        case 'svg':
            contentType = 'image/svg+xml';
            data = hysteresis.toSVG();
            res.setHeader('Content-Disposition', `attachment; filename="hysteresis_${timestamp}.svg"`);
            break;

        default:
            throw new ApiError(`Unsupported format: ${format}`);
    }

    res.setHeader('Content-Type', contentType);
    res.send(data);
}));

app.get('/api/snapshots/:id/analysis', asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id);
    const snapshot = snapshots.get(id);

    if (!snapshot) {
        throw new ApiError('Snapshot not found', 404);
    }

    let spinUp = 0, spinDown = 0;
    let domainBoundaries = 0;
    const size = snapshot.gridSize;

    for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
            const spin = snapshot.spins[i * size + j];
            if (spin === 1) spinUp++;
            else spinDown++;

            const right = snapshot.spins[i * size + ((j + 1) % size)];
            const bottom = snapshot.spins[((i + 1) % size) * size + j];
            if (spin !== right) domainBoundaries++;
            if (spin !== bottom) domainBoundaries++;
        }
    }

    const analysis = {
        snapshotId: id,
        gridSize: size,
        magnetization: snapshot.magnetization,
        magneticField: snapshot.magneticField,
        temperature: snapshot.temperature,
        statistics: {
            spinUpCount: spinUp,
            spinDownCount: spinDown,
            spinUpRatio: spinUp / (size * size),
            spinDownRatio: spinDown / (size * size),
            domainBoundaries,
            boundaryDensity: domainBoundaries / (2 * size * size),
            estimatedDomains: Math.floor(Math.sqrt(domainBoundaries / 4))
        },
        checksum: snapshot.checksum
    };

    res.json(analysis);
}));

app.use((err, req, res, next) => {
    console.error('[API Error]', err.message);
    
    const statusCode = err.statusCode || 500;
    const response = {
        error: err.message,
        status: statusCode,
        timestamp: new Date().toISOString()
    };

    if (process.env.NODE_ENV === 'development') {
        response.stack = err.stack;
    }

    res.status(statusCode).json(response);
});

app.use((req, res) => {
    res.status(404).json({
        error: 'Endpoint not found',
        path: req.path,
        method: req.method
    });
});

app.listen(PORT, () => {
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║          磁性材料畴结构模拟 - 后端服务 v1.0.0                  ║');
    console.log('╚══════════════════════════════════════════════════════════════╝');
    console.log(`✅ 服务运行在: http://localhost:${PORT}`);
    console.log(`✅ 健康检查: http://localhost:${PORT}/api/health`);
    console.log(`\n📊 支持的导出格式:`);
    console.log(`   • 畴结构: JSON, CSV, SVG, Binary, GZip Binary`);
    console.log(`   • 磁滞回线: JSON, CSV, SVG`);
    console.log(`\n🔧 工程化特性:`);
    console.log(`   • 数据校验 + Checksum`);
    console.log(`   • 结构化错误处理`);
    console.log(`   • CORS + 静态资源缓存`);
    console.log(`   • 10MB 请求体限制`);
    console.log('');
});
