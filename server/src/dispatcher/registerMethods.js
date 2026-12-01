'use strict';

const MethodRegistry = require('./MethodRegistry');
const { ValidationError } = require('../errors/AppError');

const SUBSYSTEM = 'Nomina';

function optionalCaseSensitiveEnum(data, field, allowed, defaultValue) {
    const value = data[field];
    if (value === undefined || value === null || value === '') return defaultValue;
    if (typeof value !== 'string' || !allowed.includes(value)) {
        throw new ValidationError(
            `El campo ${field} debe ser uno de: ${allowed.join(', ')}.`
        );
    }
    return value;
}

// Valida un entero no negativo opcional
function optionalNonNegativeIntegerParam(data, field) {
    const value = data[field];

    if (value === undefined) {
        return undefined;
    }

    if (!Number.isSafeInteger(value) || value < 0) {
        throw new ValidationError(`El campo ${field} debe ser un entero no negativo.`);
    }

    return value;
}

// Valida un booleano opcional
function optionalBooleanParam(data, field) {
    const value = data[field];

    if (value === undefined) {
        return undefined;
    }

    if (typeof value !== 'boolean') {
        throw new ValidationError(`El campo ${field} debe ser booleano.`);
    }

    return value;
}

// Valida y recorta texto opcional
function optionalTextParam(data, field, max = 100) {
    const value = data[field];

    if (value === undefined || value === null || value === '') {
        return undefined;
    }

    if (typeof value !== 'string') {
        throw new ValidationError(`El campo ${field} debe ser texto.`);
    }

    return value.trim().slice(0, max);
}

// Registra las operaciones reales de negocio
function registerBusinessMethods(registry, repository) {
    const PayrollRepository = require('../repositories/PayrollRepository');
    const Empleados = require('../business/Empleados');
    const Salarios = require('../business/Salarios');
    const Bonos = require('../business/Bonos');
    const HorasExtras = require('../business/HorasExtras');
    const Tiempo = require('../business/Tiempo');
    const Prestamos = require('../business/Prestamos');
    const Prenomina = require('../business/Prenomina');
    const NominaDefinitiva = require('../business/NominaDefinitiva');
    const {
        ensureParams: ensureBusinessParams,
        optionalEnum: optionalBusinessEnum,
        requirePositiveIntegerParam: requireBusinessPositiveInteger,
        optionalPositiveIntegerParam: optionalBusinessPositiveInteger,
        requirePeriodParam: requireBusinessPeriod,
        optionalPeriodParam: optionalBusinessPeriod,
        employeeIdsParam: businessEmployeeIds,
        requireTrueParam: requireBusinessTrue
    } = require('../business/validation');

    const db = repository || new PayrollRepository();
    const empleados = new Empleados(db);
    const salarios = new Salarios(db);
    const bonos = new Bonos(db);
    const horasExtras = new HorasExtras(db);
    const tiempo = new Tiempo(db);
    const prestamos = new Prestamos(db);
    const prenomina = new Prenomina(db);
    const nominaDefinitiva = new NominaDefinitiva(db);

    // Registra Empleados.listar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Empleados',
        method: 'listar',
        validate: params => {
            const data = ensureBusinessParams(params);
            const limite = optionalBusinessPositiveInteger(data, 'limite');
            return {
                estado: optionalBusinessEnum(data, 'estado', ['ACTIVO', 'INACTIVO', 'TODOS'], 'ACTIVO'),
                limite: limite || 100,
                paginado: optionalBooleanParam(data, 'paginado') || false,
                offset: optionalNonNegativeIntegerParam(data, 'offset') || 0,
                busqueda: optionalTextParam(data, 'busqueda') || '',
                orden: optionalCaseSensitiveEnum(
                    data,
                    'orden',
                    ['nombre', 'codigo', 'puesto', 'departamento', 'fechaIngreso', 'estado'],
                    ''
                ),
                direccion: optionalCaseSensitiveEnum(data, 'direccion', ['ASC', 'DESC'], 'ASC')
            };
        },
        execute: params => empleados.listar(params)
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Empleados',
        method: 'crear',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                codigo: data.codigo,
                nombre: data.nombre,
                correo: data.correo,
                puesto: data.puesto,
                departamento: data.departamento,
                fechaIngreso: data.fechaIngreso,
                paymentType: data.paymentType || 'FIJO',
                payFrequency: data.payFrequency || 'MENSUAL',
                hourlyRate: data.hourlyRate,
                monthlyHours: data.monthlyHours,
                salarioBase: data.salarioBase,
                creadoPor: data.creadoPor
            };
        },
        execute: (params, context) => empleados.crear({
            ...params,
            creadoPor: context && context.userId ? context.userId : params.creadoPor
        })
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Empleados',
        method: 'actualizar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: requireBusinessPositiveInteger(data, 'empleadoId'),
                codigo: data.codigo,
                nombre: data.nombre,
                correo: data.correo,
                puesto: data.puesto,
                departamento: data.departamento,
                fechaIngreso: data.fechaIngreso,
                paymentType: data.paymentType || 'FIJO',
                payFrequency: data.payFrequency || 'MENSUAL',
                hourlyRate: data.hourlyRate,
                monthlyHours: data.monthlyHours,
                salarioBase: data.salarioBase,
                salarioDesde: data.salarioDesde,
                actualizadoPor: data.actualizadoPor
            };
        },
        execute: (params, context) => empleados.actualizar({
            ...params,
            actualizadoPor: context && context.userId ? context.userId : params.actualizadoPor
        })
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Empleados',
        method: 'consultar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return { empleadoId: requireBusinessPositiveInteger(data, 'empleadoId') };
        },
        execute: params => empleados.consultar(params)
    });

    // Registra Salarios.consultar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Salarios',
        method: 'consultar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return { empleadoId: requireBusinessPositiveInteger(data, 'empleadoId') };
        },
        execute: params => salarios.consultar(params)
    });

    // Registra Bonos.listar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Bonos',
        method: 'listar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: optionalBusinessPositiveInteger(data, 'empleadoId'),
                periodo: optionalBusinessPeriod(data, 'periodo')
            };
        },
        execute: params => bonos.listar(params)
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Bonos',
        method: 'crear',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: requireBusinessPositiveInteger(data, 'empleadoId'),
                periodo: requireBusinessPeriod(data, 'periodo'),
                conceptoId: requireBusinessPositiveInteger(data, 'conceptoId'),
                monto: data.monto,
                motivo: data.motivo,
                creadoPor: data.creadoPor
            };
        },
        execute: (params, context) => bonos.crear({
            empleadoId: params.empleadoId,
            periodo: params.periodo,
            conceptoId: params.conceptoId,
            monto: params.monto,
            motivo: params.motivo,
            creadoPor: context && context.userId ? context.userId : params.creadoPor
        })
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Bonos',
        method: 'aprobar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                bonoId: requireBusinessPositiveInteger(data, 'bonoId'),
                aprobadoPor: data.aprobadoPor
            };
        },
        execute: (params, context) => bonos.aprobar({
            bonoId: params.bonoId,
            aprobadoPor: context && context.userId ? context.userId : params.aprobadoPor
        })
    });

    // Registra HorasExtras.listar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'HorasExtras',
        method: 'listar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: optionalBusinessPositiveInteger(data, 'empleadoId'),
                periodo: optionalBusinessPeriod(data, 'periodo')
            };
        },
        execute: params => horasExtras.listar(params)
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'HorasExtras',
        method: 'registrar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: requireBusinessPositiveInteger(data, 'empleadoId'),
                periodo: requireBusinessPeriod(data, 'periodo'),
                fecha: data.fecha,
                horas: data.horas,
                tarifaHora: data.tarifaHora,
                factor: data.factor,
                conceptoId: requireBusinessPositiveInteger(data, 'conceptoId'),
                creadoPor: data.creadoPor
            };
        },
        execute: (params, context) => horasExtras.registrar({
            empleadoId: params.empleadoId,
            periodo: params.periodo,
            fecha: params.fecha,
            horas: params.horas,
            tarifaHora: params.tarifaHora,
            factor: params.factor,
            conceptoId: params.conceptoId,
            creadoPor: context && context.userId ? context.userId : params.creadoPor
        })
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'HorasExtras',
        method: 'aprobar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                horasExtraId: requireBusinessPositiveInteger(data, 'horasExtraId'),
                aprobadoPor: data.aprobadoPor
            };
        },
        execute: (params, context) => horasExtras.aprobar({
            horasExtraId: params.horasExtraId,
            aprobadoPor: context && context.userId ? context.userId : params.aprobadoPor
        })
    });

    // Registra Prestamos.listar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Prestamos',
        method: 'listar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return { empleadoId: optionalBusinessPositiveInteger(data, 'empleadoId') };
        },
        execute: params => prestamos.listar(params)
    });

    // Registra Tiempo.registrar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Tiempo',
        method: 'registrar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                empleadoId: requireBusinessPositiveInteger(data, 'empleadoId'),
                fecha: data.fecha,
                horas: data.horas,
                tarifaHora: data.tarifaHora,
                notas: data.notas,
                creadoPor: data.creadoPor
            };
        },
        execute: (params, context) => tiempo.registrar({
            empleadoId: params.empleadoId,
            fecha: params.fecha,
            horas: params.horas,
            tarifaHora: params.tarifaHora,
            notas: params.notas,
            creadoPor: context && context.userId ? context.userId : params.creadoPor
        })
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Tiempo',
        method: 'aprobar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                tiempoId: requireBusinessPositiveInteger(data, 'tiempoId'),
                aprobadoPor: data.aprobadoPor
            };
        },
        execute: (params, context) => tiempo.aprobar({
            tiempoId: params.tiempoId,
            aprobadoPor: context && context.userId ? context.userId : params.aprobadoPor
        })
    });

    // Registra Prenomina.calcular
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Prenomina',
        method: 'calcular',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                periodo: requireBusinessPeriod(data, 'periodo'),
                empleadoIds: businessEmployeeIds(data, 'empleadoIds')
            };
        },
        execute: (params, context) => prenomina.calcular(params, context)
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'Prenomina',
        method: 'consultar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return { periodo: requireBusinessPeriod(data, 'periodo') };
        },
        execute: params => prenomina.consultar(params)
    });

    // Registra NominaDefinitiva.consultar
    registry.register({
        subsystem: SUBSYSTEM,
        className: 'NominaDefinitiva',
        method: 'consultar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return { periodo: requireBusinessPeriod(data, 'periodo') };
        },
        execute: params => nominaDefinitiva.consultar(params)
    });

    registry.register({
        subsystem: SUBSYSTEM,
        className: 'NominaDefinitiva',
        method: 'cerrar',
        validate: params => {
            const data = ensureBusinessParams(params);
            return {
                periodo: requireBusinessPeriod(data, 'periodo'),
                confirmar: requireBusinessTrue(data, 'confirmar')
            };
        },
        execute: (params, context) => nominaDefinitiva.cerrar(params, context)
    });
}

// Crea el registro con las operaciones reales de negocio
function createMethodRegistry({ repository } = {}) {
    const registry = new MethodRegistry();
    registerBusinessMethods(registry, repository);
    return registry;
}

module.exports = {
    createMethodRegistry
};
