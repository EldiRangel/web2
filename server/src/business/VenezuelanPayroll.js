'use strict';

class VenezuelanPayroll {

    constructor(repository) {
        this.repository = repository;
    }

    // Obtiene los conceptos de ley activos
    async getConceptosLey() {
        const conceptos = await this.repository.listConcepts({
            categoria: 'LEY',
            active: true
        });
        return conceptos;
    }

    // Obtiene los aportes de ley configurados
    async getAportesLey() {
        return this.repository.listAportesLey({ active: true });
    }

    // Calcula las deducciones legales del empleado
    async calcularDeduccionesLey({ empleadoId, salarioBase, diasTrabajados, diasPeriodo }) {
        const aportes = await this.getAportesLey();

        let salarioBaseProrrateado = salarioBase;
        if (diasTrabajados && diasPeriodo && diasTrabajados < diasPeriodo) {
            salarioBaseProrrateado = Math.round(
                (salarioBase * diasTrabajados) / diasPeriodo * 100
            ) / 100;
        }

        const deducciones = [];
        let totalDeducciones = 0;

        for (const aporte of aportes) {
            const concepto = await this.repository.getConceptByCode(aporte.codigo);
            if (!concepto || !concepto.active) continue;

            // Saltar aportes patronales (no se descuentan al empleado)
            if (concepto.tipo === 'APORTACION_PATRONAL') continue;

            let monto = 0;
            if (concepto.calculo === 'PORCENTAJE_SALARIO' && aporte.porcentaje) {
                // Aplicar tope salarial si existe
                let base = salarioBaseProrrateado;
                if (aporte.topeSalario && base > aporte.topeSalario) {
                    base = aporte.topeSalario;
                }
                if (concepto.pisoBase && base < concepto.pisoBase) {
                    base = concepto.pisoBase;
                }
                monto = Math.round(base * aporte.porcentaje * 100) / 100;
            } else if (concepto.calculo === 'FIJO') {
                monto = Math.round(salarioBaseProrrateado * 100) / 100;
            }

            if (monto > 0) {
                deducciones.push({
                    conceptoId: concepto.id,
                    codigoConcepto: concepto.codigo,
                    concepto: concepto.nombre,
                    tipo: 'DEDUCCION',
                    cantidad: 1,
                    tarifa: monto,
                    importe: monto,
                    origenTipo: 'LEY',
                    origenId: aporte.id
                });
                totalDeducciones += monto;
            }
        }

        totalDeducciones = Math.round(totalDeducciones * 100) / 100;

        return {
            empleadoId,
            salarioBase: salarioBaseProrrateado,
            salarioBaseOriginal: salarioBase,
            diasTrabajados,
            diasPeriodo,
            deducciones,
            totalDeducciones
        };
    }

    // Calcula los aportes del empleador
    async calcularAportesPatronales({ salarioBase, diasTrabajados, diasPeriodo }) {
        const aportes = await this.getAportesLey();

        let salarioBaseProrrateado = salarioBase;
        if (diasTrabajados && diasPeriodo && diasTrabajados < diasPeriodo) {
            salarioBaseProrrateado = Math.round(
                (salarioBase * diasTrabajados) / diasPeriodo * 100
            ) / 100;
        }

        const aportesPatronales = [];
        let totalAportesPatronales = 0;

        for (const aporte of aportes) {
            const concepto = await this.repository.getConceptByCode(aporte.codigo);
            if (!concepto || !concepto.active) continue;

            // Solo aportes patronales
            if (concepto.tipo !== 'APORTACION_PATRONAL') continue;

            let monto = 0;
            if (aporte.porcentaje) {
                let base = salarioBaseProrrateado;
                if (aporte.topeSalario && base > aporte.topeSalario) {
                    base = aporte.topeSalario;
                }
                monto = Math.round(base * aporte.porcentaje * 100) / 100;
            }

            if (monto > 0) {
                aportesPatronales.push({
                    conceptoId: concepto.id,
                    codigoConcepto: concepto.codigo,
                    concepto: concepto.nombre,
                    tipo: 'APORTACION_PATRONAL',
                    cantidad: 1,
                    tarifa: monto,
                    importe: monto,
                    origenTipo: 'APORTE_PATRONAL',
                    origenId: aporte.id
                });
                totalAportesPatronales += monto;
            }
        }

        totalAportesPatronales = Math.round(totalAportesPatronales * 100) / 100;

        return {
            salarioBase: salarioBaseProrrateado,
            aportesPatronales,
            totalAportesPatronales
        };
    }

    // Calcula dias trabajados considerando despidos
    async getDiasTrabajadosPeriodo({ empleadoId, periodoStart, periodoEnd }) {
        const despido = await this.repository.getDespidoByEmployee(empleadoId);

        if (!despido) {
            // Sin despido: trabajar todos los dias del periodo
            const start = new Date(periodoStart);
            const end = new Date(periodoEnd);
            const diasPeriodo = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
            return { diasTrabajados: diasPeriodo, diasPeriodo, despido: null };
        }

        const fechaCese = new Date(despido.fecha_efecto);
        const start = new Date(periodoStart);
        const end = new Date(periodoEnd);
        const diasPeriodo = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;

        // Si el despido es antes del periodo, no hay dias trabajados
        if (fechaCese < start) {
            return { diasTrabajados: 0, diasPeriodo, despido };
        }

        // Si el despido es dentro del periodo, contar dias hasta el cese
        const finPeriodo = fechaCese > end ? end : fechaCese;
        const diasTrabajados = Math.round((finPeriodo - start) / (1000 * 60 * 60 * 24)) + 1;

        return { diasTrabajados: Math.max(0, diasTrabajados), diasPeriodo, despido };
    }
}

module.exports = VenezuelanPayroll;
