// =========================================
// Utilidades de interfaz - Sistema de Nomina
// =========================================

// ---------------------------------------------------------------------------
// Iconos (SVG inline, sin dependencias externas)
// ---------------------------------------------------------------------------
const ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    calculator: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="8" y2="10"/><line x1="12" y1="10" x2="12" y2="10"/><line x1="16" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="8" y2="14"/><line x1="12" y1="14" x2="12" y2="14"/><line x1="16" y1="14" x2="16" y2="18"/><line x1="8" y1="18" x2="8" y2="18"/><line x1="12" y1="18" x2="12" y2="18"/>',
    wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    receipt: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
    menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    chevronDown: '<polyline points="6 9 12 15 18 9"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3-3.5 3.5z"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    creditCard: '<rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'
};

export function icon(name, size = 20, className = '') {
    const markup = ICONS[name] || ICONS.info;
    return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${markup}</svg>`;
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------
export function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(value);
    return div.innerHTML;
}

const moneyFormatter = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const numberFormatter = new Intl.NumberFormat('es-VE', {
    maximumFractionDigits: 2
});

export function formatMoney(value) {
    const number = Number(value);
    return moneyFormatter.format(Number.isFinite(number) ? number : 0);
}

export function formatNumber(value) {
    const number = Number(value);
    return numberFormatter.format(Number.isFinite(number) ? number : 0);
}

export function formatDate(value) {
    if (!value) return '—';
    const raw = String(value);
    const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dateOnly) {
        return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('es-VE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

export function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const FRIENDLY_LABELS = {
    APORTE_PATRONAL_SSO: 'Aporte patronal SSO',
    POR_HORA: 'Por hora',
    BAJA: 'De baja',
    PENDIENTE: 'Esperando aprobación',
    ABIERTO: 'Abierto',
    CALCULADO: 'Calculado',
    CERRADO: 'Cerrado',
    SEMANAL: 'Semanal',
    QUINCENAL: 'Quincenal',
    MENSUAL: 'Mensual'
};

export function humanize(value) {
    if (value === null || value === undefined) return '—';
    const key = String(value).trim().toUpperCase();
    if (FRIENDLY_LABELS[key]) return FRIENDLY_LABELS[key];
    return String(value)
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/^\p{L}/u, letter => letter.toUpperCase());
}

export function formatPeriodCode(value) {
    const code = String(value || '');
    const match = /^(\d{4})-(\d{2})(?:-(Q[1-2]|W\d{2}))?$/.exec(code);
    if (!match) return code;

    const year = match[1];
    const month = Number(match[2]);
    const part = match[3];
    const monthName = new Intl.DateTimeFormat('es-VE', { month: 'long' })
        .format(new Date(Number(year), month - 1, 1));

    if (!part) return `Mes de ${monthName} de ${year}`;
    if (part.startsWith('Q')) return `Quincena ${part.slice(1)} de ${monthName} de ${year}`;
    return `Semana ${part.slice(1)} de ${monthName} de ${year}`;
}

const STATUS_TONES = {
    ACTIVO: 'success',
    APROBADO: 'success',
    APLICADO: 'success',
    ENVIADO: 'success',
    PAGADO: 'success',
    CERRADA: 'success',
    CERRADO: 'success',
    CALCULADA: 'info',
    CALCULADO: 'info',
    ABIERTA: 'warning',
    ABIERTO: 'warning',
    PENDIENTE: 'warning',
    ENVIANDO: 'warning',
    BORRADOR: 'neutral',
    INACTIVO: 'neutral',
    CANCELADO: 'danger',
    CANCELADA: 'danger',
    FALLIDO: 'danger',
    BAJA: 'danger',
    SUSPENDIDO: 'danger'
};

export function badge(value, toneOverride = null) {
    const key = String(value || '').toUpperCase();
    const tone = toneOverride || STATUS_TONES[key] || 'neutral';
    return `<span class="badge badge-${tone}">${escapeHtml(humanize(key))}</span>`;
}

export function statusBadge(value) {
    return badge(value);
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
function toastRoot() {
    let root = document.getElementById('toast-root');
    if (!root) {
        root = document.createElement('div');
        root.id = 'toast-root';
        root.className = 'toast-root';
        root.setAttribute('aria-live', 'polite');
        root.setAttribute('aria-atomic', 'false');
        document.body.appendChild(root);
    }
    return root;
}

const TOAST_ICONS = {
    success: 'checkCircle',
    error: 'alert',
    warning: 'alert',
    info: 'info'
};

export function toast(message, type = 'success', title = null) {
    const root = toastRoot();
    const element = document.createElement('div');
    element.className = `toast toast-${type}`;
    element.setAttribute('role', type === 'error' ? 'alert' : 'status');
    element.innerHTML = `
        <span class="toast-icon">${icon(TOAST_ICONS[type] || 'info', 18)}</span>
        <div class="toast-content">
            ${title ? `<strong>${escapeHtml(title)}</strong>` : ''}
            <span>${escapeHtml(message)}</span>
        </div>
        <button type="button" class="toast-close" aria-label="Cerrar notificacion">
            ${icon('x', 14)}
        </button>
    `;

    const remove = () => {
        element.classList.add('is-leaving');
        setTimeout(() => element.remove(), 180);
    };

    element.querySelector('.toast-close').addEventListener('click', remove);
    root.appendChild(element);
    setTimeout(remove, type === 'error' ? 6500 : 4500);
}

// ---------------------------------------------------------------------------
// Tablas responsivas
// ---------------------------------------------------------------------------
export function labelTableCells(root = document) {
    root.querySelectorAll('table.table').forEach(table => {
        if (!table.querySelector('caption')) {
            const caption = document.createElement('caption');
            caption.className = 'sr-only';
            caption.textContent = table.getAttribute('aria-label')
                || (table.closest('.modal')?.querySelector('#modal-title')?.textContent.trim())
                || (table.closest('.card')?.querySelector('h2')?.textContent.trim())
                || (document.getElementById('page-title')?.textContent.trim())
                || 'Listado de resultados';
            table.prepend(caption);
        }

        const headers = Array.from(table.querySelectorAll('thead th'))
            .map(th => th.textContent.trim().replace(/\s+/g, ' '));

        table.querySelectorAll('tbody tr').forEach(row => {
            Array.from(row.children).forEach((cell, index) => {
                if (!cell.hasAttribute('data-label') && headers[index]) {
                    cell.setAttribute('data-label', headers[index]);
                }
            });
        });
    });
}

// ---------------------------------------------------------------------------
// Modales
// ---------------------------------------------------------------------------
let openModals = 0;

export function modal({ title, subtitle = '', body = '', footer = '', size = 'md', onMount = null, onClose = null }) {
    const previouslyFocused = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title" data-modal>
            <div class="modal-header">
                <div>
                    <h2 id="modal-title">${escapeHtml(title)}</h2>
                    ${subtitle ? `<p class="modal-subtitle">${escapeHtml(subtitle)}</p>` : ''}
                </div>
                <button type="button" class="btn-icon modal-close" aria-label="Cerrar">
                    ${icon('x', 18)}
                </button>
            </div>
            <div class="modal-body">${body}</div>
            ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
        </div>
    `;

    const close = () => {
        if (!overlay.isConnected) return;
        overlay.classList.add('is-closing');
        document.removeEventListener('keydown', onKeyDown);
        if (typeof onClose === 'function') {
            try {
                onClose();
            } catch (error) {
                console.error('[Modal] onClose:', error);
            }
        }
        setTimeout(() => {
            overlay.remove();
            openModals = Math.max(0, openModals - 1);
            document.body.classList.toggle('has-modal', openModals > 0);
            if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
                previouslyFocused.focus({ preventScroll: true });
            }
        }, 140);
    };

    const onKeyDown = event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
        if (event.key === 'Tab') {
            const focusable = overlay.querySelectorAll(
                'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'
            );
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    };

    overlay.addEventListener('click', event => {
        if (event.target === overlay) close();
    });
    overlay.querySelector('.modal-close').addEventListener('click', close);
    document.addEventListener('keydown', onKeyDown);

    labelTableCells(overlay);
    document.body.appendChild(overlay);
    openModals += 1;
    document.body.classList.add('has-modal');

    requestAnimationFrame(() => {
        overlay.classList.add('is-open');
        const target = overlay.querySelector('[data-autofocus]') ||
            overlay.querySelector('input, select, textarea, button:not(.modal-close)');
        if (target) target.focus({ preventScroll: true });
    });

    if (typeof onMount === 'function') {
        onMount(overlay, close);
    }

    return { overlay, close };
}

export function confirmDialog({
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    tone = 'primary',
    requireCheckbox = false,
    checkboxLabel = 'Confirmo que deseo continuar.'
}) {
    return new Promise(resolve => {
        let settled = false;
        const finish = value => {
            if (settled) return;
            settled = true;
            resolve(value);
        };

        const { overlay, close } = modal({
            title,
            size: 'sm',
            body: `
                <p class="confirm-message">${escapeHtml(message)}</p>
                ${requireCheckbox ? `
                    <label class="check-row">
                        <input type="checkbox" id="confirm-checkbox">
                        <span>${escapeHtml(checkboxLabel)}</span>
                    </label>
                ` : ''}
            `,
            footer: `
                <button type="button" class="btn btn-secondary" data-action="cancel">${escapeHtml(cancelText)}</button>
                <button type="button" class="btn btn-${tone}" data-action="confirm" ${requireCheckbox ? 'disabled' : ''}>${escapeHtml(confirmText)}</button>
            `,
            onClose: () => finish(false)
        });

        const confirmBtn = overlay.querySelector('[data-action="confirm"]');
        const cancelBtn = overlay.querySelector('[data-action="cancel"]');
        const checkbox = overlay.querySelector('#confirm-checkbox');

        if (checkbox) {
            checkbox.addEventListener('change', () => {
                confirmBtn.disabled = !checkbox.checked;
            });
        }

        confirmBtn.addEventListener('click', () => {
            finish(true);
            close();
        });
        cancelBtn.addEventListener('click', () => {
            finish(false);
            close();
        });

        overlay.addEventListener('click', event => {
            if (event.target === overlay) finish(false);
        });
    });
}

// ---------------------------------------------------------------------------
// Feedback y estados
// ---------------------------------------------------------------------------
export function setButtonLoading(button, loading, loadingText = 'Procesando...') {
    if (!button) return;
    if (loading) {
        if (!button.dataset.originalHtml) {
            button.dataset.originalHtml = button.innerHTML;
        }
        button.disabled = true;
        button.classList.add('is-loading');
        button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
    } else {
        button.disabled = false;
        button.classList.remove('is-loading');
        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
    }
}

export function alertBox(message, type = 'error', { closable = false } = {}) {
    return `
        <div class="alert alert-${type}" role="${type === 'error' ? 'alert' : 'status'}">
            <span class="alert-icon">${icon(type === 'success' ? 'checkCircle' : type === 'warning' ? 'alert' : 'info', 18)}</span>
            <span class="alert-text">${escapeHtml(message)}</span>
            ${closable ? `<button type="button" class="alert-close" aria-label="Cerrar">${icon('x', 14)}</button>` : ''}
        </div>
    `;
}

export function emptyState({ iconName = 'database', title, message, action = '' }) {
    return `
        <div class="empty-state">
            <span class="empty-icon">${icon(iconName, 26)}</span>
            <h3>${escapeHtml(title)}</h3>
            <p>${escapeHtml(message)}</p>
            ${action}
        </div>
    `;
}

export function spinnerBlock(message = 'Cargando informacion...') {
    return `
        <div class="loading-block">
            <span class="spinner spinner-lg" aria-hidden="true"></span>
            <p>${escapeHtml(message)}</p>
        </div>
    `;
}

export function skeletonBlock(rows = 5) {
    const lines = Array.from({ length: rows }, () => `
        <div class="skeleton-row">
            <span class="skeleton skeleton-avatar" aria-hidden="true"></span>
            <div class="skeleton-row-lines">
                <span class="skeleton skeleton-line" aria-hidden="true"></span>
                <span class="skeleton skeleton-line" aria-hidden="true"></span>
            </div>
        </div>
    `).join('');

    return `
        <div class="card skeleton-card" role="status" aria-live="polite">
            <span class="sr-only">Cargando informacion...</span>
            <span class="skeleton skeleton-title" aria-hidden="true"></span>
            ${lines}
        </div>
    `;
}

// ---------------------------------------------------------------------------
// Otros
// ---------------------------------------------------------------------------
export function debounce(fn, delay = 250) {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
}

export function profileNames(session) {
    return (session && Array.isArray(session.Profile) ? session.Profile : [])
        .map(profile => profile.name)
        .filter(Boolean);
}
