// Componentes React delgados sobre las utilidades visuales de uiCore.
import {
    icon as iconMarkup,
    badge as badgeMarkup,
    skeletonBlock as skeletonMarkup,
    alertBox as alertBoxMarkup
} from './uiCore.js';

// Reexpone formateadores y avisos desde uiCore.
export {
    formatMoney,
    formatNumber,
    formatDate,
    formatDateTime,
    initials,
    humanize,
    formatPeriodCode,
    toast
} from './uiCore.js';

// Renderiza un icono SVG en línea.
export function Icon({ name, size = 20, className = '' }) {
    return (
        <i
            className={`icon-slot${className ? ` ${className}` : ''}`}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: iconMarkup(name, size) }}
        />
    );
}

// Renderiza una insignia de estado.
export function Badge({ value, tone = null }) {
    return <span dangerouslySetInnerHTML={{ __html: badgeMarkup(value, tone) }} />;
}

// Inyecta HTML ya preparado en el elemento indicado.
function Html({ as: Tag = 'div', html, ...props }) {
    return <Tag {...props} dangerouslySetInnerHTML={{ __html: html }} />;
}

// Muestra un estado vacío con mensaje y acción opcional.
export function EmptyState({ iconName = 'database', title, message, action = null }) {
    return (
        <div className="empty-state">
            <span className="empty-icon"><Icon name={iconName} size={26} /></span>
            <h3>{title}</h3>
            <p>{message}</p>
            {typeof action === 'string'
                ? (action && <span dangerouslySetInnerHTML={{ __html: action }} />)
                : action}
        </div>
    );
}

// Muestra filas de carga esqueleto.
export function SkeletonBlock({ rows = 5 }) {
    return <Html html={skeletonMarkup(rows)} />;
}

// Muestra un aviso de error o información.
export function AlertBox({ message, type = 'error' }) {
    return <Html html={alertBoxMarkup(message, type)} />;
}
