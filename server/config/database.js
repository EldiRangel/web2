const { Pool } = require('pg');
require('dotenv').config();

if (!process.env.DB_PASSWORD) {
    throw new Error('DB_PASSWORD es obligatorio. Definelo en el archivo .env.');
}

// Crea el pool con los datos del archivo .env
const pool = new Pool({
    host:     process.env.DB_HOST     || 'localhost',
    port:     parseInt(process.env.DB_PORT || '5432', 10),
    user:     process.env.DB_USER     || 'postgres',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME     || 'login_session_db'
});

// Registra errores inesperados del pool
pool.on('error', (err) => {
    console.error('[PostgreSQL] Error inesperado en el pool:', err);
});

module.exports = pool;

