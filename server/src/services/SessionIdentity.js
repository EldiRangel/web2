'use strict';

const SecurityRepository = require('../repositories/SecurityRepository');

/**
 * Revalida la identidad de cada peticion contra PostgreSQL.
 *
 * El Dispatcher ya lo hacia por su cuenta; las rutas personalizadas y las
 * paginas HTML no. Con este servicio una revocacion de permisos o una baja
 * de usuario deja de ser efectiva en la siguiente peticion, no al expirar
 * la cookie.
 */
class SessionIdentityService {
    constructor({ repository = new SecurityRepository() } = {}) {
        this.repository = repository;
    }

    async resolve(sessionUser) {
        const userId = Number(sessionUser && sessionUser.UserID);
        if (!Number.isSafeInteger(userId) || userId <= 0) return null;

        const user = await this.repository.getUserSecurityContext(userId);
        if (!user || user.active !== true || user.person_active === false) {
            return null;
        }

        const profiles = await this.repository.getActiveProfilesByUserId(userId);

        return {
            UserID: userId,
            Name: user.name,
            Profile: (profiles || []).map(profile => ({
                id: profile.id,
                name: profile.name,
                description: profile.description
            }))
        };
    }
}

module.exports = SessionIdentityService;
