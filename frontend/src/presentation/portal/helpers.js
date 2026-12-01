const MONTHS = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];


const STATUS_LABELS = {
    ACTIVO: 'Activo',
    APROBADO: 'Aprobado',
    VIGENTE: 'Vigente',
    PENDIENTE: 'Pendiente de aprobación',
    CANCELADO: 'Rechazado',
    RECHAZADO: 'Rechazado',
    PAGADO: 'Pagado',
    CALCULADO: 'Calculado',
    ABIERTO: 'Abierto',
    CERRADO: 'Cerrado'
};

// Estados que se muestran como correctos.
const OK_STATUSES = new Set(['ACTIVO', 'APROBADO', 'VIGENTE', 'PAGADO']);
// Estados que requieren aviso.
const WARN_STATUSES = new Set(['PENDIENTE', 'CALCULADO', 'ABIERTO']);

// Formatea el periodo YYYY-MM a texto.
export function periodLabel(code) {
    const match = String(code || '').match(/^(\d{4})-(\d{2})$/);
    if (!match) return code || '—';
    const month = MONTHS[Number(match[2]) - 1] || match[2];
    return `${month} ${match[1]}`;
}

// Devuelve la clase y etiqueta de un estado.
export function statusChip(status) {
    const value = String(status || '').toUpperCase();
    const className = OK_STATUSES.has(value)
        ? 'is-ok'
        : WARN_STATUSES.has(value) ? 'is-warn' : 'is-muted';
    return {
        className,
        label: STATUS_LABELS[value] || status || '—'
    };
}
