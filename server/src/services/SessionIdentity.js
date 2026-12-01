'use strict';

const SecurityRepository = require('../repositories/SecurityRepository');

class SessionIdentityService {
    // Inyecta el repositorio de seguridad
    constructor({ repository = new SecurityRepository() } = {}) {
        this.repository = repository;
    }
    // Devuelve el usuario vigente o null si ya no esta activo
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
