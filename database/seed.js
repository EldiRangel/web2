'use strict';

/**
 * Arranque de un administrador inicial.
 *
 * Ya no se crean cuentas demo. Este script solo actua cuando el operador
 * define explicitamente SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD, y nunca
 * sobreescribe la contrasena de un usuario que ya exista.
 *
 *   SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... npm run db:bootstrap-admin
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('../server/config/database');

const email = String(process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
const name = String(process.env.SEED_ADMIN_NAME || 'Administrador').trim();
const password = process.env.SEED_ADMIN_PASSWORD || '';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_ADMIN_SEED !== 'true') {
    console.error(
        'Seed denegado: NODE_ENV=production. Define ALLOW_ADMIN_SEED=true ' +
        'para crear el administrador inicial.'
    );
    process.exit(1);
}

if (!email || !password) {
    console.error(
        'Sin credenciales: define SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD. ' +
        'Ya no existen cuentas demo.'
    );
    process.exit(1);
}

async function seed() {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const person = await client.query(
            `INSERT INTO person (name, email, active)
             VALUES ($1, $2, TRUE)
             ON CONFLICT (email) DO NOTHING
             RETURNING id`,
            [name, email]
        );

        let personId = person.rows[0] && person.rows[0].id;
        if (!personId) {
            personId = (await client.query(
                'SELECT id FROM person WHERE email = $1', [email]
            )).rows[0].id;
        }

        const hash = await bcrypt.hash(password, 12);
        const user = await client.query(
            `INSERT INTO users (name, email, password, person_id, active)
             VALUES ($1, $2, $3, $4, TRUE)
             ON CONFLICT (email) DO NOTHING
             RETURNING id`,
            [name, email, hash, personId]
        );

        if (!user.rows[0]) {
            await client.query('COMMIT');
            console.log(`  omitido   ${email} (ya existia, no se cambio su contrasena)`);
            return;
        }

        await client.query(
            `INSERT INTO user_profiles (user_id, profile_id, active)
             SELECT $1, id, TRUE FROM profiles
              WHERE name = 'admin' AND active = TRUE
             ON CONFLICT (user_id, profile_id) DO NOTHING`,
            [user.rows[0].id]
        );

        await client.query('COMMIT');
        console.log(`  creado    ${email} (admin)`);
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

seed()
    .catch(error => {
        console.error('[Seed]', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end();
    });
