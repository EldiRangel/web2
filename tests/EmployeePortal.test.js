'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const EmployeePortalService = require('../server/src/services/EmployeePortalService');
const { ForbiddenError } = require('../server/src/errors/AppError');

function currentPeriodCode() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

function fakeRepository(periodCode) {
    return {
        async getEmployeeByUserId(userId) {
            if (userId !== 7) return null;
            return {
                id: 9,
                codigo: 'DEMO-009',
                nombre: 'Empleado Portal',
                estado: 'ACTIVO',
                puesto: 'Analista',
                departamento: 'Sistemas',
                fechaIngreso: '2026-01-15'
            };
        },
        async getSalary() {
            return {
                amount: 1000,
                effectiveFrom: '2026-01-15',
                conceptName: 'Sueldo base'
            };
        },
        async listPeriods() {
            return [{ code: periodCode, status: 'CALCULADO' }];
        },
        async listBonuses() {
            return [
                { periodCode, status: 'APROBADO', amount: 120, conceptName: 'Bono' },
                { periodCode, status: 'PENDIENTE', amount: 999, conceptName: 'Bono' }
            ];
        },
        async listOvertime() {
            return [
                {
                    periodCode,
                    status: 'APROBADO',
                    amount: 80,
                    hours: 4,
                    workDate: `${periodCode}-10`
                }
            ];
        },
        async listTimeEntries() {
            return [
                {
                    status: 'APROBADO',
                    hours: 40,
                    amount: 400,
                    workDate: `${periodCode}-05`
                }
            ];
        },
        async listLoans() {
            return [
                {
                    id: 12,
                    status: 'ACTIVO',
                    principal: 500,
                    balance: 250,
                    installmentAmount: 50,
                    startPeriodCode: periodCode,
                    requestedInstallments: 10,
                    requestNote: null,
                    decisionNote: null,
                    createdOn: '2026-01-15'
                },
                {
                    id: 13,
                    status: 'PENDIENTE',
                    principal: 300,
                    balance: 300,
                    installmentAmount: 100,
                    startPeriodCode: null,
                    requestedInstallments: 3,
                    requestNote: 'Emergencia medica',
                    decisionNote: null,
                    createdOn: '2026-11-28'
                }
            ];
        },
        async getPrenomina(code) {
            if (code !== periodCode) throw { status: 404 };
            return {
                periodo: code,
                periodoInfo: { estado: 'CALCULADO', fechaPago: `${periodCode}-28` },
                resultados: [
                    {
                        empleadoId: 99,
                        salarioBase: 5000,
                        percepciones: 5000,
                        deducciones: 0,
                        neto: 5000,
                        lineas: []
                    },
                    {
                        empleadoId: 9,
                        salarioBase: 1000,
                        percepciones: 1200,
                        deducciones: 200,
                        neto: 1000,
                        lineas: [{ concepto: 'Bono', importe: 120 }]
                    }
                ]
            };
        }
    };
}

test('el portal exige que el usuario este vinculado a un empleado activo', async () => {
    const service = new EmployeePortalService({ getEmployeeByUserId: async () => null });
    await assert.rejects(
        service.resolveEmployee(1),
        ForbiddenError
    );
});

test('el portal devuelve solo el recibo y los movimientos del empleado', async () => {
    const periodCode = currentPeriodCode();
    const service = new EmployeePortalService(fakeRepository(periodCode));
    const account = await service.getAccount(7);

    assert.equal(account.empleado.id, 9);
    assert.equal(account.periodoActual, periodCode);
    assert.equal(account.salario.monto, 1000);
    assert.equal(account.ultimoRecibo.neto, 1000);
    assert.equal(account.recibos.length, 1);
    assert.equal(account.movimientos.bonos.length, 1);
    assert.equal(account.movimientos.bonos[0].monto, 120);
    assert.equal(account.totalesPeriodo.bonos, 120);
    assert.equal(account.totalesPeriodo.horasExtras, 80);
    assert.equal(account.prestamos.saldoTotal, 250);
});

test('el portal separa los prestamos activos de las solicitudes pendientes', async () => {
    const periodCode = currentPeriodCode();
    const service = new EmployeePortalService(fakeRepository(periodCode));
    const account = await service.getAccount(7);

    assert.equal(account.prestamos.activos, 1);
    assert.equal(account.prestamos.pendientes, 1);
    assert.equal(account.prestamos.lista.length, 1);
    assert.equal(account.prestamos.solicitudes.length, 2);
    assert.equal(account.prestamos.solicitudes[1].estado, 'PENDIENTE');
    assert.equal(account.prestamos.solicitudes[1].cuotas, 3);
    assert.equal(account.prestamos.solicitudes[1].motivo, 'Emergencia medica');
});
