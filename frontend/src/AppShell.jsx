import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from './api.js';
import { BOTTOM_NAV, NAV, routeLabel, routePath, routeSubtitle } from './navigation.js';
import { findCurrentPeriod } from './periods.js';
import { useSession } from './session.jsx';
import { Badge, Icon, initials } from './ui.jsx';

const SIDEBAR_STATE_KEY = 'nomina.sidebar.collapsed';

function currentRoute(pathname) {
    const segment = pathname.replace(/^\/+/, '').split('/')[0];
    return segment || 'dashboard';
}

function CommandPalette({ open, onClose }) {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (open) setQuery('');
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        document.body.classList.add('has-modal');
        return () => document.body.classList.remove('has-modal');
    }, [open]);

    if (!open) return null;

    const items = NAV.flatMap(group => group.items).filter(item =>
        item.label.toLowerCase().includes(query.trim().toLowerCase())
    );

    const select = route => {
        onClose();
        navigate(routePath(route));
    };

    return (
        <div className="modal-overlay is-open" role="presentation" onMouseDown={onClose}>
            <div
                className="modal modal-sm"
                role="dialog"
                aria-modal="true"
                aria-label="Buscar sección"
                onMouseDown={event => event.stopPropagation()}
            >
                <div className="modal-header">
                    <div>
                        <h2>Buscar sección</h2>
                        <p className="modal-subtitle">Escribe para filtrar las pantallas del sistema.</p>
                    </div>
                    <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar buscador">
                        <Icon name="x" size={18} />
                    </button>
                </div>
                <div className="modal-body">
                    <div className="command-search-wrap">
                        <Icon name="search" size={18} />
                        <input
                            autoFocus
                            type="search"
                            value={query}
                            onChange={event => setQuery(event.target.value)}
                            placeholder="Buscar sección..."
                            aria-label="Buscar sección"
                        />
                    </div>
                    <div className="command-list" role="listbox" aria-label="Secciones disponibles">
                        {items.map(item => (
                            <button
                                key={item.route}
                                type="button"
                                className="command-option"
                                onClick={() => select(item.route)}
                            >
                                <span className="command-icon"><Icon name={item.icon} size={17} /></span>
                                <span className="command-text">
                                    <strong>{item.label}</strong>
                                    <span>{routeSubtitle(item.route)}</span>
                                </span>
                                <span className="command-arrow"><Icon name="chevronRight" size={16} /></span>
                            </button>
                        ))}
                        {items.length === 0 && (
                            <p className="muted">No hay secciones que coincidan.</p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function AppShell() {
    const { session, profiles, manage, logout } = useSession();
    const location = useLocation();
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_STATE_KEY) === '1');
    const [mobileOpen, setMobileOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [periods, setPeriods] = useState([]);
    const [selectedPeriod, setSelectedPeriod] = useState(null);
    const [employees, setEmployees] = useState([]);
    const [concepts, setConcepts] = useState([]);

    const activeRoute = currentRoute(location.pathname);
    const name = (session && session.Name) || 'Usuario';
    const roles = profiles.length > 0
        ? profiles.map(profile => profile.charAt(0).toUpperCase() + profile.slice(1)).join(', ')
        : 'Sin perfil';

    useEffect(() => {
        let active = true;

        Api.listPeriods().then(response => {
            if (!active) return;
            try {
                const rows = unwrap(response, 'No se pudieron cargar los periodos.') || [];
                setPeriods(rows);
                setSelectedPeriod(previous => {
                    if (previous && rows.some(period => period.code === previous.code)) {
                        return rows.find(period => period.code === previous.code) || previous;
                    }
                    return findCurrentPeriod(rows);
                });
            } catch (error) {
                console.warn('[Periodos]', error.message);
            }
        }).catch(error => {
            console.warn('[Periodos]', error.message);
        });

        return () => { active = false; };
    }, []);

    useEffect(() => {
        let active = true;
        Promise.all([
            PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 }),
            Api.listConcepts({ active: true })
        ]).then(([employeesResponse, conceptsResponse]) => {
            if (!active) return;
            try {
                setEmployees(unwrap(employeesResponse, 'No se pudieron cargar los empleados.') || []);
            } catch (error) {
                console.warn('[Empleados]', error.message);
            }
            try {
                setConcepts(unwrap(conceptsResponse, 'No se pudieron cargar los conceptos.') || []);
            } catch (error) {
                console.warn('[Conceptos]', error.message);
            }
        }).catch(error => {
            console.warn('[Catálogos]', error.message);
        });

        return () => { active = false; };
    }, []);

    useEffect(() => {
        document.title = `${routeLabel(activeRoute)} · Sistema de Nómina`;
        setMobileOpen(false);
    }, [activeRoute]);

    useEffect(() => {
        const onKeyDown = event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setPaletteOpen(true);
            }
            if (event.key === 'Escape') setPaletteOpen(false);
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const toggleCollapsed = () => {
        setCollapsed(previous => {
            const next = !previous;
            localStorage.setItem(SIDEBAR_STATE_KEY, next ? '1' : '0');
            return next;
        });
    };

    const reloadPeriods = async () => {
        const rows = unwrap(await Api.listPeriods(), 'No se pudieron actualizar los periodos.') || [];
        setPeriods(rows);
        setSelectedPeriod(previous => {
            if (previous && rows.some(period => period.code === previous.code)) {
                return rows.find(period => period.code === previous.code) || previous;
            }
            return findCurrentPeriod(rows);
        });
        return rows;
    };

    const reloadEmployees = async () => {
        const rows = unwrap(
            await PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 }),
            'No se pudieron actualizar los empleados.'
        ) || [];
        setEmployees(rows);
        return rows;
    };

    const reloadConcepts = async () => {
        const rows = unwrap(
            await Api.listConcepts({ active: true }),
            'No se pudieron actualizar los conceptos.'
        ) || [];
        setConcepts(rows);
        return rows;
    };

    const outletContext = useMemo(() => ({
        periods,
        selectedPeriod,
        currentPeriod: selectedPeriod,
        setSelectedPeriod,
        reloadPeriods,
        employees,
        concepts,
        reloadEmployees,
        reloadConcepts
    }), [periods, selectedPeriod, employees, concepts]);

    return (
        <div className={`app-shell ${collapsed ? 'is-collapsed' : ''}`}>
            <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`} id="sidebar" aria-label="Navegación principal">
                <div className="sidebar-head">
                    <Link className="sidebar-brand" to="/">
                        <span className="brand-mark">N</span>
                        <span className="sidebar-brand-text">
                            <strong>Sistema de Nómina</strong>
                            <span>Gestión de personal</span>
                        </span>
                    </Link>
                    <div className="sidebar-head-actions">
                        <button
                            type="button"
                            className="sidebar-toggle"
                            onClick={toggleCollapsed}
                            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
                            aria-expanded={!collapsed}
                            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
                        >
                            <Icon name="chevronLeft" size={18} />
                        </button>
                        <button
                            type="button"
                            className="sidebar-close"
                            onClick={() => setMobileOpen(false)}
                            aria-label="Cerrar menú"
                        >
                            <Icon name="x" size={18} />
                        </button>
                    </div>
                </div>

                <nav className="sidebar-nav" id="sidebar-nav">
                    {NAV.map(group => (
                        <div className="nav-group" key={group.label}>
                            <div className="nav-group-label">{group.label}</div>
                            {group.items.map(item => {
                                const active = item.route === activeRoute;
                                return (
                                    <Link
                                        key={item.route}
                                        className={`nav-item ${active ? 'is-active' : ''}`}
                                        to={routePath(item.route)}
                                        title={item.label}
                                        aria-label={item.label}
                                        aria-current={active ? 'page' : undefined}
                                    >
                                        <Icon name={item.icon} size={18} className="nav-icon" />
                                        <span>{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </nav>

                <div className="sidebar-footer">
                    <div className="sidebar-user">
                        <span className="avatar">{initials(name)}</span>
                        <span className="sidebar-user-text">
                            <strong>{name}</strong>
                            <span>{roles}</span>
                        </span>
                        <button
                            type="button"
                            className="sidebar-logout"
                            onClick={logout}
                            aria-label="Cerrar sesión"
                            title="Cerrar sesión"
                        >
                            <Icon name="logout" size={17} />
                        </button>
                    </div>
                </div>
            </aside>

            <button
                type="button"
                className={`sidebar-overlay ${mobileOpen ? 'is-open' : ''}`}
                aria-label="Cerrar menú"
                onClick={() => setMobileOpen(false)}
            />

            <div className="app-main">
                <header className="topbar">
                    <button
                        type="button"
                        className="btn-icon topbar-hamburger"
                        onClick={() => setMobileOpen(true)}
                        aria-label="Abrir menú"
                        aria-expanded={mobileOpen}
                    >
                        <Icon name="menu" size={20} />
                    </button>

                    <div className="topbar-heading">
                        <h1>{routeLabel(activeRoute)}</h1>
                        <p>{routeSubtitle(activeRoute)}</p>
                    </div>

                    <div className="topbar-actions">
                        <button
                            type="button"
                            className="btn-icon btn-command"
                            onClick={() => setPaletteOpen(true)}
                            aria-label="Buscar sección o acción"
                            aria-keyshortcuts="Control+K Meta+K"
                            title="Buscar (Ctrl+K)"
                        >
                            <Icon name="search" size={18} />
                        </button>
                        <span
                            className="readonly-chip"
                            hidden={manage}
                            title="Tu perfil solo permite consultas."
                        >
                            Modo consulta
                        </span>
                        {selectedPeriod && (
                            <span className="topbar-chip" id="topbar-period">
                                <Icon name="calendar" size={13} />
                                <span>{selectedPeriod.code}</span>
                                <Badge value={selectedPeriod.status} />
                            </span>
                        )}
                    </div>
                </header>

                <main className="content" id="main-content" tabIndex="-1">
                    <Outlet context={outletContext} />
                </main>
            </div>

            <nav className="bottom-nav" aria-label="Navegación rápida">
                {BOTTOM_NAV.map(item => {
                    const active = item.route === activeRoute;
                    return (
                        <Link
                            key={item.route}
                            className={`bottom-nav-item ${active ? 'is-active' : ''}`}
                            to={routePath(item.route)}
                            aria-current={active ? 'page' : undefined}
                        >
                            <Icon name={item.icon} size={20} />
                            <span>{item.label}</span>
                        </Link>
                    );
                })}
                <button
                    type="button"
                    className="bottom-nav-item"
                    onClick={() => setMobileOpen(true)}
                    aria-label="Ver más secciones"
                >
                    <Icon name="menu" size={20} />
                    <span>Más</span>
                </button>
            </nav>

            <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        </div>
    );
}
