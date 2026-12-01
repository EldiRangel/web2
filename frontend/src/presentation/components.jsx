// Componentes reutilizables: encabezados, modales, diálogos y paginación.
import { useEffect, useState } from 'react';
import { Icon, SkeletonBlock } from './ui.jsx';

// Reexpone AlertBox desde ui.jsx.
export { AlertBox } from './ui.jsx';

// Encabezado de página con título, subtítulo y acciones.
export function PageHeader({ title, subtitle, actions = null }) {
    return (
        <div className="page-header">
            <div>
                {title && <h2>{title}</h2>}
                {subtitle && <p>{subtitle}</p>}
            </div>
            {actions && <div className="page-header-actions">{actions}</div>}
        </div>
    );
}

// Barra de herramientas para filtros y botones.
export function Toolbar({ children }) {
    return <div className="toolbar">{children}</div>;
}

// Ventana modal accesible con cierre por Escape.
export function Modal({
    open,
    title,
    subtitle = '',
    onClose,
    children,
    footer = null,
    size = ''
}) {
    // Cierra con Escape y bloquea el scroll mientras está abierto.
    useEffect(() => {
        if (!open) return undefined;

        const onKeyDown = event => {
            if (event.key === 'Escape') onClose();
        };

        document.body.classList.add('has-modal');
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.classList.remove('has-modal');
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [open, onClose]);

    if (!open) return null;

    const className = ['modal', size].filter(Boolean).join(' ');

    return (
        <div className="modal-overlay is-open" role="presentation" onMouseDown={onClose}>
            <div
                className={className}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onMouseDown={event => event.stopPropagation()}
            >
                <div className="modal-header">
                    <div>
                        <h2>{title}</h2>
                        {subtitle && <p className="modal-subtitle">{subtitle}</p>}
                    </div>
                    <button
                        type="button"
                        className="btn-icon"
                        onClick={onClose}
                        aria-label="Cerrar ventana"
                    >
                        <Icon name="x" size={18} />
                    </button>
                </div>
                <div className="modal-body">{children}</div>
                {footer && <div className="modal-footer">{footer}</div>}
            </div>
        </div>
    );
}

// Diálogo de confirmación con casilla opcional.
export function ConfirmDialog({
    open,
    title = 'Confirmar acción',
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    busy = false,
    tone = 'danger',
    requireCheckbox = false,
    checkboxLabel = '',
    onConfirm,
    onClose
}) {
    // Estado de la casilla de confirmación.
    const [checked, setChecked] = useState(false);

    // Reinicia la casilla al abrir el diálogo.
    useEffect(() => {
        if (open) setChecked(false);
    }, [open]);

    const confirmed = !requireCheckbox || checked;
    const confirmClass = tone === 'primary' ? 'btn btn-primary' : 'btn btn-danger';

    return (
        <Modal
            open={open}
            title={title}
            onClose={onClose}
            size="modal-sm"
            footer={(
                <>
                    <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
                        {cancelLabel}
                    </button>
                    <button
                        type="button"
                        className={confirmClass}
                        onClick={onConfirm}
                        disabled={busy || !confirmed}
                    >
                        {busy ? 'Procesando...' : confirmLabel}
                    </button>
                </>
            )}
        >
            <p>{message}</p>
            {requireCheckbox && (
                <label className="check-row">
                    <input
                        type="checkbox"
                        checked={checked}
                        onChange={event => setChecked(event.target.checked)}
                    />
                    <span>{checkboxLabel}</span>
                </label>
            )}
        </Modal>
    );
}

// Campo de formulario con etiqueta, ayuda y error.
export function Field({ label, htmlFor, hint = '', error = '', required = false, children }) {
    return (
        <div className="field">
            <label htmlFor={htmlFor}>
                {label}
                {required && <span aria-hidden="true"> *</span>}
            </label>
            {children}
            {error
                ? <span className="field-error" id={`${htmlFor}-error`}>{error}</span>
                : (hint && <span className="help">{hint}</span>)}
        </div>
    );
}

// Controles de paginación y tamaño de página.
export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, sizes = [10, 25, 50, 100] }) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
    const to = Math.min(page * pageSize, total);

    return (
        <div className="pagination" aria-label="Paginación de resultados">
            <div className="pagination-info">
                Mostrando {from}–{to} de {total}
            </div>
            <div className="pagination-pages">
                <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => onPageChange(page - 1)}
                    disabled={page <= 1}
                    aria-label="Página anterior"
                >
                    Anterior
                </button>
                <span>Página {page} de {pages}</span>
                <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => onPageChange(page + 1)}
                    disabled={page >= pages}
                    aria-label="Página siguiente"
                >
                    Siguiente
                </button>
                <label className="pagination-size">
                    <span className="sr-only">Filas por página</span>
                    <select
                        value={pageSize}
                        onChange={event => onPageSizeChange(Number(event.target.value))}
                        aria-label="Filas por página"
                    >
                        {sizes.map(size => (
                            <option value={size} key={size}>{size}</option>
                        ))}
                    </select>
                </label>
            </div>
        </div>
    );
}

// Bloque de carga con filas de esqueleto.
export function LoadingBlock({ rows = 6 }) {
    return <SkeletonBlock rows={rows} />;
}
