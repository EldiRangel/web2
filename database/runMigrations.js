'use strict';

/**
 * Arranque reproducible de la base de datos.
 *
 * Ejecuta los scripts en un orden fijo y deja constancia de cada uno en
 * `schema_migrations`. Un script ya aplicado no se vuelve a ejecutar; si su
 * contenido cambio, el runner se detiene con un mensaje claro en lugar de
 * aplicar una modificacion silenciosa sobre datos reales.
 *
 * Uso:
 *   node database/runMigrations.js               aplica lo que falte
 *   node database/runMigrations.js --baseline     marca lo actual como aplicado
 *   node database/runMigrations.js --with-demo    conserva los datos demo
 */
require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const pool = require('../server/config/database');

const FILES = Object.freeze([
    'database/schema.sql',
    'database/security.sql',
    'database/security_advanced.sql',
    'database/payroll.sql',
    'database/migrations/001_payment_model.sql',
    'database/migrations/002_nomina_venezolana.sql',
    'database/migrations/003_mail_outbox.sql',
    'database/migrations/004_empleados_crear.sql',
    'database/migrations/005_portal_empleado.sql',
    'database/migrations/006_integridad_datos.sql',
    'database/migrations/007_editar_empleado.sql',
    'database/migrations/008_solicitudes_prestamo.sql'
]);

const args = new Set(process.argv.slice(2));
const baseline = args.has('--baseline');
const withDemo = args.has('--with-demo');

function checksum(sql) {
    return crypto.createHash('sha256').update(sql).digest('hex');
}

function hasOwnTransaction(sql) {
    return /^\s*BEGIN\s*;/im.test(sql);
}

async function ensureLedger(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            filename    TEXT PRIMARY KEY,
            checksum    TEXT NOT NULL,
            applied_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

async function appliedChecksums(client) {
    const result = await client.query('SELECT filename, checksum FROM schema_migrations');
    return new Map(result.rows.map(row => [row.filename, row.checksum]));
}

async function markApplied(client, filename, hash) {
    await client.query(
        `INSERT INTO schema_migrations (filename, checksum)
         VALUES ($1, $2)
         ON CONFLICT (filename) DO UPDATE SET checksum = EXCLUDED.checksum`,
        [filename, hash]
    );
}

async function run() {
    const client = await pool.connect();

    try {
        await ensureLedger(client);
        const applied = await appliedChecksums(client);

        for (const filename of FILES) {
            const fullPath = path.resolve(process.cwd(), filename);
            if (!fs.existsSync(fullPath)) {
                throw new Error(`Falta el archivo de migracion: ${filename}`);
            }

            const sql = fs.readFileSync(fullPath, 'utf8');
            const hash = checksum(sql);
            const previous = applied.get(filename);

            if (baseline) {
                await markApplied(client, filename, hash);
                console.log(`  baseline  ${filename}`);
                continue;
            }

            if (previous === hash) {
                console.log(`  omitida   ${filename}`);
                continue;
            }

            if (previous) {
                throw new Error(
                    `${filename} ya estaba aplicado pero cambio. ` +
                    'Las migraciones aplicadas no se modifican: crea una nueva migracion.'
                );
            }

            const wrapped = hasOwnTransaction(sql) ? sql : `BEGIN;\n${sql}\nCOMMIT;`;
            try {
                await client.query(wrapped);
                await markApplied(client, filename, hash);
                console.log(`  aplicada  ${filename}`);
            } catch (error) {
                try { await client.query('ROLLBACK'); } catch (_) { /* sin transaccion activa */ }
                throw new Error(`No se pudo aplicar ${filename}: ${error.message}`);
            }
        }

        if (!baseline && !withDemo) {
            const { purgeDemo } = require('./purgeDemo');
            const removed = await purgeDemo(client, { dryRun: false });
            console.log(`  purga     datos demo eliminados (${removed.resumen})`);
        }

        console.log('Migraciones al dia.');
    } finally {
        client.release();
        await pool.end();
    }
}

run().catch(error => {
    console.error('[Migraciones]', error.message);
    process.exitCode = 1;
});
