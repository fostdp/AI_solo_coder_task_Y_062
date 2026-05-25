const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'magnetic_sim.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS parameters (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            magnetic_field REAL NOT NULL,
            temperature REAL NOT NULL,
            anisotropy REAL NOT NULL,
            magnetization REAL NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            grid_size INTEGER NOT NULL,
            spins TEXT NOT NULL,
            magnetic_field REAL NOT NULL,
            temperature REAL NOT NULL,
            anisotropy REAL NOT NULL,
            magnetization REAL NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

module.exports = db;
