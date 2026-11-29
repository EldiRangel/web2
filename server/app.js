require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const os = require('os');

const sessionMiddleware = require('./config/session');
const createPageRoutes = require('./routes/pageRoutes');
const authRoutes = require('./routes/authRoutes');
const errorHandler = require('./middleware/errorHandler');
const payrollRoutes = require('./routes/payrollRoutes');
const security = require('./src/security');
const { createDispatcherRouter } = require('./src/dispatcher/Server');
const {
    corsOrigins,
    trustProxy,
    validateProductionConfig
} = require('./config/environment');

const PORT = process.env.PORT || 3000;
const REACT_DIST = path.join(__dirname, '..', 'frontend', 'dist');
const isProduction = process.env.NODE_ENV === 'production';

// Rate limit: login y endpoints sensibles (max 10 peticiones por minuto por IP)
const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Demasiados intentos. Intenta de nuevo en un minuto.' }
});

// Rate limit: API general (max 100 peticiones por minuto por IP)
const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false
});

// CSRF: valida token en sesion para metodos que cambian estado (excepto rutas publicas de auth)
function csrfProtection(req, res, next) {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
        return next();
    }
    const publicAuth = [
        '/api/auth/login',
        '/api/auth/register',
        '/api/auth/refresh',
        '/api/auth/logout'
    ];
    if (publicAuth.includes(req.path)) {
        return next();
    }
    const token = req.headers['x-csrf-token'] || req.body._csrf || req.query._csrf;
    const sessionToken = req.session && req.session.csrfToken;
    let valid = false;
    if (typeof token === 'string' && typeof sessionToken === 'string'
        && token.length === sessionToken.length) {
        valid = crypto.timingSafeEqual(Buffer.from(token), Buffer.from(sessionToken));
    }
    if (!valid) {
        return res.status(403).json({ success: false, message: 'Token CSRF invalido.' });
    }
    next();
}

function generateCsrfToken(req, res, next) {
    // No crear sesiones PostgreSQL para visitantes anonimos: solo se genera
    // el token al consultar /api o cuando ya existe una sesion autenticada.
    if (req.session && (req.session.user || req.path === '/api')) {
        if (!req.session.csrfToken) {
            req.session.csrfToken = crypto.randomBytes(32).toString('hex');
        }
        res.locals.csrfToken = req.session.csrfToken;
        if (req.session.user) res.set('X-CSRF-Token', req.session.csrfToken);
    }
    next();
}

function corsAllowance(req) {
    const configured = corsOrigins();
    const origin = req.headers.origin;
    if (!origin) return true;
    if (configured.includes(origin)) return true;

    // Misma origen: la IP de la LAN tambien debe funcionar sin configurar CORS.
    try {
        return new URL(origin).host === req.headers.host;
    } catch (error) {
        return false;
    }
}

async function createApp() {
    const app = express();

    // Detras de reverse proxy se configura expresamente; expuesto a la LAN,
    // confiar en X-Forwarded-For permitiria evadir el rate limiting.
    app.set('trust proxy', trustProxy());

    // Seguridad de cabeceras (Helmet)
    app.use(helmet({
        contentSecurityPolicy: {
            useDefaults: false,
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                frameAncestors: ["'none'"],
                formAction: ["'self'"],
                imgSrc: ["'self'", 'data:'],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"]
            }
        },
        crossOriginEmbedderPolicy: false,
        hsts: isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
    }));

    // CORS con credenciales
    // Esta version de `cors` no pasa `req` al callback de origin, asi que la
    // decision se toma antes y solo los origenes permitidos llegan al middleware.
    app.use((req, res, next) => {
        if (req.headers.origin && !corsAllowance(req)) {
            return res.status(403).json({ success: false, message: 'Origen no permitido.' });
        }
        return next();
    });

    app.use(cors({
        origin: true,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Authorization']
    }));

    app.use(express.json({ limit: '10kb' }));
    app.use(express.urlencoded({ extended: true }));
    app.use(cookieParser());

    // Cabeceras anti-cache para rutas de API
    app.use((req, res, next) => {
        if (req.path.startsWith('/api')) {
            res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.set('Pragma', 'no-cache');
        }
        next();
    });

    // Sesion de Express. Debe ejecutarse antes de las paginas y del API.
    app.use(sessionMiddleware);

    // Generar/injectar token CSRF en sesion
    app.use(generateCsrfToken);

    // Proteccion CSRF para mutaciones
    app.use(csrfProtection);

    // Rate limit general en API
    app.use('/api', apiLimiter);

    // Rate limit mas estricto en login/registro
    app.use('/api/auth/login', authLimiter);
    app.use('/api/auth/register', authLimiter);

    // Assets compilados por Vite. El HTML se entrega desde pageRoutes para
    // conservar la validación de sesión y el redireccionamiento por perfil.
    app.use('/assets', express.static(path.join(REACT_DIST, 'assets'), {
        immutable: true,
        maxAge: '1y'
    }));

    // Paginas del frontend React (protegidas según la sesión).
    app.use(createPageRoutes());

    // API
    app.get('/api', (req, res) => {
        res.json({
            success: true,
            message: 'API activa. POST /api/auth/login | POST /api/dispatcher',
            csrfToken: res.locals.csrfToken || null,
            isDev: !isProduction
        });
    });

    app.use('/api', authRoutes);
    app.use(payrollRoutes);

    // Unico endpoint para operaciones de negocio.
    app.use('/api', createDispatcherRouter({ security }));

    app.use((req, res) => {
        res.status(404).json({ success: false, message: 'Ruta no encontrada' });
    });

    app.use(errorHandler);

    return app;
}

function primaryAddress() {
    const interfaces = os.networkInterfaces();
    const addresses = [];

    for (const entries of Object.values(interfaces)) {
        for (const entry of entries || []) {
            if (entry.family === 'IPv4' && !entry.internal) {
                addresses.push(entry.address);
            }
        }
    }

    const unique = [...new Set(addresses)];
    const lan = unique.find(address => (
        /^192\.168\./.test(address)
        || /^10\./.test(address)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(address)
    ));

    return lan || unique[0] || 'localhost';
}

async function start() {
    if (isProduction) validateProductionConfig();

    const app = await createApp();

    // 0.0.0.0 permite entrar desde otros dispositivos de la misma red.
    return app.listen(PORT, '0.0.0.0', () => {
        // Una sola URL para todos: el servidor redirige a `/mi-cuenta` cuando
        // el perfil es exclusivamente de empleado y al panel en los demas casos.
        console.log(`Sistema de Nomina: http://${primaryAddress()}:${PORT}/`);
    });
}

if (require.main === module) {
    start().catch(error => {
        console.error('[Server] No se pudo iniciar:', error);
        process.exit(1);
    });
}

module.exports = {
    createApp,
    start
};
