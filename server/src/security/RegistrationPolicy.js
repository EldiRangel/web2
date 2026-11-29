'use strict';

/**
 * Politica de registro publico.
 *
 * El cliente NO puede elegir perfiles: aceptar `profiles` desde el cuerpo
 * permitia createar un administrador sin control. El unico perfil que se
 * concede automaticamente es el del portal del empleado; cualquier perfil
 * de gestion debe ser asignado por un administrador.
 */
const SELF_REGISTRATION_PROFILES = Object.freeze(['empleado']);
const PRIVILEGED_PROFILES = Object.freeze(['admin', 'editor', 'viewer']);

function resolveRegistrationProfiles() {
    return [...SELF_REGISTRATION_PROFILES];
}

function requestsPrivilegedProfile(profiles) {
    if (!Array.isArray(profiles)) return false;
    const privileged = new Set(PRIVILEGED_PROFILES);
    return profiles.some(profile => privileged.has(String(profile || '').toLowerCase()));
}

module.exports = {
    SELF_REGISTRATION_PROFILES,
    PRIVILEGED_PROFILES,
    resolveRegistrationProfiles,
    requestsPrivilegedProfile
};
