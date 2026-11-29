'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');

const Session = require('../services/Session');
const SessionIdentityService = require('../src/services/SessionIdentity');
const { isEmployeePortalOnly } = require('../src/security/profiles');

const REACT_DIST = path.join(__dirname, '..', '..', 'frontend', 'dist');
const REACT_INDEX = path.join(REACT_DIST, 'index.html');
const identityService = new SessionIdentityService();

const MANAGEMENT_PATHS = [
    '/',
    '/index.html',
    '/dashboard',
    '/empleados',
    '/prenomina',
    '/nomina',
    '/bonos',
    '/horas-extra',
    '/tiempo',
    '/prestamos',
    '/conceptos',
    '/despidos',
    '/reportes',
    '/correos'
];

function reactIndexAvailable() {
    return fs.existsSync(REACT_INDEX);
}

function sendReactIndex(res) {
    if (reactIndexAvailable()) return res.sendFile(REACT_INDEX);
    return res.status(503).send('El frontend React no está compilado. Ejecuta npm run build:react.');
}

/**
 * Rutas HTML del frontend React.
 *
 * El servidor conserva el control de acceso: las paginas privadas solo se
 * entregan con sesion revalidada contra PostgreSQL. Los usuarios del portal
 * del empleado se envian a una vista movil propia; el personal administrativo
 * conserva el panel completo.
 */
async function resolvePageUser(req, res) {
    const sessionUser = Session.GetSession(req);
    if (!sessionUser) return null;

    try {
        const fresh = await identityService.resolve(sessionUser);
        if (!fresh) {
            res.clearCookie(process.env.SESSION_COOKIE_NAME || 'sid', { path: '/' });
            return null;
        }
        req.session.user = fresh;
        req.sessionUser = fresh;
        return fresh;
    } catch (error) {
        console.error('[Paginas] No se pudo revalidar la sesion:', error);
        return undefined;
    }
}

function serviceUnavailable(res) {
    return res.status(503).send('No se pudo validar la sesion. Intenta de nuevo.');
}

function landingPath(user) {
    return isEmployeePortalOnly(user && user.Profile) ? '/mi-cuenta' : '/';
}

function createPageRoutes() {
    const router = express.Router();

    async function managementPage(req, res) {
        const user = await resolvePageUser(req, res);
        if (user === undefined) return serviceUnavailable(res);
        if (!user) return res.redirect('/login');
        if (isEmployeePortalOnly(user.Profile)) return res.redirect('/mi-cuenta');
        return sendReactIndex(res);
    }

    router.get(MANAGEMENT_PATHS, managementPage);

    async function employeePortalPage(req, res) {
        const user = await resolvePageUser(req, res);
        if (user === undefined) return serviceUnavailable(res);
        if (!user) return res.redirect('/login');
        return sendReactIndex(res);
    }

    router.get(['/mi-cuenta', '/mi-cuenta.html'], employeePortalPage);

    router.get(['/login', '/login.html'], async (req, res) => {
        const user = await resolvePageUser(req, res);
        if (user === undefined) return serviceUnavailable(res);
        if (user) return res.redirect(landingPath(user));
        return sendReactIndex(res);
    });

    return router;
}

module.exports = createPageRoutes;
