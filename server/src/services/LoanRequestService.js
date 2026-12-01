// Gestiona solicitudes de prestamo del portal y su aprobacion
'use strict';

const {
    ValidationError,
    ForbiddenError,
    NotFoundError
} = require('../errors/AppError');
const PayrollRepository = require('../repositories/PayrollRepository');

const PERIODO_MENSUAL = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_MONTO = 100000000;
const MAX_CUOTAS = 24;

// Valida y convierte un monto a centavos
function money(value, field) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) {
        throw new ValidationError(`${field} debe ser un monto mayor que cero.`);
    }
    const cents = Math.round(number * 100);
    if (cents > MAX_MONTO * 100) {
        throw new ValidationError(`${field} supera el monto permitido.`);
    }
    return cents;
}

// Valida y recorta un campo de texto opcional
function text(value, field, maxLength) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string') {
        throw new ValidationError(`${field} debe ser texto.`);
    }
    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
        throw new ValidationError(`${field} no puede superar ${maxLength} caracteres.`);
    }
    return trimmed || null;
}

class LoanRequestService {
    // Inyecta el repositorio de nomina
    constructor(repository = new PayrollRepository()) {
        this.repository = repository;
    }

    // Crea la solicitud para el empleado vinculado al usuario
    async solicitar({ userId, monto, cuotas, motivo = '' }) {
        const empleado = await this.repository.getEmployeeByUserId(userId);
        if (!empleado) {
            throw new ForbiddenError(
                'Tu usuario no esta vinculado a un empleado activo. Contacta al area de nomina.'
            );
        }

        const totalCents = money(monto, 'El monto');
        const numeroCuotas = Number(cuotas);
        if (!Number.isInteger(numeroCuotas) || numeroCuotas < 1 || numeroCuotas > MAX_CUOTAS) {
            throw new ValidationError(`El numero de cuotas debe estar entre 1 y ${MAX_CUOTAS}.`);
        }
        if (totalCents < numeroCuotas) {
            throw new ValidationError('El monto debe permitir al menos 0,01 por cuota.');
        }

        const concepto = await this.repository.getPayrollConceptByCode('PRESTAMO');
        if (!concepto) {
            throw new NotFoundError('No hay un concepto de prestamo activo en el catalogo.');
        }

        const cuotaCents = Math.floor(totalCents / numeroCuotas);
        const solicitud = await this.repository.createLoanRequest({
            employeeId: empleado.id,
            conceptId: concepto.id,
            principal: totalCents / 100,
            installmentAmount: cuotaCents / 100,
            requestedInstallments: numeroCuotas,
            requestNote: text(motivo, 'El motivo', 200),
            userId
        });

        return this.toDto(solicitud);
    }

    // Lista las solicitudes pendientes
    async listarPendientes() {
        const solicitudes = await this.repository.listPendingLoanRequests();
        return solicitudes.map(item => this.toDto(item));
    }

    // Aprueba o rechaza una solicitud
    async resolver({ loanId, accion, periodoInicio = null, motivo = null, userId = null }) {
        const id = Number(loanId);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new ValidationError('El id de la solicitud no es valido.');
        }

        const decision = String(accion || '').trim().toUpperCase();
        if (!['APROBAR', 'RECHAZAR'].includes(decision)) {
            throw new ValidationError('La accion debe ser APROBAR o RECHAZAR.');
        }

        let periodIds = [];
        if (decision === 'APROBAR') {
            if (typeof periodoInicio !== 'string' || !PERIODO_MENSUAL.test(periodoInicio)) {
                throw new ValidationError('Selecciona un periodo de inicio con formato YYYY-MM.');
            }

            const periodos = (await this.repository.listPeriods())
                .filter(item => PERIODO_MENSUAL.test(String(item.code || '')))
                .sort((a, b) => String(a.code).localeCompare(String(b.code)));

            const inicio = periodos.findIndex(item => item.code === periodoInicio);
            if (inicio < 0) {
                throw new NotFoundError('El periodo de inicio seleccionado no existe.');
            }
            periodIds = periodos.slice(inicio).map(item => item.id);
        }

        const resuelta = await this.repository.resolveLoanRequest({
            loanId: id,
            accion: decision,
            periodIds,
            decisionNote: text(motivo, 'El motivo', 300),
            userId
        });

        return this.toDto(resuelta);
    }

    // Convierte la solicitud a respuesta para el cliente
    toDto(item) {
        return {
            id: item.id,
            empleadoId: item.employeeId,
            codigoEmpleado: item.employeeCode,
            nombreEmpleado: item.employeeName,
            monto: item.principal,
            cuota: item.installmentAmount,
            cuotas: item.requestedInstallments,
            motivo: item.requestNote,
            decision: item.decisionNote,
            estado: item.status,
            periodoInicio: item.startPeriodCode,
            fecha: item.createdOn
        };
    }
}

module.exports = LoanRequestService;
