import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../api.js';

export const APPROVAL_SUCCESS_TOAST = 'Registro aprobado. Se incluira en el proximo calculo.';

const APPROVAL_ERRORS = {
    bonus: 'No se pudo aprobar el bono.',
    overtime: 'No se pudieron aprobar las horas extra.',
    time: 'No se pudo aprobar el registro de tiempo.'
};

const BULK_ROW_LABELS = {
    bonus: 'bono',
    overtime: 'horas extra',
    time: 'registro'
};

export function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function isPending(row) {
    return Boolean(row) && (row.estado === 'PENDIENTE' || row.status === 'PENDIENTE');
}

export function bulkRowLabel(kind, id) {
    return `${BULK_ROW_LABELS[kind] || 'registro'} ${id}`;
}

export function bulkSuccessMessage(approved) {
    return `${approved} registro(s) aprobados. Se incluirán en el próximo cálculo.`;
}

export function bulkErrorMessage(errors) {
    return `No se pudieron aprobar ${errors.length} registro(s). ${errors[0]}`;
}

function approvalCall(kind, id) {
    if (kind === 'bonus') return PayrollApi.approveBonus(id);
    if (kind === 'overtime') return PayrollApi.approveOvertime(id);
    if (kind === 'time') return PayrollApi.approveTimeEntry(id);
    throw new Error('Tipo de registro desconocido.');
}

export async function approveRecordRequest(kind, id) {
    unwrap(await approvalCall(kind, id), APPROVAL_ERRORS[kind] || 'No se pudo aprobar el registro.');
    return true;
}

export async function approveBulkRequest(kind, ids) {
    let approved = 0;
    const errors = [];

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
    const [employeesFallback, setEmployeesFallback] = useState([]);
    const [conceptsFallback, setConceptsFallback] = useState([]);
    const [catalogError, setCatalogError] = useState('');

    const hasEmployees = Array.isArray(context.employees);
    const hasConcepts = Array.isArray(context.concepts);

    useEffect(() => {
        let active = true;
        setCatalogError('');

        if (!hasEmployees) {
            PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 })
                .then(response => {
                    if (active) setEmployeesFallback(unwrap(response, 'No se pudieron cargar los empleados activos.') || []);
                })
                .catch(error => {
                    if (active) setCatalogError(error.message || 'No se pudieron cargar los empleados activos.');
                });
        }

        if (!hasConcepts) {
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
