import { statusChip } from './helpers.js';

// Muestra el estado con color y etiqueta.
export function StatusChip({ status }) {
    const { className, label } = statusChip(status);
    return <span className={`portal-chip ${className}`}>{label}</span>;
}

// Mensaje cuando no hay registros.
export function EmptyList({ children }) {
    return <p className="portal-empty">{children}</p>;
}
