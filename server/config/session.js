//configuracion del Middleware
const session = require('express-session'); 
const PgStore = require('connect-pg-simple')(session);
const pool    = require('./database');
const isProduction = process.env.NODE_ENV === 'production';
const cookieName   = process.env.SESSION_COOKIE_NAME || 'sid';
const sessionSecret = process.env.SESSION_SECRET || 'dev-secret-change-me';
const { cookiePolicy } = require('./environment');

// Valida
if (isProduction && (!process.env.SESSION_SECRET || sessionSecret.length < 16)) {
    throw new Error(
        'session_secret es obligatorio y debe tener al menos 16 caracteres cuando NODE_ENV=production'
    );
}

// Crea el middleware de sesion con cookie y PgStore
const sessionMiddleware = session({
    name: cookieName,
    store: new PgStore({
        pool,
        tableName: 'session',
        createTableIfMissing: true
    }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
        httpOnly: true,
        ...cookiePolicy(),
        maxAge: parseInt(process.env.SESSION_MAX_AGE || '3600000', 10)
    }
});

module.exports = sessionMiddleware;
