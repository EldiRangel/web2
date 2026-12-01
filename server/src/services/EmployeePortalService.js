'use strict';

const { ForbiddenError } = require('../errors/AppError');
const PayrollRepository = require('../repositories/PayrollRepository');
const { round2, sum } = require('../utils/money');

// Obtiene el periodo actual
function currentPeriodCode(now = new Date()) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

// Filtra items por estado
function statusOf(items, statuses) {
    return items.filter(item => statuses.includes(String(item.status || '').toUpperCase()));
}

class EmployeePortalService {
    
    constructor(repository = new PayrollRepository()) {
        this.repository = repository;
    }

    // Resuelve el empleado ligado al usuario
    async resolveEmployee(userId) {
        const employee = await this.repository.getEmployeeByUserId(userId);
        if (!employee) {
            throw new ForbiddenError(
                'Tu usuario no esta vinculado a un empleado activo. Contacta al area de nomina.'
            );
        }
        return employee;
    }

    // Reune recibos, movimientos y prestamos del empleado
    async getAccount(userId) {
        const empleado = await this.resolveEmployee(userId);
        const periodoActual = currentPeriodCode();

        const [salary, periods, bonuses, overtime, timeEntries, loans] = await Promise.all([
            this.repository.getSalary(empleado.id),
            this.repository.listPeriods(),
            this.repository.listBonuses({ empleadoId: empleado.id }),
            this.repository.listOvertime({ empleadoId: empleado.id }),
            this.repository.listTimeEntries({ empleadoId: empleado.id, limit: 200 }),
            this.repository.listLoans({ empleadoId: empleado.id })
        ]);

        const orderedPeriods = [...periods]
            .sort((a, b) => String(b.code).localeCompare(String(a.code)))
            .slice(0, 6);

        // Arma los recibos de los ultimos periodos
        const receipts = [];
        for (const period of orderedPeriods) {
            try {
                const prenomina = await this.repository.getPrenomina(period.code);
                const resultado = prenomina.resultados.find(
                    row => row.empleadoId === empleado.id
                );
                if (!resultado) continue;

                receipts.push({
                    periodo: prenomina.periodo,
                    fechaPago: prenomina.periodoInfo && prenomina.periodoInfo.fechaPago,
                    estadoPeriodo: prenomina.periodoInfo && prenomina.periodoInfo.estado,
                    salarioBase: round2(resultado.salarioBase),
                    percepciones: round2(resultado.percepciones),
                    deducciones: round2(resultado.deducciones),
                    neto: round2(resultado.neto),
                    lineas: resultado.lineas
                });
            } catch (error) {
                // Un periodo sin prenomina calculada simplemente no genera recibo.
                if (error && error.status !== 404) throw error;
            }
        }

        // Filtra los movimientos aprobados del periodo
        const bonosAprobados = statusOf(
            bonuses.filter(item => item.periodCode === periodoActual),
            ['APROBADO']
        );
        const horasAprobadas = statusOf(
            overtime.filter(item => item.periodCode === periodoActual),
            ['APROBADO']
        );
        const tiempoAprobado = statusOf(
            timeEntries.filter(item => String(item.workDate || '').startsWith(periodoActual)),
            ['APROBADO']
        );
        const prestamosActivos = statusOf(loans, ['ACTIVO', 'VIGENTE']);
        const prestamosPendientes = statusOf(loans, ['PENDIENTE']);

        // Compone la respuesta del portal
        return {
            empleado,
            generadoEn: new Date().toISOString(),
            periodoActual,
            salario: salary ? {
                monto: round2(salary.amount),
                vigenteDesde: salary.effectiveFrom,
                concepto: salary.conceptName || salary.conceptCode
            } : null,
            ultimoRecibo: receipts[0] || null,
            recibos: receipts,
            movimientos: {
                bonos: bonosAprobados.map(item => ({
                    id: item.id,
                    fecha: item.periodCode,
                    concepto: item.conceptName || item.conceptCode,
                    monto: round2(item.amount),
                    motivo: item.reason
                })),
                horasExtras: horasAprobadas.map(item => ({
                    id: item.id,
                    fecha: item.workDate,
                    horas: round2(item.hours),
                    monto: round2(item.amount)
                })),
                tiempo: tiempoAprobado.map(item => ({
                    id: item.id,
                    fecha: item.workDate,
                    horas: round2(item.hours),
                    monto: round2(item.amount)
                }))
            },
            totalesPeriodo: {
                bonos: round2(sum(bonosAprobados.map(item => item.amount))),
                horasExtras: round2(sum(horasAprobadas.map(item => item.amount))),
                horasTrabajadas: round2(sum(tiempoAprobado.map(item => item.hours)))
            },
            prestamos: {
                activos: prestamosActivos.length,
                pendientes: prestamosPendientes.length,
                saldoTotal: round2(sum(prestamosActivos.map(item => item.balance))),
                cuotaTotal: round2(sum(prestamosActivos.map(item => item.installmentAmount))),
                lista: prestamosActivos.map(item => ({
                    id: item.id,
                    monto: round2(item.principal),
                    saldo: round2(item.balance),
                    cuota: round2(item.installmentAmount),
                    inicio: item.startPeriodCode,
                    estado: item.status
                })),
                solicitudes: loans.map(item => ({
                    id: item.id,
                    monto: round2(item.principal),
                    cuota: round2(item.installmentAmount),
                    cuotas: item.requestedInstallments
                        || (Array.isArray(item.installments) ? item.installments.length : null),
                    inicio: item.startPeriodCode,
                    estado: item.status,
                    motivo: item.requestNote || null,
                    decision: item.decisionNote || null,
                    fecha: item.createdOn || null
                }))
            }
        };
    }
}

module.exports = EmployeePortalService;
