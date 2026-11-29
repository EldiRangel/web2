'use strict';

/**
 * Arranque explicito. El entorno se toma de `.env`; este archivo NO fuerza
 * NODE_ENV=production, porque eso activaba cookies `secure` y rompia el
 * acceso por HTTP desde la red local.
 *
 * Para produccion: NODE_ENV=production en `.env` junto con SESSION_SECRET,
 * JWT_SECRET, DB_PASSWORD y, si aplica, COOKIE_SECURE=true.
 */
const { start } = require('./app');

start().catch(error => {
    console.error('[Server] No se pudo iniciar:', error.message);
    process.exit(1);
});
