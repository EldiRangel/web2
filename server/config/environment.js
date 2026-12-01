'use strict';

const isProduction = process.env.NODE_ENV === 'production';

let jwtWarningShown = false;

// Exige una variable de entorno obligatoria 
function requireEnv(name, { minLength = 0 } = {}) {
    const value = process.env[name];
    if (!value || (minLength && String(value).length < minLength)) {
        throw new Error(
            `${name} es obligatorio` +
            (minLength ? ` y debe tener al menos ${minLength} caracteres` : '') +
            ' de manera obligatoria '
        );
    }
    return value;
}

// Obtiene el JWT 
function getJwtSecret() {
    if (isProduction) return requireEnv('JWT_SECRET', { minLength: 32 });

    if (!process.env.JWT_SECRET && !jwtWarningShown) {
        jwtWarningShown = true;
        console.warn(
            'falta el JWT ' +
            'Configuralo antes de exponer el servidor.'
        );
    }
    return process.env.JWT_SECRET || 'dev-jwt-secret-change-me';
}

function parseBoolean(value, fallback) {
    if (value === undefined || value === '') return fallback;
    return /^(1|true|yes|on)$/i.test(String(value));
}

// cookie
function cookiePolicy() {
    const secure = parseBoolean(process.env.COOKIE_SECURE, isProduction);
    const sameSite = process.env.COOKIE_SAMESITE || (secure ? 'none' : 'lax');
    return { secure, sameSite };
}

// configuracion de proxies
function trustProxy() {
    const raw = process.env.TRUST_PROXY;
    if (raw === undefined || raw === '' || /^(0|false|no|off)$/i.test(raw)) return false;
    if (/^\d+$/.test(raw)) return Number(raw);
    return /^(true|1|yes|on)$/i.test(raw);
}

// Obtiene la lista CORS 
function corsOrigins() {
    return String(process.env.CORS_ORIGIN || '')
        .split(',')
        .map(origin => origin.trim())
        .filter(Boolean);
}

function validateProductionConfig() {
    requireEnv('SESSION_SECRET', { minLength: 16 });
    requireEnv('JWT_SECRET', { minLength: 32 });
    requireEnv('DB_PASSWORD');

    // En produccion la sesion solo puede viajar por HTTPS.
    if (!cookiePolicy().secure) {
        throw new Error(
            'COOKIE_SECURE debe ser true cuando NODE_ENV=production. ' +
            'No expongas el sistema por HTTP.'
        );
    }

    // El servidor no termina TLS: necesita un proxy HTTPS delante.
    if (trustProxy() === false) {
        throw new Error(
            'TRUST_PROXY debe configurarse cuando NODE_ENV=production ' +
            'detras de un proxy HTTPS (por ejemplo, TRUST_PROXY=1).'
        );
    }
}

module.exports = {
    isProduction,
    getJwtSecret,
    cookiePolicy,
    corsOrigins,
    trustProxy,
    validateProductionConfig
};
