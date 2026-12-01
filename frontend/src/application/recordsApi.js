// Utilidades compartidas para aprobar bonos, horas extra y registros de tiempo.
// Incluye el hook que obtiene los catálogos usados por los formularios.
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../infrastructure/api.js';

// Mensaje de éxito al aprobar un registro.
export const APPROVAL_SUCCESS_TOAST = 'Registro aprobado. Se incluira en el proximo calculo.';

// Mensajes de error por tipo de registro.
const APPROVAL_ERRORS = {
    bonus: 'No se pudo aprobar el bono.',
    overtime: 'No se pudieron aprobar las horas extra.',
    time: 'No se pudo aprobar el registro de tiempo.'
};

// Redondea un número a dos decimales.
export function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

// Indica si un registro aún está pendiente de aprobación.
export function isPending(row) {
    return Boolean(row) && (row.estado === 'PENDIENTE' || row.status === 'PENDIENTE');
}

// Mensaje de éxito tras una aprobación en lote.
export function bulkSuccessMessage(approved) {
    return `${approved} registro(s) aprobados. Se incluirán en el próximo cálculo.`;
}

// Mensaje de error tras una aprobación en lote.
export function bulkErrorMessage(errors) {
    return `No se pudieron aprobar ${errors.length} registro(s). ${errors[0]}`;
}

// Llama a la API de aprobación según el tipo de registro.
function approvalCall(kind, id) {
    if (kind === 'bonus') return PayrollApi.approveBonus(id);
    if (kind === 'overtime') return PayrollApi.approveOvertime(id);
    if (kind === 'time') return PayrollApi.approveTimeEntry(id);
    throw new Error('Tipo de registro desconocido.');
}

// Aprueba un registro y lanza el error correspondiente si falla.
export async function approveRecordRequest(kind, id) {
    unwrap(await approvalCall(kind, id), APPROVAL_ERRORS[kind] || 'No se pudo aprobar el registro.');
    return true;
}

// Aprueba varios registros y devuelve aciertos y errores.
export async function approveBulkRequest(kind, ids) {
    let approved = 0;
    const errors = [];

    // Aprueba cada registro por separado para no perder los fallos.
    for (const id of ids) {
        try {
            await approveRecordRequest(kind, id);
            approved += 1;
        } catch (error) {
            errors.push(error.message || 'Error desconocido');
        }
    }

    return { approved, errors };
}

/**
 * Lee periodos, empleados y conceptos del contexto del shell. Si el shell todavía
 * no expone alguno de estos catálogos, los consulta a la API para que los
 * formularios sigan funcionando durante la migración.
 */
export function useRecordCatalog() {
    const context = useOutletContext() || {};
    // Estados de respaldo cuando el contexto no trae los catálogos.
    const [employeesFallback, setEmployeesFallback] = useState([]);
    const [conceptsFallback, setConceptsFallback] = useState([]);
    const [catalogError, setCatalogError] = useState('');

    const hasEmployees = Array.isArray(context.employees);
    const hasConcepts = Array.isArray(context.concepts);

    // Consulta a la API los catálogos que falten en el contexto.
    useEffect(() => {
        let active = true;
        setCatalogError('');

        if (!hasEmployees) {
            // Petición a la API para cargar empleados activos.
            PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 })
                .then(response => {
                    if (active) setEmployeesFallback(unwrap(response, 'No se pudieron cargar los empleados activos.') || []);
                })
                .catch(error => {
                    if (active) setCatalogError(error.message || 'No se pudieron cargar los empleados activos.');
                });
        }

        if (!hasConcepts) {
            // Petición a la API para cargar conceptos activos.
            Api.listConcepts({ active: true })
                .then(response => {
                    if (active) setConceptsFallback(unwrap(response, 'No se pudieron cargar los conceptos.') || []);
                })
                .catch(error => {
                    if (active) setCatalogError(error.message || 'No se pudieron cargar los conceptos.');
                });
        }

        return () => { active = false; };
    }, [hasEmployees, hasConcepts]);

    return {
        periods: Array.isArray(context.periods) ? context.periods : [],
        currentPeriod: context.currentPeriod || null,
        employees: hasEmployees ? context.employees : employeesFallback,
        concepts: hasConcepts ? context.concepts : conceptsFallback,
        catalogError
    };
}
