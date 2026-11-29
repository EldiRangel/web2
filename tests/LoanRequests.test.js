'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const LoanRequestService = require('../server/src/services/LoanRequestService');
const { ForbiddenError, ValidationError, NotFoundError } = require('../server/src/errors/AppError');

function fakeRepository() {
    const calls = { create: null, resolve: null };

    return {
        calls,
        async getEmployeeByUserId(userId) {
            return userId === 14 ? { id: 14, employeeCode: 'PERSONAL-001' } : null;
        },
        async getPayrollConceptByCode(code) {
            return code === 'PRESTAMO' ? { id: 7, code } : null;
        },
        async createLoanRequest(payload) {
            calls.create = payload;
            return {
                id: 31,
                employeeId: payload.employeeId,
                employeeCode: 'PERSONAL-001',
                employeeName: 'Cesar Benchimol',
                principal: payload.principal,
                balance: payload.principal,
                installmentAmount: payload.installmentAmount,
                requestedInstallments: payload.requestedInstallments,
                requestNote: payload.requestNote,
                decisionNote: null,
                status: 'PENDIENTE',
                startPeriodCode: null,
                createdOn: '2026-11-28'
            };
        },
        async listPendingLoanRequests() {
            return [{
                id: 31,
                employeeId: 14,
                employeeCode: 'PERSONAL-001',
                employeeName: 'Cesar Benchimol',
                principal: 300,
                balance: 300,
                installmentAmount: 100,
                requestedInstallments: 3,
                requestNote: 'Emergencia medica',
                decisionNote: null,
                status: 'PENDIENTE',
                startPeriodCode: null,
                createdOn: '2026-11-28'
            }];
        },
        async listPeriods() {
            return [
                { id: 87, code: '2027-02', periodType: 'MENSUAL' },
                { id: 69, code: '2026-11', periodType: 'MENSUAL' },
                { id: 86, code: '2027-01', periodType: 'MENSUAL' },
                { id: 84, code: '2026-12', periodType: 'MENSUAL' },
                { id: 90, code: '2026-11-Q1', periodType: 'QUINCENAL' }
            ];
        },
        async resolveLoanRequest(payload) {
            calls.resolve = payload;
            return {
                id: payload.loanId,
                employeeId: 14,
                employeeCode: 'PERSONAL-001',
                employeeName: 'Cesar Benchimol',
                principal: 300,
                balance: 300,
                installmentAmount: 100,
                requestedInstallments: 3,
                requestNote: 'Emergencia medica',
                decisionNote: payload.decisionNote,
                status: payload.accion === 'APROBAR' ? 'ACTIVO' : 'CANCELADO',
                startPeriodCode: '2026-11',
                createdOn: '2026-11-28'
            };
        }
    };
}

test('el empleado solicita un prestamo y la cuota se calcula en centavos', async () => {
    const repository = fakeRepository();
    const service = new LoanRequestService(repository);

    const solicitud = await service.solicitar({
        userId: 14,
        monto: '100',
        cuotas: '3',
        motivo: '  Emergencia medica  '
    });

    assert.equal(solicitud.estado, 'PENDIENTE');
    assert.equal(solicitud.monto, 100);
    assert.equal(solicitud.cuota, 33.33);
    assert.equal(repository.calls.create.employeeId, 14);
    assert.equal(repository.calls.create.requestedInstallments, 3);
    assert.equal(repository.calls.create.userId, 14);
    assert.equal(repository.calls.create.requestNote, 'Emergencia medica');
});

test('un usuario sin ficha de empleado no puede solicitar prestamos', async () => {
    const service = new LoanRequestService(fakeRepository());
    await assert.rejects(
        service.solicitar({ userId: 9, monto: 100, cuotas: 1 }),
        ForbiddenError
    );
});

test('se rechazan montos y numeros de cuotas invalidos', async () => {
    const service = new LoanRequestService(fakeRepository());

    await assert.rejects(
        service.solicitar({ userId: 14, monto: 0, cuotas: 1 }),
        ValidationError
    );
    await assert.rejects(
        service.solicitar({ userId: 14, monto: 100, cuotas: 25 }),
        ValidationError
    );
    await assert.rejects(
        service.solicitar({ userId: 14, monto: 0.01, cuotas: 24 }),
        ValidationError
    );
});

test('la bandeja del administrador expone las solicitudes pendientes', async () => {
    const service = new LoanRequestService(fakeRepository());
    const solicitudes = await service.listarPendientes();

    assert.equal(solicitudes.length, 1);
    assert.equal(solicitudes[0].id, 31);
    assert.equal(solicitudes[0].estado, 'PENDIENTE');
    assert.equal(solicitudes[0].nombreEmpleado, 'Cesar Benchimol');
    assert.equal(solicitudes[0].motivo, 'Emergencia medica');
});

test('aprobar programa desde el periodo elegido y descarta periodos quincenales', async () => {
    const repository = fakeRepository();
    const service = new LoanRequestService(repository);

    const resuelta = await service.resolver({
        loanId: 31,
        accion: 'APROBAR',
        periodoInicio: '2026-11',
        userId: 9
    });

    assert.equal(resuelta.estado, 'ACTIVO');
    assert.deepEqual(repository.calls.resolve.periodIds, [69, 84, 86, 87]);
    assert.equal(repository.calls.resolve.accion, 'APROBAR');
});

test('rechazar conserva el motivo y no requiere periodo', async () => {
    const repository = fakeRepository();
    const service = new LoanRequestService(repository);

    const resuelta = await service.resolver({
        loanId: 31,
        accion: 'RECHAZAR',
        motivo: 'Excede el limite interno',
        userId: 9
    });

    assert.equal(resuelta.estado, 'CANCELADO');
    assert.deepEqual(repository.calls.resolve.periodIds, []);
    assert.equal(repository.calls.resolve.decisionNote, 'Excede el limite interno');
});

test('una decision desconocida o un periodo inexistente se rechazan', async () => {
    const service = new LoanRequestService(fakeRepository());

    await assert.rejects(
        service.resolver({ loanId: 31, accion: 'IGNORAR' }),
        ValidationError
    );
    await assert.rejects(
        service.resolver({ loanId: 31, accion: 'APROBAR', periodoInicio: '2099-12' }),
        NotFoundError
    );
});
