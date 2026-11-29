'use strict';

const MANAGEMENT_PROFILES = Object.freeze(['admin', 'editor', 'viewer']);
const WRITE_PROFILES = Object.freeze(['admin', 'editor']);
const EMPLOYEE_PROFILE = 'empleado';

function normalizeProfileNames(profiles = []) {
    if (!Array.isArray(profiles)) return [];
    return profiles
        .map(profile => String((profile && profile.name) || profile || '').toLowerCase())
        .filter(Boolean);
}

function hasAnyProfile(profiles, allowed) {
    const names = normalizeProfileNames(profiles);
    const allowedSet = new Set(allowed.map(name => String(name).toLowerCase()));
    return names.some(name => allowedSet.has(name));
}

function isEmployeePortalOnly(profiles) {
    const names = normalizeProfileNames(profiles);
    return names.includes(EMPLOYEE_PROFILE)
        && !names.some(name => MANAGEMENT_PROFILES.includes(name));
}

module.exports = {
    MANAGEMENT_PROFILES,
    WRITE_PROFILES,
    EMPLOYEE_PROFILE,
    normalizeProfileNames,
    hasAnyProfile,
    isEmployeePortalOnly
};
