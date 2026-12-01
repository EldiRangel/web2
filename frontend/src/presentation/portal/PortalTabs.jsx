// Define las secciones y sus iconos.
const TABS = [
    {
        id: 'resumen',
        label: 'Resumen',
        icon: (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="7" height="9" rx="1" />
                <rect x="14" y="3" width="7" height="5" rx="1" />
                <rect x="14" y="12" width="7" height="9" rx="1" />
                <rect x="3" y="16" width="7" height="5" rx="1" />
            </svg>
        )
    },
    {
        id: 'recibos',
        label: 'Recibos',
        icon: (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
        )
    },
    {
        id: 'movimientos',
        label: 'Movimientos',
        icon: (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
        )
    },
    {
        id: 'prestamos',
        label: 'Préstamos',
        icon: (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                <line x1="1" y1="10" x2="23" y2="10" />
            </svg>
        )
    }
];

// Barra de pestañas del portal.
export default function PortalTabs({ activeTab, onChange }) {
    // Renderiza los botones de las pestañas.
    return (
        <nav className="portal-tabs" role="tablist" aria-label="Secciones de mi cuenta">
            {TABS.map(tab => {
                // Marca la pestaña seleccionada.
                const selected = activeTab === tab.id;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        className={`portal-tab${selected ? ' is-active' : ''}`}
                        data-tab={tab.id}
                        role="tab"
                        aria-selected={selected}
                        aria-controls="portal-content"
                        aria-current={selected ? 'page' : undefined}
                        onClick={() => onChange(tab.id)}
                    >
                        {tab.icon}
                        <span>{tab.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}
