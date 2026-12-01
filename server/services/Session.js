// Gestiona registro, autenticacion, sesiones y tokens de actualizacion
const bcrypt    = require('bcrypt');
const userModel = require('../models/userModel');
const crypto    = require('crypto');
const { resolveRegistrationProfiles } = require('../src/security/RegistrationPolicy');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES     = 15;

const Session = {

    // Lista los perfiles activos
    async ListProfiles() {
        const rows = await userModel.listProfiles();
        return {
            success: true,
            profiles: rows.map(p => ({
                id:          p.id,
                name:        p.name,
                description: p.description
            }))
        };
    },

 
    // Valida y crea un usuario con su perfil por defecto
    async Register({ name, email, password }) {
        if (!name || !email || !password) {
            return { success: false, message: 'Nombre, email y contrasena son obligatorios' };
        }
        if (typeof name !== 'string' || name.trim().length < 2) {
            return { success: false, message: 'El nombre debe tener al menos 2 caracteres' };
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return { success: false, message: 'El email no tiene un formato valido' };
        }

        if (password.length < 6) {
            return { success: false, message: 'La contrasena debe tener al menos 6 caracteres' };
        }

        // Los perfiles se resuelven en servidor; el cliente no participa.
        const profiles = resolveRegistrationProfiles();
        const perfilesValidos = await userModel.findProfilesByNames(profiles);
        if (perfilesValidos.length !== profiles.length) {
            return {
                success: false,
                message: 'El perfil de registro no esta disponible. Contacta al administrador.'
            };
        }

        const existing = await userModel.findByEmail(email);
        if (existing) {
            return { success: false, message: 'El email ya esta registrado' };
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const newUser = await userModel.createUser({
            name:  name.trim(),
            email: email.toLowerCase().trim(),
            passwordHash
        });

        await userModel.attachProfiles(newUser.id, profiles);

        const profileRows = await userModel.getProfilesByUserId(newUser.id);

        return {
            success: true,
            message: 'Usuario registrado correctamente',
            user: {
                UserID: newUser.id,
                Name:   newUser.name,
                Profile: profileRows.map(p => ({
                    id:          p.id,
                    name:        p.name,
                    description: p.description
                }))
            }
        };
    },

    // Compara credenciales y devuelve el usuario con perfiles
    async Authenticate(userName, password) {
        if (!userName || !password) {
            return { success: false, message: 'Usuario y contrasena son obligatorios' };
        }

        const user = await userModel.findByEmail(userName);
        if (!user || user.active !== true) {
            return { success: false, message: 'Credenciales invalidas' };
        }

        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return { success: false, message: 'Credenciales invalidas' };
        }

        const profiles = await userModel.getProfilesByUserId(user.id);

        return {
            success: true,
            user: {
                UserID: user.id,
                Name:   user.name,
                Profile: profiles.map(p => ({
                    id:          p.id,
                    name:        p.name,
                    description: p.description
                }))
            }
        };
    },

    // Regenera la sesion y guarda el usuario con token CSRF
    CreateSession(req, sessionObject) {
        return new Promise((resolve, reject) => {
            req.session.regenerate((err) => {
                if (err) return reject(err);

                req.session.user = {
                    UserID:  sessionObject.UserID,
                    Name:    sessionObject.Name,
                    Profile: Array.isArray(sessionObject.Profile) ? sessionObject.Profile : []
                };

                // (Re)generar token CSRF para la nueva sesion
                req.session.csrfToken = crypto.randomBytes(32).toString('hex');

                req.session.save((err2) => {
                    if (err2) return reject(err2);
                    resolve({ success: true, message: 'Sesion creada correctamente' });
                });
            });
        });
    },

    // Destruye la sesion y limpia la cookie
    CloseSession(req, res) {
        return new Promise((resolve, reject) => {
            if (!req.session) {
                return resolve({ success: true, message: 'No habia sesion activa' });
            }
            req.session.destroy((err) => {
                if (err) return reject(err);
                res.clearCookie(process.env.SESSION_COOKIE_NAME || 'sid', { path: '/' });
                resolve({ success: true, message: 'Sesion cerrada correctamente' });
            });
        });
    },

    // Devuelve los datos de la sesion activa
    GetSession(req) {
        if (!req.session || !req.session.user) return null;
        const { UserID, Name, Profile } = req.session.user;
        return {
            UserID,
            Name,
            Profile: Array.isArray(Profile) ? Profile : []
        };
    },

    // ------------------------------------------------------------------
    // Usuario (auxiliares para JWT y bloqueo)
    // ------------------------------------------------------------------
    // Busca un usuario por correo
    async FindUserByEmail(email) {
        return userModel.findByEmail(email);
    },

    // Busca un usuario por identificador
    async FindUserById(pool, id) {
        return userModel.findById(id);
    },

    // Obtiene los perfiles activos del usuario
    async GetProfilesByUserId(userId) {
        return userModel.getProfilesByUserId(userId);
    },

    // ------------------------------------------------------------------
    // Bloqueo por intentos fallidos
    // ------------------------------------------------------------------
    // Comprueba si el usuario sigue bloqueado
    async IsUserLocked(pool, userId) {
        const row = await pool.query(
            `SELECT locked_until FROM users WHERE id = $1`,
            [userId]
        );
        if (!row.rows[0]) return false;
        const lockedUntil = row.rows[0].locked_until;
        return lockedUntil && new Date(lockedUntil) > new Date();
    },

    // Registra cada intento de login
    async RecordLoginAttempt(pool, email, ip, success) {
        try {
            await pool.query(
                `INSERT INTO login_attempts (email, ip, success) VALUES ($1, $2, $3)`,
                [email, ip, success]
            );
        } catch (err) {
            console.error('[Session.RecordLoginAttempt]', err);
        }
    },

    // Cuenta fallos y bloquea al superar el limite
    async IncrementFailedAttempts(pool, userId) {
        // Reiniciar un bloqueo ya vencido antes de contar el intento actual.
        await pool.query(
            `UPDATE users
                SET failed_login_attempts = 0,
                    locked_until = NULL
              WHERE id = $1
                AND locked_until IS NOT NULL
                AND locked_until < NOW()`,
            [userId]
        );

        // Incremento atomico: dos intentos concurrentes no se pierden.
        await pool.query(
            `UPDATE users
                SET failed_login_attempts = failed_login_attempts + 1,
                    locked_until = CASE
                        WHEN failed_login_attempts + 1 >= $2
                        THEN NOW() + ($3::text || ' minutes')::interval
                        ELSE locked_until
                    END
              WHERE id = $1`,
            [userId, MAX_FAILED_ATTEMPTS, String(LOCKOUT_MINUTES)]
        );
    },

    // Limpia fallos y bloqueo tras un login correcto
    async ResetFailedAttempts(pool, userId) {
        await pool.query(
            `UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1`,
            [userId]
        );
    },

    // ------------------------------------------------------------------
    // Refresh tokens JWT
    // ------------------------------------------------------------------
    // Guarda el refresh token con su caducidad
    async SaveRefreshToken(pool, userId, token, ttl) {
        const ms = this._parseTtlMs(ttl) || 7 * 24 * 60 * 60 * 1000;
        const expiresAt = new Date(Date.now() + ms);
        await pool.query(
            `INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`,
            [userId, token, expiresAt]
        );
    },

    // Busca un refresh token en base de datos
    async FindRefreshToken(pool, token) {
        const result = await pool.query(
            `SELECT id, user_id, token, expires_at, revoked FROM refresh_tokens WHERE token = $1`,
            [token]
        );
        return result.rows[0] || null;
    },

    // Revoca un refresh token
    async RevokeRefreshToken(pool, token) {
        await pool.query(
            `UPDATE refresh_tokens SET revoked = TRUE WHERE token = $1`,
            [token]
        );
    },

    // Convierte un TTL en minutos, horas o dias a milisegundos
    _parseTtlMs(ttl) {
        if (!ttl) return null;
        const match = String(ttl).match(/^(\d+)(m|h|d)$/);
        if (!match) return null;
        const value = parseInt(match[1], 10);
        const unit = match[2];
        if (unit === 'm') return value * 60 * 1000;
        if (unit === 'h') return value * 60 * 60 * 1000;
        if (unit === 'd') return value * 24 * 60 * 60 * 1000;
        return null;
    }
};

module.exports = Session;


