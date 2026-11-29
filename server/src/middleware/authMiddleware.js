'use strict';

const Session = require('../../services/Session');
const SessionIdentityService = require('../services/SessionIdentity');

const identityService = new SessionIdentityService();

/**
 * Obtiene la identidad exclusivamente de la sesion validada por Express
 * Session y la revalida contra PostgreSQL en cada peticion. Los perfiles y
 * permisos nunca se toman del cuerpo de la peticion ni quedan congelados
 * en la cookie despues de una revocacion.
 */
module.exports = async function authMiddleware(req, res, next) {
    const sessionUser = Session.GetSession(req);

    if (!sessionUser) {
        return res.status(401).json({
            success: false,
            message: 'No hay una sesion activa. Inicia sesion primero.'
        });
    }

    const userId = Number(sessionUser.UserID);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
        return res.status(401).json({
            success: false,
            message: 'La sesion no contiene un usuario valido.'
        });
    }

    let freshUser;
    try {
        freshUser = await identityService.resolve(sessionUser);
    } catch (error) {
        console.error('[Auth] No se pudo revalidar la sesion:', error);
        return res.status(503).json({
            success: false,
            message: 'No se pudo validar la sesion. Intenta de nuevo.'
        });
    }

    if (!freshUser) {
        res.clearCookie(process.env.SESSION_COOKIE_NAME || 'sid', { path: '/' });
        return res.status(401).json({
            success: false,
            message: 'La cuenta ya no esta activa. Inicia sesion de nuevo.'
        });
    }

    req.session.user = freshUser;
    req.sessionUser = freshUser;
    req.securityContext = Object.freeze({
        userId: freshUser.UserID,
        name: freshUser.Name,
        sessionId: req.sessionID || null
    });

    return next();
};
