import { useCallback, useEffect, useRef, useState } from 'react';
import { Api, initCsrfToken, setSessionErrorHandler } from '../../infrastructure/api.js';
import { useSession } from '../../infrastructure/session.jsx';
import { formatDate, toast } from '../ui.jsx';
import LoansPanel from '../portal/LoansPanel.jsx';
import MovementsPanel from '../portal/MovementsPanel.jsx';
import PortalTabs from '../portal/PortalTabs.jsx';
import ReceiptsPanel from '../portal/ReceiptsPanel.jsx';
import SummaryPanel from '../portal/SummaryPanel.jsx';

// Muestra los errores de sesión como avisos del portal.
setSessionErrorHandler(message => toast(message, 'error', 'Sesión'));

// Componente principal del portal del empleado.
export default function EmployeePortalPage() {
    const { logout } = useSession();
    const [account, setAccount] = useState(null);
    const [activeTab, setActiveTab] = useState('resumen');
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [downloadingPeriod, setDownloadingPeriod] = useState(null);
    const [loggingOut, setLoggingOut] = useState(false);
    const initialized = useRef(false);

   
    const loadAccount = useCallback(async ({ silent = false } = {}) => {
        if (!silent) setLoading(true);

        try {
            // Petición a la API para obtener la cuenta del empleado.
            const response = await Api.getPortalAccount();
            const responseData = response && response.data;
            if (!response || !response.ok || !responseData || responseData.success !== true) {
                setError(
                    (responseData && responseData.message)
                        || 'Verifica tu conexión e inténtalo de nuevo.'
                );
                return false;
            }

            setAccount(responseData.data);
            setError(null);
            return true;
        } catch (requestError) {
            console.warn('[Portal Cuenta]', requestError);
            setError('Verifica tu conexión e inténtalo de nuevo.');
            return false;
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    // Aplica y limpia las clases de estilo del portal.
    useEffect(() => {
        document.body.classList.add('portal-body');
        // Reserva el hueco de la barra vertical para que el ancho no cambie
        // al pasar entre pestañas con distinta altura de contenido.
        document.documentElement.classList.add('portal-view');
        return () => {
            document.body.classList.remove('portal-body');
            document.documentElement.classList.remove('portal-view');
        };
    }, []);

    // Inicializa el token CSRF y carga la cuenta una sola vez.
    useEffect(() => {
        if (initialized.current) return;
        initialized.current = true;

        (async () => {
            await initCsrfToken();
            await loadAccount();
        })();
    }, [loadAccount]);

    // Vuelve arriba al cambiar de pestaña.
    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }, [activeTab]);

    // Actualiza los datos de la cuenta sin mostrar carga completa.
    const handleRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            const updated = await loadAccount({ silent: true });
            if (updated) toast('Datos actualizados.', 'success');
        } finally {
            setRefreshing(false);
        }
    }, [loadAccount]);

    // Descarga el recibo de nómina de un periodo.
    const handleDownload = useCallback(async period => {
        if (!account) return;

        setDownloadingPeriod(period);
        toast('Preparando tu recibo...', 'info');
        try {
            // Petición a la API para descargar el recibo.
            const result = await Api.downloadReceipt({
                periodo: period,
                empleadoId: account.empleado.id
            });
            if (!result || !result.ok) {
                toast((result && result.message) || 'No se pudo descargar el recibo.', 'error');
                return;
            }
            toast('Recibo descargado correctamente.', 'success');
        } finally {
            setDownloadingPeriod(null);
        }
    }, [account]);

    // Recarga la cuenta y abre Préstamos tras enviar una solicitud.
    const handleLoanSubmitted = useCallback(async () => {
        const updated = await loadAccount({ silent: true });
        if (updated) setActiveTab('prestamos');
    }, [loadAccount]);

    // Cierra la sesión del portal.
    const handleLogout = useCallback(async () => {
        setLoggingOut(true);
        try {
            await logout();
        } finally {
            setLoggingOut(false);
        }
    }, [logout]);

    // Nombre del empleado para el encabezado.
    const employeeName = (account && account.empleado && account.empleado.nombre) || '';

    // Renderiza encabezado, paneles de la cuenta y pestañas de navegación.
    return (
        <div className="portal-app">
            <header className="portal-header">
                <div className="portal-brand">
                    <span>
                        <strong>{employeeName ? `Bienvenido, ${employeeName}` : 'Bienvenido'}</strong>
                    </span>
                </div>
                <button
                    type="button"
                    className="portal-icon-btn"
                    id="portal-logout"
                    aria-label="Cerrar sesión"
                    title="Cerrar sesión"
                    disabled={loggingOut}
                    onClick={handleLogout}
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                </button>
            </header>

            <main id="portal-content" className="portal-content" tabIndex={-1}>
                {loading ? (
                    <div className="portal-loading" id="portal-loading">
                        <span className="portal-spinner" aria-hidden="true" />
                        <p>Cargando tu información...</p>
                    </div>
                ) : error ? (
                    <div className="portal-card portal-error">
                        <span className="portal-label">No se pudo cargar tu cuenta</span>
                        <p>{error}</p>
                        <button
                            type="button"
                            className="portal-primary-btn"
                            data-refresh
                            onClick={() => loadAccount()}
                        >
                            Reintentar
                        </button>
                    </div>
                ) : account ? (
                    <>
                        <SummaryPanel
                            data={account}
                            active={activeTab === 'resumen'}
                            onRefresh={handleRefresh}
                            refreshing={refreshing}
                            onDownload={handleDownload}
                            downloadingPeriod={downloadingPeriod}
                        />
                        <ReceiptsPanel
                            data={account}
                            active={activeTab === 'recibos'}
                            onDownload={handleDownload}
                            downloadingPeriod={downloadingPeriod}
                        />
                        <MovementsPanel
                            data={account}
                            active={activeTab === 'movimientos'}
                        />
                        <LoansPanel
                            data={account}
                            active={activeTab === 'prestamos'}
                            onSubmitted={handleLoanSubmitted}
                        />
                        <p className="portal-updated">Actualizado {formatDate(account.generadoEn.slice(0, 10))}</p>
                    </>
                ) : null}
            </main>

            <PortalTabs activeTab={activeTab} onChange={setActiveTab} />
        </div>
    );
}
