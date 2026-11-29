'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createMethodRegistry } = require('../server/src/dispatcher/registerMethods');

const EXPECTED_METHODS = [
    'Nomina.Empleados.listar',
    'Nomina.Empleados.crear',
    'Nomina.Empleados.actualizar',
    'Nomina.Empleados.consultar',
    'Nomina.Salarios.consultar',
    'Nomina.Bonos.listar',
    'Nomina.Bonos.crear',
    'Nomina.Bonos.aprobar',
    'Nomina.HorasExtras.listar',
    'Nomina.HorasExtras.registrar',
    'Nomina.HorasExtras.aprobar',
    'Nomina.Prestamos.listar',
    'Nomina.Tiempo.registrar',
    'Nomina.Tiempo.aprobar',
    'Nomina.Prenomina.calcular',
    'Nomina.Prenomina.consultar',
    'Nomina.NominaDefinitiva.consultar',
    'Nomina.NominaDefinitiva.cerrar'
];

test('registra las operaciones reales de nomina', () => {
    const registry = createMethodRegistry({ repository: {} });
    const keys = registry.list().map(entry => entry.key);

    assert.deepEqual(keys, EXPECTED_METHODS);
});

test('Empleados.listar delega en el repositorio y no usa el modo pendiente', async () => {
    let received = null;
    const repository = {
        async getEmployees(options) {
            received = options;
            return [{
                id: 1,
                employeeCode: 'DEMO-001',
                position: 'Analista',
                department: 'Nominas',
                hireDate: '2026-01-01',
                status: 'ACTIVO',
                name: 'Empleado Demo Uno',
                email: 'demo@example.com'
            }];
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Empleados', 'listar');
    const params = method.validate({ estado: 'ACTIVO', limite: 10 });
    const result = await method.execute(params);

    assert.deepEqual(received, { status: 'ACTIVO', limit: 10 });
    assert.equal(result.length, 1);
    assert.equal(result[0].codigo, 'DEMO-001');
    assert.equal(result[0].pendiente, undefined);
});

test('Empleados.crear valida el salario y delega en el repositorio', async () => {
    let received = null;
    const repository = {
        async createEmployee(input) {
            received = input;
            return {
                id: 5,
                employeeCode: input.codigo,
                name: input.nombre,
                email: input.correo,
                position: input.puesto,
                department: input.departamento,
                hireDate: input.fechaIngreso,
                status: 'ACTIVO'
            };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Empleados', 'crear');

    await assert.rejects(
        method.execute({
            codigo: 'NUEVO-1',
            nombre: 'Nuevo Empleado',
            fechaIngreso: '2026-11-27',
            paymentType: 'FIJO'
        }),
        /salario base/
    );

    const result = await method.execute({
        codigo: ' NUEVO-1 ',
        nombre: ' Nuevo Empleado ',
        correo: 'nuevo@example.com',
        puesto: 'Analista',
        departamento: 'Sistemas',
        fechaIngreso: '2026-11-27',
        paymentType: 'FIJO',
        payFrequency: 'MENSUAL',
        salarioBase: 1500
    });

    assert.equal(received.codigo, 'NUEVO-1');
    assert.equal(received.nombre, 'Nuevo Empleado');
    assert.equal(received.salarioBase, 1500);
    assert.equal(result.codigo, 'NUEVO-1');
    assert.equal(result.estado, 'ACTIVO');
});

test('Empleados.actualizar valida el salario y delega en el repositorio', async () => {
    let received = null;
    const repository = {
        async updateEmployee(input) {
            received = input;
            return {
                id: input.empleadoId,
                employeeCode: input.codigo,
                name: input.nombre,
                email: input.correo,
                position: input.puesto,
                department: input.departamento,
                hireDate: input.fechaIngreso,
                status: 'ACTIVO',
                paymentType: input.paymentType,
                payFrequency: input.payFrequency,
                hourlyRate: input.hourlyRate,
                monthlyHours: input.monthlyHours,
                salarioBase: input.salarioBase
            };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Empleados', 'actualizar');
    const base = {
        empleadoId: 14,
        codigo: ' PERSONAL-001 ',
        nombre: ' Cesar Benchimol ',
        fechaIngreso: '2023-10-11',
        paymentType: 'FIJO',
        salarioBase: -1
    };

    await assert.rejects(method.execute(base), /salario base debe ser mayor que cero/);

    const result = await method.execute(
        { ...base, salarioBase: 112, salarioDesde: '2026-11-01' },
        { userId: 9 }
    );

    assert.equal(received.codigo, 'PERSONAL-001');
    assert.equal(received.nombre, 'Cesar Benchimol');
    assert.equal(received.salarioBase, 112);
    assert.equal(received.salarioDesde, '2026-11-01');
    assert.equal(received.actualizadoPor, 9);
    assert.equal(result.salarioBase, 112);
});

test('PayrollRepository.createPeriod calcula el mes y rechaza rangos invalidos', async () => {
    const PayrollRepository = require('../server/src/repositories/PayrollRepository');
    let captured = null;
    let duplicate = false;

    const repository = new PayrollRepository({
        db: {
            async query(sql, params) {
                if (/INSERT INTO pay_periods/.test(sql)) {
                    if (duplicate) {
                        throw Object.assign(new Error('duplicado'), { code: '23505' });
                    }
                    captured = params;
                    return {
                        rows: [{
                            id: 9,
                            code: params[0],
                            period_type: 'MENSUAL',
                            start_date: params[1],
                            end_date: params[2],
                            payment_date: params[3],
                            status: 'ABIERTO'
                        }]
                    };
                }
                return { rows: [] };
            }
        }
    });

    await assert.rejects(
        repository.createPeriod({ periodo: '11-2026', fechaInicio: '2026-11-01', fechaFin: '2026-11-30' }),
        /YYYY-MM/
    );
    await assert.rejects(
        repository.createPeriod({ periodo: '2026-11', fechaInicio: '2026-11-01', fechaFin: '2026-11-15' }),
        /debe ir del/
    );

    const created = await repository.createPeriod({
        periodo: '2026-11',
        fechaInicio: '2026-11-01',
        fechaFin: '2026-11-30'
    });

    assert.equal(created.code, '2026-11');
    assert.equal(created.endDate, '2026-11-30');
    assert.deepEqual(captured, ['2026-11', '2026-11-01', '2026-11-30', null]);

    duplicate = true;
    await assert.rejects(
        repository.createPeriod({ periodo: '2026-11', fechaInicio: '2026-11-01', fechaFin: '2026-11-30' }),
        /Ya existe el periodo/
    );
});

test('upsertEmployeeUser vincula el usuario a la persona del empleado', async () => {
    const PayrollRepository = require('../server/src/repositories/PayrollRepository');
    let userInsert = null;
    let profileInsert = null;

    const client = {
        async query(sql, params) {
            if (/SELECT e\.id, e\.person_id, e\.status/.test(sql)) {
                return {
                    rows: [{
                        id: 14,
                        person_id: 5,
                        status: 'ACTIVO',
                        name: 'Cesar Benchimol',
                        email: 'cesar@empresa.com'
                    }]
                };
            }
            if (/SELECT id FROM profiles/.test(sql)) return { rows: [{ id: 4 }] };
            if (/SELECT id FROM users/.test(sql)) return { rows: [] };
            if (/INSERT INTO users/.test(sql)) {
                userInsert = params;
                return { rows: [{ id: 20 }] };
            }
            if (/INSERT INTO user_profiles/.test(sql)) {
                profileInsert = params;
                return { rows: [] };
            }
            return { rows: [] };
        },
        release() {}
    };

    const repository = new PayrollRepository({
        db: { async connect() { return client; } }
    });

    const result = await repository.upsertEmployeeUser({
        empleadoId: 14,
        passwordHash: 'hash-seguro'
    });

    assert.equal(result.accion, 'creado');
    assert.equal(result.userId, 20);
    assert.equal(result.email, 'cesar@empresa.com');
    assert.equal(userInsert[0], 'Cesar Benchimol');
    assert.equal(userInsert[1], 'cesar@empresa.com');
    assert.equal(userInsert[3], 5);
    assert.deepEqual(profileInsert, [20, 4]);
});

test('upsertEmployeeUser actualiza correo y contraseña en una sola transaccion', async () => {
    const PayrollRepository = require('../server/src/repositories/PayrollRepository');
    const updates = [];
    let userUpdateSql = '';

    const client = {
        async query(sql, params) {
            if (/SELECT e\.id, e\.person_id, e\.status/.test(sql)) {
                return {
                    rows: [{
                        id: 14,
                        person_id: 5,
                        status: 'ACTIVO',
                        name: 'Cesar Benchimol',
                        email: 'cesar@empresa.com'
                    }]
                };
            }
            if (/UPDATE person SET email/.test(sql)) {
                updates.push(['person', params]);
                return { rows: [] };
            }
            if (/SELECT id FROM profiles/.test(sql)) return { rows: [{ id: 4 }] };
            if (/SELECT id, person_id FROM users/.test(sql)) {
                return { rows: [{ id: 20, person_id: 5 }] };
            }
            if (/UPDATE users/.test(sql)) {
                userUpdateSql = sql;
                updates.push(['users', params]);
                return { rows: [] };
            }
            if (/INSERT INTO user_profiles/.test(sql)) return { rows: [] };
            return { rows: [] };
        },
        release() {}
    };

    const repository = new PayrollRepository({
        db: { async connect() { return client; } }
    });

    const result = await repository.upsertEmployeeUser({
        empleadoId: 14,
        correo: 'cesar.nuevo@empresa.com',
        passwordHash: 'hash-nuevo'
    });

    assert.equal(result.accion, 'actualizado');
    assert.equal(result.email, 'cesar.nuevo@empresa.com');
    assert.equal(result.correoActualizado, true);
    assert.equal(result.claveActualizada, true);
    assert.equal(result.accesoCreado, false);
    assert.deepEqual(updates[0], ['person', ['cesar.nuevo@empresa.com', 5]]);
    assert.equal(updates[1][1][1], 'cesar.nuevo@empresa.com');
    assert.equal(updates[1][1][2], 'hash-nuevo');
    assert.match(userUpdateSql, /password = \$3/);
});

test('upsertEmployeeUser cambia el correo sin sobrescribir la contraseña', async () => {
    const PayrollRepository = require('../server/src/repositories/PayrollRepository');
    let userUpdateSql = '';

    const client = {
        async query(sql, params) {
            if (/SELECT e\.id, e\.person_id, e\.status/.test(sql)) {
                return {
                    rows: [{
                        id: 14,
                        person_id: 5,
                        status: 'ACTIVO',
                        name: 'Cesar Benchimol',
                        email: 'cesar@empresa.com'
                    }]
                };
            }
            if (/SELECT id FROM profiles/.test(sql)) return { rows: [{ id: 4 }] };
            if (/SELECT id, person_id FROM users/.test(sql)) {
                return { rows: [{ id: 20, person_id: 5 }] };
            }
            if (/UPDATE users/.test(sql)) {
                userUpdateSql = sql;
                return { rows: [] };
            }
            if (/INSERT INTO user_profiles/.test(sql)) return { rows: [] };
            return { rows: [] };
        },
        release() {}
    };

    const repository = new PayrollRepository({
        db: { async connect() { return client; } }
    });

    const result = await repository.upsertEmployeeUser({
        empleadoId: 14,
        correo: 'cesar.otro@empresa.com'
    });

    assert.equal(result.correoActualizado, true);
    assert.equal(result.claveActualizada, false);
    assert.equal(result.email, 'cesar.otro@empresa.com');
    assert.match(userUpdateSql, /SET name = \$1, email = \$2, person_id = \$3/);
    assert.doesNotMatch(userUpdateSql, /password\s*=/);
});

test('la validacion real de prenomina rechaza periodos mal formados', () => {
    const registry = createMethodRegistry({ repository: {} });
    const method = registry.resolve('Nomina', 'Prenomina', 'calcular');

    assert.deepEqual(
        method.validate({ periodo: '2026-11' }),
        { periodo: '2026-11', empleadoIds: null }
    );
    assert.throws(
        () => method.validate({ periodo: '11-2026' }),
        /YYYY-MM/
    );
});

test('cerrar exige confirmacion explicita', () => {
    const registry = createMethodRegistry({ repository: {} });
    const method = registry.resolve('Nomina', 'NominaDefinitiva', 'cerrar');

    assert.throws(
        () => method.validate({ periodo: '2026-11' }),
        /confirmar/
    );
    assert.deepEqual(
        method.validate({ periodo: '2026-11', confirmar: true }),
        { periodo: '2026-11', confirmar: true }
    );
});

test('Bonos.crear valida y delega en el repositorio', async () => {
    let received = null;
    const repository = {
        async getEmployeeById() {
            return { id: 1, employeeCode: 'DEMO-001' };
        },
        async getPeriodByCode() {
            return { id: 10, code: '2026-11', status: 'ABIERTO' };
        },
        async createBonus(input) {
            received = input;
            return {
                id: 100,
                employee_id: input.employeeId,
                concept_id: input.conceptId,
                period_id: input.periodId,
                amount: input.amount,
                reason: input.reason,
                status: 'PENDIENTE',
                created_at: '2026-11-23T00:00:00Z'
            };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Bonos', 'crear');
    const params = method.validate({
        empleadoId: 1,
        periodo: '2026-11',
        conceptoId: 2,
        monto: 1500,
        motivo: 'Bono prueba',
        creadoPor: 1
    });
    const result = await method.execute(params, { userId: 1 });

    assert.deepEqual(received, {
        employeeId: 1,
        periodId: 10,
        conceptId: 2,
        amount: 1500,
        reason: 'Bono prueba',
        createdBy: 1
    });
    assert.equal(result.id, 100);
    assert.equal(result.monto, 1500);
    assert.equal(result.estado, 'PENDIENTE');
});

test('Bonos.crear rechaza periodo cerrado', async () => {
    const repository = {
        async getEmployeeById() {
            return { id: 1, employeeCode: 'DEMO-001' };
        },
        async getPeriodByCode() {
            return { id: 10, code: '2026-09', status: 'CERRADO' };
        }
    };
    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Bonos', 'crear');

    const params = method.validate({
        empleadoId: 1,
        periodo: '2026-09',
        conceptoId: 2,
        monto: 1500
    });

    await assert.rejects(
        () => method.execute(params, { userId: 1 }),
        /cerrado/
    );
});

test('HorasExtras.registrar valida y delega en el repositorio', async () => {
    let received = null;
    const repository = {
        async getEmployeeById() {
            return { id: 1, employeeCode: 'DEMO-001' };
        },
        async getPeriodByCode() {
            return { id: 10, code: '2026-11', status: 'ABIERTO' };
        },
        async createOvertime(input) {
            received = input;
            return { id: 200 };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'HorasExtras', 'registrar');
    const params = method.validate({
        empleadoId: 1,
        periodo: '2026-11',
        fecha: '2026-11-10',
        horas: 6,
        tarifaHora: 120,
        factor: 1.5,
        conceptoId: 3,
        creadoPor: 1
    });
    const result = await method.execute(params, { userId: 1 });

    assert.deepEqual(received, {
        employeeId: 1,
        periodId: 10,
        conceptId: 3,
        workDate: '2026-11-10',
        hours: 6,
        rateMultiplier: 1.5,
        hourlyRate: 120,
        amount: 1080,
        createdBy: 1
    });
    assert.equal(result.importe, 1080);
    assert.equal(result.estado, 'PENDIENTE');
});

test('Tiempo.registrar valida y delega en el repositorio', async () => {
    let received = null;
    const repository = {
        async getEmployeeById() {
            return { id: 1, employeeCode: 'DEMO-001' };
        },
        async createTimeEntry(input) {
            received = input;
            return {
                id: 300,
                employee_id: input.employeeId,
                work_date: input.workDate,
                hours: input.hours,
                hourly_rate: input.hourlyRate,
                notes: input.notes,
                status: 'PENDIENTE'
            };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Tiempo', 'registrar');
    const params = method.validate({
        empleadoId: 1,
        fecha: '2026-11-10',
        horas: 8,
        tarifaHora: 100,
        notas: 'Turno nocturno',
        creadoPor: 1
    });
    const result = await method.execute(params, { userId: 1 });

    assert.deepEqual(received, {
        employeeId: 1,
        workDate: '2026-11-10',
        hours: 8,
        hourlyRate: 100,
        notes: 'Turno nocturno',
        createdBy: 1
    });
    assert.equal(result.horas, 8);
    assert.equal(result.estado, 'PENDIENTE');
});

test('Bonos.aprobar valida y delega en el repositorio', async () => {
    const repository = {
        async approveBonus(id, approvedBy) {
            assert.equal(id, 100);
            assert.equal(approvedBy, 1);
            return { id: 100, status: 'APROBADO' };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Bonos', 'aprobar');
    const params = method.validate({ bonoId: 100, aprobadoPor: 1 });
    const result = await method.execute(params, { userId: 1 });

    assert.equal(result.id, 100);
    assert.equal(result.estado, 'APROBADO');
});

test('Bonos.aprobar rechaza ID invalido', () => {
    const registry = createMethodRegistry({ repository: {} });
    const method = registry.resolve('Nomina', 'Bonos', 'aprobar');

    assert.throws(
        () => method.validate({ bonoId: 0, aprobadoPor: 1 }),
        /entero positivo/
    );
});

test('HorasExtras.aprobar valida y delega en el repositorio', async () => {
    const repository = {
        async approveOvertime(id, approvedBy) {
            assert.equal(id, 200);
            assert.equal(approvedBy, 1);
            return { id: 200, status: 'APROBADO' };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'HorasExtras', 'aprobar');
    const params = method.validate({ horasExtraId: 200, aprobadoPor: 1 });
    const result = await method.execute(params, { userId: 1 });

    assert.equal(result.id, 200);
    assert.equal(result.estado, 'APROBADO');
});

test('Tiempo.aprobar valida y delega en el repositorio', async () => {
    const repository = {
        async approveTimeEntry(id, approvedBy) {
            assert.equal(id, 300);
            assert.equal(approvedBy, 1);
            return { id: 300, status: 'APROBADO' };
        }
    };

    const registry = createMethodRegistry({ repository });
    const method = registry.resolve('Nomina', 'Tiempo', 'aprobar');
    const params = method.validate({ tiempoId: 300, aprobadoPor: 1 });
    const result = await method.execute(params, { userId: 1 });

    assert.equal(result.id, 300);
    assert.equal(result.estado, 'APROBADO');
});
