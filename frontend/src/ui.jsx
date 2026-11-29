import {
    icon as iconMarkup,
    badge as badgeMarkup,
    skeletonBlock as skeletonMarkup,
    alertBox as alertBoxMarkup
} from './uiCore.js';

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

export function Icon({ name, size = 20, className = '' }) {
    return (
        <i
            className={`icon-slot${className ? ` ${className}` : ''}`}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: iconMarkup(name, size) }}
        />
    );
}

export function Badge({ value, tone = null }) {
    return <span dangerouslySetInnerHTML={{ __html: badgeMarkup(value, tone) }} />;
}

export function Html({ as: Tag = 'div', html, ...props }) {
    return <Tag {...props} dangerouslySetInnerHTML={{ __html: html }} />;
}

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

export function SkeletonBlock({ rows = 5 }) {
    return <Html html={skeletonMarkup(rows)} />;
}

export function AlertBox({ message, type = 'error' }) {
    return <Html html={alertBoxMarkup(message, type)} />;
}
