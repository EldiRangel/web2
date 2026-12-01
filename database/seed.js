'use strict';
// Carga entorno, bcrypt y conexión a la BD.
require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('../server/config/database');

// Lee las credenciales del entorno.
const email = String(process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
const name = String(process.env.SEED_ADMIN_NAME || 'Administrador').trim();
const password = process.env.SEED_ADMIN_PASSWORD || '';

// Bloquea el seed en producción sin autorización.
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_ADMIN_SEED !== 'true') {
    console.error(
        'Seed denegado: NODE_ENV=production. Define ALLOW_ADMIN_SEED=true ' +
        'para crear el administrador inicial.'
    );
    process.exit(1);
}

// Exige correo y contraseña.
if (!email || !password) {
    console.error(
        'Sin credenciales: define SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD. ' +
        'Ya no existen cuentas demo.'
    );
    process.exit(1);
}

// Crea persona, usuario y perfil admin.
async function seed() {
    // Abre la conexión.
    const client = await pool.connect();

    // Inicia la transacción.
    try {
        await client.query('BEGIN');

        // Crea la persona si no existe.
        const person = await client.query(
            `INSERT INTO person (name, email, active)
             VALUES ($1, $2, TRUE)
             ON CONFLICT (email) DO NOTHING
             RETURNING id`,
            [name, email]
        );

        // Toma el id de persona creado o existente.
        let personId = person.rows[0] && person.rows[0].id;
        if (!personId) {
            personId = (await client.query(
                'SELECT id FROM person WHERE email = $1', [email]
            )).rows[0].id;
        }

        // Cifra la contraseña.
        const hash = await bcrypt.hash(password, 12);
        // Crea el usuario administrador.
        const user = await client.query(
            `INSERT INTO users (name, email, password, person_id, active)
             VALUES ($1, $2, $3, $4, TRUE)
             ON CONFLICT (email) DO NOTHING
             RETURNING id`,
            [name, email, hash, personId]
        );

        // No cambia contraseñas de usuarios existentes.
        if (!user.rows[0]) {
            await client.query('COMMIT');
            console.log(`  omitido   ${email} (ya existia, no se cambio su contrasena)`);
            return;
        }

        // Asigna el perfil admin.
        await client.query(
            `INSERT INTO user_profiles (user_id, profile_id, active)
             SELECT $1, id, TRUE FROM profiles
              WHERE name = 'admin' AND active = TRUE
             ON CONFLICT (user_id, profile_id) DO NOTHING`,
            [user.rows[0].id]
        );

        // Confirma la creación.
        await client.query('COMMIT');
        console.log(`  creado    ${email} (admin)`);
    // Revierte ante errores.
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    // Libera la conexión al terminar.
    } finally {
        client.release();
    }
}

// Ejecuta el seed y cierra el pool.
seed()
    .catch(error => {
        console.error('[Seed]', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end();
    });
