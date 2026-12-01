'use strict';

// Ejecuta un archivo SQL contra la base de datos.
// Carga entorno, utilidades y conexión.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pool = require('../server/config/database');

// Obtiene el archivo indicado por argumento.
const requestedFile = process.argv[2];

// Valida que se indicara un archivo.
if (!requestedFile) {
    console.error('Uso: node database/runSql.js <archivo.sql>');
    process.exit(1);
}

// Resuelve la ruta del archivo SQL.
const sqlPath = path.resolve(process.cwd(), requestedFile);
// Lee el contenido del SQL.
const sql = fs.readFileSync(sqlPath, 'utf8');

// Conecta y ejecuta el SQL.
(async () => {
    // Abre la conexión con la BD.
    const client = await pool.connect();

    // Ejecuta la sentencia leída.
    try {
        await client.query(sql);
        console.log(`SQL ejecutado correctamente: ${requestedFile}`);
    // Revierte si la ejecución falla.
    } catch (error) {
        try {
            await client.query('ROLLBACK');
        } catch (rollbackError) {
          
        }
        console.error(`Error al ejecutar ${requestedFile}:`, error.message);
        process.exitCode = 1;
    // Libera la conexión al terminar.
    } finally {
        client.release();
        await pool.end();
    }
})();
