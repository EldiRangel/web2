'use strict';

// Carga entorno, utilidades y conexión a la BD.
require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const pool = require('../server/config/database');

// Define el orden fijo de los scripts SQL.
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
    'database/migrations/008_solicitudes_prestamo.sql',
    'database/migrations/009_remove_password_recovery.sql'
]);

// Lee las opciones de línea de comandos.
const args = new Set(process.argv.slice(2));
const baseline = args.has('--baseline');
const withDemo = args.has('--with-demo');

// Calcula el hash SHA-256 de un script.
function checksum(sql) {
    return crypto.createHash('sha256').update(sql).digest('hex');
}

// Detecta scripts que ya abren transacción.
function hasOwnTransaction(sql) {
    return /^\s*BEGIN\s*;/im.test(sql);
}

// Crea la tabla de registro de migraciones.
async function ensureLedger(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            filename    TEXT PRIMARY KEY,
            checksum    TEXT NOT NULL,
            applied_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);
}

// Obtiene las migraciones ya aplicadas.
async function appliedChecksums(client) {
    const result = await client.query('SELECT filename, checksum FROM schema_migrations');
    return new Map(result.rows.map(row => [row.filename, row.checksum]));
}

// Registra una migración como aplicada.
async function markApplied(client, filename, hash) {
    await client.query(
        `INSERT INTO schema_migrations (filename, checksum)
         VALUES ($1, $2)
         ON CONFLICT (filename) DO UPDATE SET checksum = EXCLUDED.checksum`,
        [filename, hash]
    );
}

// Ejecuta las migraciones en orden.
async function run() {
    // Abre una conexión con la base de datos.
    const client = await pool.connect();

    // Prepara y consulta el registro de migraciones.
    try {
        await ensureLedger(client);
        const applied = await appliedChecksums(client);

        // Recorre cada archivo en orden.
        for (const filename of FILES) {
            // Resuelve la ruta del archivo.
            const fullPath = path.resolve(process.cwd(), filename);
            // Verifica que exista el archivo.
            if (!fs.existsSync(fullPath)) {
                throw new Error(`Falta el archivo de migracion: ${filename}`);
            }

            // Lee el contenido del script SQL.
            const sql = fs.readFileSync(fullPath, 'utf8');
            // Calcula su huella para comparar.
            const hash = checksum(sql);
            const previous = applied.get(filename);

            // Marca todo como aplicado sin ejecutar.
            if (baseline) {
                await markApplied(client, filename, hash);
                console.log(`  baseline  ${filename}`);
                continue;
            }

            // Omite migraciones ya aplicadas.
            if (previous === hash) {
                console.log(`  omitida   ${filename}`);
                continue;
            }

            // Rechaza cambios en migraciones aplicadas.
            if (previous) {
                throw new Error(
                    `${filename} ya estaba aplicado pero cambio. ` +
                    'Las migraciones aplicadas no se modifican: crea una nueva migracion.'
                );
            }

            // Envuelve el SQL en una transacción.
            const wrapped = hasOwnTransaction(sql) ? sql : `BEGIN;\n${sql}\nCOMMIT;`;
            // Aplica la migración y la registra.
            try {
                await client.query(wrapped);
                await markApplied(client, filename, hash);
                console.log(`  aplicada  ${filename}`);
            // Revierte y detiene ante errores.
            } catch (error) {
                try { await client.query('ROLLBACK'); } catch (_) { /* sin transaccion activa */ }
                throw new Error(`No se pudo aplicar ${filename}: ${error.message}`);
            }
        }

        // Elimina datos demo al finalizar.
        if (!baseline && !withDemo) {
            const { purgeDemo } = require('./purgeDemo');
            const removed = await purgeDemo(client, { dryRun: false });
            console.log(`  purga     datos demo eliminados (${removed.resumen})`);
        }

        // Informa que todo está al día.
        console.log('Migraciones al dia.');
    // Libera la conexión al terminar.
    } finally {
        client.release();
        await pool.end();
    }
}

// Arranca el proceso y captura fallos.
run().catch(error => {
    console.error('[Migraciones]', error.message);
    process.exitCode = 1;
});
