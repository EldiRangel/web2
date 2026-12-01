'use strict';

const SecurityRepository = require('../repositories/SecurityRepository');
const PermissionMethodMap = require('./PermissionMethodMap');
const PermissionOptionMap = require('./PermissionOptionMap');
const {
    buildPermissionMethodKey,
    buildPermissionOptionKey,
    isValidPermissionMethodKey,
    isValidPermissionOptionKey,
    normalizePositiveInteger,
    validatePermissionValue
} = require('./permissionKeys');
const {
    AppError,
    ValidationError,
    UnauthorizedError,
    ForbiddenError,
    NotFoundError
} = require('../errors/AppError');

function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

class Security { 
    constructor({ repository = new SecurityRepository(), methodRegistry = null } = {}) {
        this.repository = repository;
        this.methodRegistry = methodRegistry;
        this.permissionMethodMap = new PermissionMethodMap();
        this.permissionOptionMap = new PermissionOptionMap();
    }
//Verifica si un permiso de método está configurado.
    getPermissionMethod(key) {
        if (!isValidPermissionMethodKey(key)) {
            return false;
        }
        return this.permissionMethodMap.get(key) === true;
    }
//Verifica si un permiso de opción está configurado.
    getPermissionOption(key) {
        if (!isValidPermissionOptionKey(key)) {
            return false;
        }
        return this.permissionOptionMap.get(key) === true;
    }
//Agrega un permiso de método al mapa.
    addPermissionMethod(key, value) {
        this.permissionMethodMap.add(key, value);
        return this;
    }
//Agrega un permiso de opción al mapa.
    addPermissionOption(key, value) {
        this.permissionOptionMap.add(key, value);
        return this;
    }

    setPermissionMethod(key, value) {
        this.permissionMethodMap.set(key, value);
        return this;
    }

    setPermissionOption(key, value) {
        this.permissionOptionMap.set(key, value);
        return this;
    }
//Refresca los permisos de un usuario en función de sus perfiles activos.
//Recupera los permisos de métodos y opciones desde la base de datos.
    async refreshUserPermissions(userId) {
        const id = normalizePositiveInteger(userId, 'userId');
        const user = await this.repository.getUserSecurityContext(id);
        this._assertActiveUser(user);

        const profiles = await this._getActiveProfiles(id);
        const profileIds = new Set(profiles.map(profile => profile.id));

        for (const profileId of profileIds) {
            this.permissionMethodMap.removeProfile(profileId);
            this.permissionOptionMap.removeProfile(profileId);
        }

        const [methodRows, optionRows] = await Promise.all([
            this.repository.getAllMethodPermissionsForUser(id),
            this.repository.getAllOptionPermissionsForUser(id)
        ]);

        let methodCount = 0;
        for (const row of methodRows || []) {
            const profileId = normalizePositiveInteger(row.profile_id, 'profileId');
            if (!profileIds.has(profileId)) {
                continue;
            }

            const key = buildPermissionMethodKey(
                row.subsystem_id,
                row.class_id,
                row.method_id,
                profileId
            );
            this.setPermissionMethod(key, validatePermissionValue(row.allowed));
            methodCount += 1;
        }

        let optionCount = 0;
        for (const row of optionRows || []) {
            const profileId = normalizePositiveInteger(row.profile_id, 'profileId');
            if (!profileIds.has(profileId)) {
                continue;
            }

            const key = buildPermissionOptionKey(
                row.subsystem_id,
                row.option_id,
                profileId
            );
            this.setPermissionOption(key, validatePermissionValue(row.allowed));
            optionCount += 1;
        }

        return {
            userId: id,
            profiles: profiles.map(profile => ({ id: profile.id, name: profile.name })),
            methodPermissions: methodCount,
            optionPermissions: optionCount
        };
    }
//Valida si un usuario tiene permiso para ejecutar una operación.
//Resuelve y ejecuta el manejador asociado a la operación.
 
    async execMethod(json, context) {
        const request = this._validateRequest(json);
        const userId = this._validateContext(context);

        const user = await this.repository.getUserSecurityContext(userId);
        this._assertActiveUser(user);

        const profiles = await this._getActiveProfiles(userId);
        const operation = await this._getOperation(request);

        const permissionRows = await this.repository.getMethodPermissionsForUser(
            userId,
            request.subsystemId,
            request.classId,
            request.methodId
        );

        const decisions = this._applyMethodPermissions(profiles, request, permissionRows || []);
        const explicitlyDenied = [...decisions.values()].some(value => value === false);
        const explicitlyGranted = [...decisions.values()].some(value => value === true);

        if (explicitlyDenied || !explicitlyGranted) {
            throw new ForbiddenError('No tienes permiso para ejecutar esta operacion.');
        }

        const handler = this._resolveHandler(operation);

        let params;
        try {
            params = handler.validate ? handler.validate(request.params) : request.params;
        } catch (error) {
            if (error instanceof AppError) {
                throw error;
            }
            throw new ValidationError('Los parametros de la operacion no son validos.');
        }

        if (params === undefined || params === null) {
            params = {};
        }

        const executionContext = Object.freeze({
            userId,
            name: user.name,
            profiles: Object.freeze(
                profiles.map(profile => Object.freeze({
                    id: profile.id,
                    name: profile.name
                }))
            ),
            operation: Object.freeze({
                subsystemId: operation.subsystem_id,
                subsystem: operation.subsystem_name,
                classId: operation.class_id,
                className: operation.class_name,
                methodId: operation.method_id,
                method: operation.method_name
            }),
            security: this
        });

        return handler.execute(params, executionContext);
    }
//Valida que el JSON de la solicitud tenga el formato correcto.
    _validateRequest(json) {
        if (!isPlainObject(json)) {
            throw new ValidationError('La solicitud debe ser un objeto JSON.');
        }

        if (json.params !== undefined && !isPlainObject(json.params)) {
            throw new ValidationError('El campo "params" debe ser un objeto JSON.');
        }

        return {
            subsystemId: normalizePositiveInteger(json.subsystemId, 'subsystemId'),
            classId: normalizePositiveInteger(json.classId, 'classId'),
            methodId: normalizePositiveInteger(json.methodId, 'methodId'),
            params: json.params || {}
        };
    }
    //Valida que el contexto del usuario sea válido.
    _validateContext(context) {
        if (!isPlainObject(context)) {
            throw new UnauthorizedError();
        }

        const rawUserId = context.userId !== undefined ? context.userId : context.UserID;

        try {
            return normalizePositiveInteger(rawUserId, 'userId');
        } catch (error) {
            throw new UnauthorizedError('La sesion no contiene un usuario valido.');
        }
    }
//Verifica que un usuario esté activo.
    _assertActiveUser(user) {
        if (!user) {
            throw new UnauthorizedError('La sesion ya no corresponde a un usuario valido.');
        }

        if (user.active !== true) {
            throw new ForbiddenError('El usuario esta inactivo.');
        }

        if (user.person_id == null || user.person_active !== true) {
            throw new ForbiddenError('La persona asociada al usuario no esta activa.');
        }
    }
//Recupera los perfiles activos de un usuario.
    async _getActiveProfiles(userId) {
        const rows = await this.repository.getActiveProfilesByUserId(userId);
        const unique = new Map();

        for (const row of rows || []) {
            if (!row || row.active === false) {
                continue;
            }

            const id = normalizePositiveInteger(row.id, 'profileId');
            unique.set(id, {
                id,
                name: row.name,
                description: row.description
            });
        }

        const profiles = [...unique.values()];
        if (profiles.length === 0) {
            throw new ForbiddenError('El usuario no tiene perfiles activos.');
        }

        return profiles;
    }
//Recupera los detalles de una operación desde la base de datos.
    async _getOperation({ subsystemId, classId, methodId }) {
        const operation = await this.repository.getOperation(subsystemId, classId, methodId);

        if (!operation) {
            throw new NotFoundError('La operacion solicitada no existe.');
        }

        if (
            operation.subsystem_active !== true ||
            operation.class_active !== true ||
            operation.method_active !== true
        ) {
            throw new ForbiddenError('La operacion esta inactiva.');
        }

        if (
            Number(operation.subsystem_id) !== subsystemId ||
            Number(operation.class_id) !== classId ||
            Number(operation.method_id) !== methodId
        ) {
            throw new NotFoundError('La combinacion de subsistema, clase y metodo no es valida.');
        }

        return operation;
    }
//Aplica los permisos de los perfiles del usuario a una operación.
    _applyMethodPermissions(profiles, request, rows) {
        const profileIds = new Set(profiles.map(profile => profile.id));
        const decisions = new Map();

        for (const row of rows) {
            const profileId = normalizePositiveInteger(row.profile_id, 'profileId');
            if (!profileIds.has(profileId)) {
                continue;
            }

            const allowed = validatePermissionValue(row.allowed);
            if (decisions.has(profileId)) {
         
                decisions.set(profileId, decisions.get(profileId) && allowed);
            } else {
                decisions.set(profileId, allowed);
            }
        }

        for (const profileId of profileIds) {
            const key = buildPermissionMethodKey(
                request.subsystemId,
                request.classId,
                request.methodId,
                profileId
            );

            if (decisions.has(profileId)) {
                this.permissionMethodMap.set(key, decisions.get(profileId));
            } else {
             
                this.permissionMethodMap.delete(key);
            }
        }

        return decisions;
    }
//Resuelve el manejador asociado a una operación.
    _resolveHandler(operation) {
        if (!this.methodRegistry || typeof this.methodRegistry.resolve !== 'function') {
            throw new NotFoundError('La operacion no esta registrada en el servidor.');
        }

        const handler = this.methodRegistry.resolve(
            operation.subsystem_name,
            operation.class_name,
            operation.method_name
        );

        if (!handler || typeof handler.execute !== 'function') {
            throw new NotFoundError('La operacion no esta registrada en el servidor.');
        }

        return handler;
    }
}

module.exports = Security;
