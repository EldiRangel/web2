// Utilidades de fechas y selección del periodo de nómina vigente.
import { formatPeriodCode, humanize } from '../presentation/ui.jsx';

// Devuelve la fecha local de hoy en formato AAAA-MM-DD.
export function todayISO() {
    const date = new Date();
    const offset = date.getTimezoneOffset();
    return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

// Elige el periodo vigente, el abierto más reciente o el último.
export function findCurrentPeriod(periods) {
    const today = todayISO();
    const byDate = periods.find(period =>
        period.startDate && period.endDate &&
        period.startDate <= today && today <= period.endDate
    );
    if (byDate) return byDate;

    const open = [...periods].reverse().find(period => period.status === 'ABIERTO');
    if (open) return open;

    const calculated = [...periods].reverse().find(period =>
        ['CALCULADO', 'CERRADO'].includes(period.status)
    );
    return calculated || periods[periods.length - 1] || null;
}

// Formatea el código y el estado del periodo para mostrar.
export function periodLabel(period) {
    return `${formatPeriodCode(period.code)} · ${humanize(period.status)}`;
}
