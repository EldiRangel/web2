'use strict';

const { MANAGEMENT_PROFILES, WRITE_PROFILES, hasAnyProfile } = require('./profiles');

/**
 * Guardas para las rutas personalizadas (fuera del Dispatcher).
 * Todas ellas trabajan sobre req.sessionUser, construido por el servidor.
 */
function createProfileGuards() {
    function guard(allowed, message) {
        return function profileGuard(req, res, next) {
            if (!hasAnyProfile(req.sessionUser && req.sessionUser.Profile, allowed)) {
                return res.status(403).json({ success: false, message });
            }
            return next();
        };
    }

    return {
        requireManagement: guard(
            MANAGEMENT_PROFILES,
            'No tienes permiso para consultar esta informacion.'
        ),
        requireWrite: guard(
            WRITE_PROFILES,
            'No tienes permiso para realizar esta accion.'
        ),
        hasManagementProfile(req) {
            return hasAnyProfile(
                req.sessionUser && req.sessionUser.Profile,
                MANAGEMENT_PROFILES
            );
        }
    };
}

module.exports = createProfileGuards;
