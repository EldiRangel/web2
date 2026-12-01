'use strict';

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
    resolveRegistrationProfiles,
    requestsPrivilegedProfile
};
