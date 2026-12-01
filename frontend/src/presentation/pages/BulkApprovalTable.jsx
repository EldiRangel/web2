import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, toast } from '../ui.jsx';
import {
    APPROVAL_SUCCESS_TOAST,
    approveBulkRequest,
    approveRecordRequest,
    bulkErrorMessage,
    bulkSuccessMessage,
    isPending
} from '../../application/recordsApi.js';

// Genera la etiqueta accesible de la casilla de selección.
function rowAriaLabel(kind, id) {
    if (kind === 'bonus') return `Seleccionar bono ${id}`;
    if (kind === 'overtime') return `Seleccionar horas extra ${id}`;
    return `Seleccionar registro ${id}`;
}

// Hook que administra la selección múltiple de registros pendientes.
export function useBulkSelection(rows) {
    // Ids seleccionados y lista de registros pendientes.
    const [selected, setSelected] = useState(() => new Set());
    const pendingIds = useMemo(
        () => rows.filter(isPending).map(row => row.id),
        [rows]
    );

    // Descarta selecciones que ya no están pendientes.
    useEffect(() => {
        setSelected(previous => {
            const allowed = new Set(pendingIds);
            const next = new Set([...previous].filter(id => allowed.has(id)));
            return next.size === previous.size ? previous : next;
        });
    }, [pendingIds]);

    // Marca o desmarca un registro individual.
    const toggle = id => {
        setSelected(previous => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // Marca o desmarca todos los registros pendientes.
    const toggleAll = checked => {
        setSelected(checked ? new Set(pendingIds) : new Set());
    };

    // Limpia la selección completa.
    const clear = () => setSelected(new Set());

    return { selected, toggle, toggleAll, clear, pendingIds };
}

// Barra de acciones para aprobar o limpiar la selección.
function BulkBar({ kind, label, count, busy = false, onApprove, onClear }) {
    return (
        <div
            className="bulk-bar"
            id="bulk-bar"
            role="region"
            aria-label="Acciones en masa"
            hidden={count === 0}
        >
            <span id="bulk-count" aria-live="polite">{count} seleccionado(s) de {label}</span>
            <span className="bulk-bar-spacer" />
            <button
                type="button"
                className="btn btn-sm btn-secondary"
                id="bulk-clear"
                onClick={onClear}
                disabled={busy}
            >
                Limpiar
            </button>
            <button
                type="button"
                className="btn btn-sm btn-success"
                id="bulk-approve"
                data-bulk-approve={kind}
                onClick={onApprove}
                disabled={busy || count === 0}
            >
                <Icon name="check" size={14} />
                {busy ? ' Aprobando...' : ' Aprobar seleccionados'}
            </button>
        </div>
    );
}

export default function BulkApprovalTable({
    kind,
    rows,
    manage,
    columns,
    renderRow,
    label,
    empty = null,
    onApprove,
    onBulkApprove,
    onChanged
}) {
    const { selected, toggle, toggleAll, clear, pendingIds } = useBulkSelection(rows);
    // Estado de ocupación y referencia al casillero "seleccionar todo".
    const [busy, setBusy] = useState('');
    const selectAllRef = useRef(null);

    // Calcula los registros pendientes y el estado de selección global.
    const pending = useMemo(() => rows.filter(isPending), [rows]);
    const allSelected = pending.length > 0 && pending.every(row => selected.has(row.id));
    const someSelected = pending.some(row => selected.has(row.id));

    // Sincroniza el casillero "seleccionar todo" con la selección real.
    useEffect(() => {
        if (!selectAllRef.current) return;
        selectAllRef.current.checked = allSelected;
        selectAllRef.current.indeterminate = !allSelected && someSelected;
    }, [allSelected, someSelected]);

    // Aprueba un registro de forma individual.
    const handleApprove = async row => {
        const key = `row-${row.id}`;
        setBusy(key);
        try {
            if (onApprove) {
                await onApprove(row);
            } else {
                // Petición a la API para aprobar un registro.
                await approveRecordRequest(kind, row.id);
                toast(APPROVAL_SUCCESS_TOAST, 'success');
                if (onChanged) await onChanged();
            }
        } catch (error) {
            toast(error.message || 'No se pudo aprobar el registro.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Aprueba todos los registros seleccionados.
    const handleBulkApprove = async () => {
        if (selected.size === 0) return;
        const ids = Array.from(selected);
        setBusy('bulk');
        try {
            if (onBulkApprove) {
                await onBulkApprove(ids);
            } else {
                // Petición a la API para aprobar en lote.
                const result = await approveBulkRequest(kind, ids);
                if (result.approved > 0) toast(bulkSuccessMessage(result.approved), 'success');
                if (result.errors.length > 0) toast(bulkErrorMessage(result.errors), 'error');
            }
            clear();
            if (onChanged) await onChanged();
        } catch (error) {
            toast(error.message || 'No se pudieron aprobar los registros.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Construye el botón de aprobación de una fila.
    const approveButton = row => {
        const dataAttr = kind === 'bonus'
            ? { 'data-approve-bonus': row.id }
            : (kind === 'overtime'
                ? { 'data-approve-overtime': row.id }
                : { 'data-approve-time': row.id });

        return (
            <button
                type="button"
                className="btn btn-sm btn-success"
                {...dataAttr}
                onClick={() => handleApprove(row)}
                disabled={Boolean(busy)}
            >
                <Icon name="check" size={14} />
                {busy === `row-${row.id}` ? ' Aprobando...' : ' Aprobar'}
            </button>
        );
    };

    // Renderiza la tabla y la barra de aprobación en masa.
    return (
        <>
            {rows.length > 0 ? (
                <div className="table-wrap">
                    <table className="table">
                        <thead>
                            <tr>
                                {manage && (
                                    <th scope="col" className="bulk-check">
                                        <input
                                            ref={selectAllRef}
                                            type="checkbox"
                                            id="bulk-select-all"
                                            data-bulk-all={kind}
                                            aria-label="Seleccionar todos los registros pendientes"
                                            checked={allSelected}
                                            disabled={pendingIds.length === 0 || Boolean(busy)}
                                            onChange={event => toggleAll(event.target.checked)}
                                        />
                                    </th>
                                )}
                                {columns.map((column, index) => (
                                    <th className={column.className || undefined} key={`${column.label}-${index}`}>
                                        {column.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(row => (
                                <tr key={row.id}>
                                    {manage && (
                                        <td className="bulk-check">
                                            {isPending(row) ? (
                                                <input
                                                    type="checkbox"
                                                    className="bulk-input"
                                                    data-bulk-kind={kind}
                                                    value={row.id}
                                                    aria-label={rowAriaLabel(kind, row.id)}
                                                    checked={selected.has(row.id)}
                                                    disabled={Boolean(busy)}
                                                    onChange={() => toggle(row.id)}
                                                />
                                            ) : null}
                                        </td>
                                    )}
                                    {renderRow(row, approveButton(row))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (empty)}

            {manage && (
                <BulkBar
                    kind={kind}
                    label={label}
                    count={selected.size}
                    busy={busy === 'bulk'}
                    onApprove={handleBulkApprove}
                    onClear={clear}
                />
            )}
        </>
    );
}
