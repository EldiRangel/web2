import { statusChip } from './helpers.js';

export function StatusChip({ status }) {
    const { className, label } = statusChip(status);
    return <span className={`portal-chip ${className}`}>{label}</span>;
}

export function EmptyList({ children }) {
    return <p className="portal-empty">{children}</p>;
}
