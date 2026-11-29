'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const userModel = require('../server/models/userModel');
const Session = require('../server/services/Session');
const SessionIdentityService = require('../server/src/services/SessionIdentity');
const createProfileGuards = require('../server/src/security/profileGuards');
const authMiddleware = require('../server/src/middleware/authMiddleware');
const authController = require('../server/controllers/authController');
const {
    resolveRegistrationProfiles,
    requestsPrivilegedProfile
} = require('../server/src/security/RegistrationPolicy');

function fakeResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        clearCookie() { this.cookieCleared = true; return this; }
    };
}

function fakeRequest(profileNames) {
    return {
        sessionID: 'sid-test',
        session: {
            user: {
                UserID: 7,
                Name: 'Usuario viejo',
                Profile: profileNames.map((name, index) => ({ id: index + 1, name }))
            },
            csrfToken: 'csrf'
        },
        headers: {},
        cookies: {}
    };
}

test('el seed ya no crea cuentas demo', () => {
    const seed = fs.readFileSync(
        path.join(__dirname, '..', 'database', 'seed.js'),
        'utf8'
    );

    for (const email of [
        'ana@example.com',
        'bruno@example.com',
        'carla@example.com',
        'empleado@example.com'
    ]) {
        assert.equal(seed.includes(email), false, `Queda la cuenta demo ${email}`);
    }

    assert.match(seed, /SEED_ADMIN_EMAIL/);
    assert.match(seed, /SEED_ADMIN_PASSWORD/);

    const pkg = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', 'package.json'),
        'utf8'
    ));
    assert.equal(pkg.scripts['db:setup:demo'], undefined);
    assert.match(pkg.scripts['db:bootstrap-admin'], /seed\.js/);

    const migrations = fs.readFileSync(
        path.join(__dirname, '..', 'database', 'runMigrations.js'),
        'utf8'
    );
    assert.match(migrations, /if \(!baseline && !withDemo\)/);
    assert.doesNotMatch(migrations, /NODE_ENV === 'production' && !withDemo/);
});

test('el registro publico ignora los perfiles enviados por el cliente', async () => {
    const originals = {
        findProfilesByNames: userModel.findProfilesByNames,
        findByEmail: userModel.findByEmail,
        createUser: userModel.createUser,
        attachProfiles: userModel.attachProfiles,
        getProfilesByUserId: userModel.getProfilesByUserId
    };
    let attached = null;

    try {
        userModel.findProfilesByNames = async names => (
            names.includes('empleado')
                ? [{ id: 19, name: 'empleado', description: 'Portal' }]
                : []
        );
        userModel.findByEmail = async () => null;
        userModel.createUser = async () => ({ id: 77, name: 'Nuevo' });
        userModel.attachProfiles = async (_id, names) => { attached = names; };
        userModel.getProfilesByUserId = async () => [
            { id: 19, name: 'empleado', description: 'Portal' }
        ];

        const result = await Session.Register({
            name: 'Nuevo Usuario',
            email: 'nuevo@example.com',
            password: 'password123',
            profiles: ['admin', 'editor']
        });

        assert.equal(result.success, true);
        assert.deepEqual(attached, ['empleado']);
        assert.deepEqual(
            result.user.Profile.map(profile => profile.name),
            ['empleado']
        );
    } finally {
        Object.assign(userModel, originals);
    }
});

test('la politica de registro siempre devuelve el perfil seguro', () => {
    assert.deepEqual(resolveRegistrationProfiles(['admin', 'viewer']), ['empleado']);
    assert.deepEqual(resolveRegistrationProfiles(), ['empleado']);
});

test('solicitar un perfil de gestion en el registro se rechaza con 403', async () => {
    assert.equal(requestsPrivilegedProfile(['empleado', 'admin']), true);
    assert.equal(requestsPrivilegedProfile(['viewer']), true);
    assert.equal(requestsPrivilegedProfile(['empleado']), false);

    const res = fakeResponse();
    await authController.register({
        body: {
            name: 'Atacante',
            email: 'atacante@example.com',
            password: 'password123',
            profiles: ['admin']
        }
    }, res);

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
});

test('la revalidacion rechaza usuarios inactivos y refresca perfiles vigentes', async () => {
    const inactive = new SessionIdentityService({
        repository: {
            async getUserSecurityContext() {
                return { id: 7, name: 'Inactivo', active: false, person_active: true };
            },
            async getActiveProfilesByUserId() { return []; }
        }
    });
    assert.equal(await inactive.resolve({ UserID: 7 }), null);

    const active = new SessionIdentityService({
        repository: {
            async getUserSecurityContext() {
                return { id: 7, name: 'Nombre real', active: true, person_active: true };
            },
            async getActiveProfilesByUserId() {
                return [{ id: 19, name: 'empleado', description: 'Portal' }];
            }
        }
    });
    const resolved = await active.resolve({
        UserID: 7,
        Name: 'Nombre viejo',
        Profile: [{ id: 1, name: 'admin' }]
    });

    assert.equal(resolved.Name, 'Nombre real');
    assert.deepEqual(resolved.Profile.map(profile => profile.name), ['empleado']);
});

test('authMiddleware no confia en los perfiles guardados en la sesion', async () => {
    const req = fakeRequest(['admin']);
    const res = fakeResponse();
    const original = authMiddleware.constructor;

    // El servicio real consulta PostgreSQL; se sustituye en el modulo mediante
    // una sesion con un usuario que la BD ya no tiene como administrador.
    const identityModule = require('../server/src/services/SessionIdentity');
    const Original = identityModule.prototype.resolve;
    identityModule.prototype.resolve = async () => ({
        UserID: 7,
        Name: 'Usuario real',
        Profile: [{ id: 19, name: 'empleado' }]
    });

    let called = false;
    try {
        await new Promise((resolve, reject) => {
            authMiddleware(req, res, error => {
                called = true;
                if (error) return reject(error);
                return resolve();
            });
        });
    } finally {
        identityModule.prototype.resolve = Original;
    }

    assert.equal(called, true);
    assert.equal(res.statusCode, null);
    assert.deepEqual(req.sessionUser.Profile.map(profile => profile.name), ['empleado']);
    assert.equal(authMiddleware.constructor, original);
});

test('viewer puede consultar pero no registrar despidos', async () => {
    const guards = createProfileGuards();
    const viewer = { sessionUser: { Profile: [{ name: 'viewer' }] } };
    const editor = { sessionUser: { Profile: [{ name: 'editor' }] } };
    const employee = { sessionUser: { Profile: [{ name: 'empleado' }] } };

    function run(guard, req) {
        const res = fakeResponse();
        let passed = false;
        guard(req, res, () => { passed = true; });
        return { passed, status: res.statusCode };
    }

    assert.deepEqual(run(guards.requireManagement, viewer), { passed: true, status: null });
    assert.deepEqual(run(guards.requireWrite, viewer), { passed: false, status: 403 });
    assert.deepEqual(run(guards.requireWrite, editor), { passed: true, status: null });
    assert.deepEqual(run(guards.requireManagement, employee), { passed: false, status: 403 });
});
