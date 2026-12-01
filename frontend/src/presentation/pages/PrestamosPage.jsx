import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { AlertBox, LoadingBlock, Modal, PageHeader, Toolbar } from '../components.jsx';
import { useSession } from '../../infrastructure/session.jsx';
import {
    Badge,
    EmptyState,
    Icon,
    formatMoney,
    formatNumber,
    humanize,
    initials,
    toast
} from '../ui.jsx';
import { useRecordCatalog } from '../../application/recordsApi.js';

// Calcula el monto pagado y el porcentaje de avance del préstamo.
function loanProgress(loan) {
    const principal = Number(loan.montoOriginal) || 0;
    const balance = Number(loan.saldo) || 0;
    const paid = Math.max(0, principal - balance);
    const percent = principal > 0
        ? Math.min(100, Math.round((paid / principal) * 100))
        : 0;
    return { paid, percent };
}

// Celda de tabla con avatar, nombre y código del empleado.
function PersonCell({ name, code }) {
    return (
        <td>
            <div className="cell-person">
                <span className="avatar avatar-sm">{initials(name)}</span>
                <div className="cell-person-text">
                    <strong>{name}</strong>
                    <span>{code}</span>
                </div>
            </div>
        </td>
    );
}

// Componente principal de la pantalla de préstamos.
export default function PrestamosPage() {
    const sessionInfo = useSession();
    const { manage } = sessionInfo;
    const write = typeof sessionInfo.write === 'boolean' ? sessionInfo.write : manage;
    const { periods, currentPeriod, employees, catalogError } = useRecordCatalog();
    const [searchParams, setSearchParams] = useSearchParams();
    // Filtro de empleado leído de la URL.
    const employeeFilter = searchParams.get('loanEmployee') || 'TODOS';

    // Estado de préstamos, solicitudes, decisiones y diálogo de detalle.
    const [loans, setLoans] = useState([]);
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loansError, setLoansError] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [decisions, setDecisions] = useState({});
    const [globalPeriod, setGlobalPeriod] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [detailLoan, setDetailLoan] = useState(null);

    // Deriva los periodos mensuales y el periodo de inicio por defecto.
    const monthlyPeriods = useMemo(() => (periods || [])
        .filter(period => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period.code || '')))
        .sort((a, b) => String(b.code).localeCompare(String(a.code))), [periods]);

    const defaultPeriod = useMemo(() => {
        const current = monthlyPeriods.find(period => currentPeriod && period.code === currentPeriod.code);
        return (current || monthlyPeriods[0])?.code || '';
    }, [monthlyPeriods, currentPeriod]);

    // Periodo elegido para programar las cuotas.
    const selectedPeriod = globalPeriod || defaultPeriod;

    // Carga préstamos y, para administradores, las solicitudes pendientes.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setLoansError(null);

        const empleadoId = employeeFilter === 'TODOS' ? null : Number(employeeFilter);
        // Peticiones a la API para préstamos y solicitudes.
        const jobs = [PayrollApi.listLoans({ empleadoId })];
        if (manage) jobs.push(Api.listLoanRequests());

        Promise.allSettled(jobs).then(results => {
            if (!active) return;

            const loansResult = results[0];
            if (loansResult.status === 'fulfilled') {
                try {
                    setLoans(unwrap(loansResult.value, 'No se pudieron cargar los prestamos.') || []);
                } catch (error) {
                    setLoansError(error.message || 'No se pudieron cargar los prestamos.');
                    setLoans([]);
                }
            } else {
                setLoansError(loansResult.reason?.message || 'No se pudieron cargar los prestamos.');
                setLoans([]);
            }

            if (manage) {
                const requestsResult = results[1];
                if (requestsResult.status === 'fulfilled') {
                    try {
                        const list = unwrap(requestsResult.value, 'No se pudieron cargar las solicitudes.') || [];
                        setRequests(list.filter(item => item.estado === 'PENDIENTE'));
                    } catch (error) {
                        setRequests([]);
                        toast(error.message || 'No se pudieron cargar las solicitudes.', 'warning', 'Préstamos');
                    }
                } else {
                    setRequests([]);
                    toast(
                        requestsResult.reason?.message || 'No se pudieron cargar las solicitudes.',
                        'warning',
                        'Préstamos'
                    );
                }
            } else {
                setRequests([]);
            }

            setLoading(false);
        });

        return () => { active = false; };
    }, [employeeFilter, manage, refreshKey]);

    // Guarda el filtro de empleado en la URL.
    const setFilter = (name, value) => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.set(name, value);
            return next;
        }, { replace: true });
    };

    // Fuerza una nueva carga de préstamos y solicitudes.
    const reload = () => setRefreshKey(value => value + 1);

    // Obtiene la decisión cargada en el formulario de una solicitud.
    const decisionFor = item => decisions[item.id] || {};

    // Actualiza un campo de la decisión de una solicitud.
    const updateDecision = (id, field, value) => {
        setDecisions(previous => ({
            ...previous,
            [id]: { ...(previous[id] || {}), [field]: value }
        }));
    };

    // Aprueba o rechaza una solicitud de préstamo.
    const resolveRequest = async (item, accion) => {
        const decision = decisionFor(item);
        const payload = {
            accion,
            periodoInicio: accion === 'APROBAR' ? (decision.periodoInicio || selectedPeriod || null) : null,
            motivo: accion === 'RECHAZAR' ? (decision.motivo || null) : null
        };

        setBusyId(item.id);
        try {
            // Petición a la API para resolver la solicitud.
            const response = await Api.resolveLoanRequest(item.id, payload);
            const data = response && response.data;

            if (!response.ok || !data || data.success !== true) {
                toast((data && data.message) || 'No se pudo resolver la solicitud.', 'error', 'Préstamos');
                return;
            }

            toast(data.message || 'Solicitud actualizada.', 'success', 'Préstamos');
            setDecisions(previous => {
                const next = { ...previous };
                delete next[item.id];
                return next;
            });
            reload();
        } catch (error) {
            console.warn('[Resolver Prestamo]', error);
            toast('No se pudo resolver la solicitud. Intenta de nuevo.', 'error', 'Préstamos');
        } finally {
            setBusyId(null);
        }
    };

    // Avance y cuotas del préstamo abierto en el diálogo.
    const detail = detailLoan ? loanProgress(detailLoan) : null;
    const installments = detailLoan && Array.isArray(detailLoan.cuotas) ? detailLoan.cuotas : [];

    // Renderiza solicitudes, tabla de préstamos y diálogo de cuotas.
    return (
        <>
            <PageHeader />

            {catalogError && <AlertBox message={catalogError} type="warning" />}

            {manage && requests.length > 0 && (
                <section className="card loan-requests-card" id="loan-requests" aria-labelledby="loan-requests-title">
                    <div className="card-header">
                        <div>
                            <h2 id="loan-requests-title">Solicitudes pendientes</h2>
                            <p>Los empleados envían sus solicitudes desde Mi cuenta. Revisa y decide cuáles se programan.</p>
                        </div>
                        <span className="badge badge-warning">{formatNumber(requests.length)} por revisar</span>
                    </div>
                    <div className="card-body">
                        <div className="toolbar">
                            <label className="field" htmlFor="loan-start-period">
                                <span>Periodo de inicio al aprobar</span>
                                <select
                                    id="loan-start-period"
                                    aria-label="Periodo de inicio para aprobar prestamos"
                                    value={selectedPeriod}
                                    onChange={event => setGlobalPeriod(event.target.value)}
                                >
                                    {monthlyPeriods.length === 0 && <option value="">Sin periodos disponibles</option>}
                                    {monthlyPeriods.map(period => (
                                        <option value={period.code} key={period.code}>{period.code}</option>
                                    ))}
                                </select>
                            </label>
                            <div className="toolbar-spacer" />
                            <span className="toolbar-note">Las cuotas se programan en periodos consecutivos.</span>
                        </div>
                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Empleado</th>
                                        <th className="num">Monto</th>
                                        <th className="num">Cuotas</th>
                                        <th className="num">Cuota</th>
                                        <th>Motivo</th>
                                        <th className="actions">Decisión</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {requests.map(item => {
                                        const decision = decisionFor(item);
                                        const busy = busyId === item.id;
                                        return (
                                            <tr key={item.id}>
                                                <PersonCell name={item.nombreEmpleado} code={item.codigoEmpleado} />
                                                <td className="num money-strong">{formatMoney(item.monto)}</td>
                                                <td className="num">{formatNumber(item.cuotas)}</td>
                                                <td className="num">{formatMoney(item.cuota)}</td>
                                                <td>{item.motivo || <span className="muted">Sin motivo</span>}</td>
                                                <td className="actions">
                                                    <div className="loan-decision">
                                                        <input
                                                            type="text"
                                                            name="periodoInicio"
                                                            id={`loan-period-${item.id}`}
                                                            data-periodo-inicio={item.id}
                                                            maxLength={7}
                                                            aria-label="Periodo de inicio para aprobar prestamos"
                                                            placeholder="YYYY-MM"
                                                            value={decision.periodoInicio ?? selectedPeriod}
                                                            onChange={event => updateDecision(item.id, 'periodoInicio', event.target.value)}
                                                            disabled={!write || busy}
                                                        />
                                                        <input
                                                            type="text"
                                                            name="motivo"
                                                            id={`loan-note-${item.id}`}
                                                            data-reject-note={item.id}
                                                            maxLength={300}
                                                            aria-label="Motivo del rechazo"
                                                            placeholder="Motivo del rechazo"
                                                            value={decision.motivo || ''}
                                                            onChange={event => updateDecision(item.id, 'motivo', event.target.value)}
                                                            disabled={!write || busy}
                                                        />
                                                        {write && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-primary"
                                                                    data-approve-loan={item.id}
                                                                    onClick={() => resolveRequest(item, 'APROBAR')}
                                                                    disabled={busy}
                                                                >
                                                                    Aprobar
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm btn-secondary"
                                                                    data-reject-loan={item.id}
                                                                    onClick={() => resolveRequest(item, 'RECHAZAR')}
                                                                    disabled={busy}
                                                                >
                                                                    Rechazar
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}

            <div className="card">
                <Toolbar>
                    <select
                        id="loan-employee"
                        aria-label="Filtrar prestamos por empleado"
                        value={employeeFilter}
                        onChange={event => setFilter('loanEmployee', event.target.value)}
                    >
                        <option value="TODOS">Todos los empleados</option>
                        {employees.map(employee => (
                            <option value={employee.id} key={employee.id}>
                                {employee.codigo} — {employee.nombre}
                            </option>
                        ))}
                    </select>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">{formatNumber(loans.length)} prestamo(s)</span>
                </Toolbar>

                {loading ? (
                    <LoadingBlock rows={7} />
                ) : loansError ? (
                    <div className="card-body"><AlertBox message={loansError} /></div>
                ) : loans.length === 0 ? (
                    <EmptyState
                        iconName="creditCard"
                        title="Sin prestamos registrados"
                        message="Los prestamos y sus cuotas se administran en la base de datos; aqui puedes consultar su avance."
                    />
                ) : (
                    <div className="table-wrap">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    <th className="num">Monto original</th>
                                    <th className="num">Saldo</th>
                                    <th className="num">Cuota</th>
                                    <th>Avance</th>
                                    <th>Inicio</th>
                                    <th>Estado</th>
                                    <th className="actions">Detalle</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loans.map(loan => {
                                    const { percent } = loanProgress(loan);
                                    const quotaCount = loan.cuotas ? loan.cuotas.length : 0;
                                    return (
                                        <tr key={loan.id}>
                                            <PersonCell name={loan.nombreEmpleado} code={loan.codigoEmpleado} />
                                            <td className="num">{formatMoney(loan.montoOriginal)}</td>
                                            <td className="num money-strong">{formatMoney(loan.saldo)}</td>
                                            <td className="num">{formatMoney(loan.deduccionMensual)}</td>
                                            <td>
                                                <div className="loan-progress">
                                                    <div className="loan-progress-bar">
                                                        <span style={{ width: `${percent}%` }} />
                                                    </div>
                                                    <small>
                                                        {percent}% pagado · {formatNumber(quotaCount)} cuota(s)
                                                    </small>
                                                </div>
                                            </td>
                                            <td className="mono">{loan.periodoInicio || '—'}</td>
                                            <td><Badge value={loan.estado} /></td>
                                            <td className="actions">
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-secondary"
                                                    data-loan={loan.id}
                                                    onClick={() => setDetailLoan(loan)}
                                                >
                                                    <Icon name="eye" size={14} /> Ver cuotas
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <Modal
                open={Boolean(detailLoan)}
                title={detailLoan ? `Prestamo de ${detailLoan.nombreEmpleado}` : ''}
                subtitle={detailLoan ? `${detailLoan.codigoEmpleado} · ${humanize(detailLoan.estado)}` : ''}
                onClose={() => setDetailLoan(null)}
                size="modal-lg"
                footer={(
                    <button type="button" className="btn btn-secondary" onClick={() => setDetailLoan(null)}>
                        Cerrar
                    </button>
                )}
            >
                {detailLoan && (
                    <>
                        <div className="detail-list">
                            <div className="detail-item"><span>Monto original</span><strong>{formatMoney(detailLoan.montoOriginal)}</strong></div>
                            <div className="detail-item"><span>Saldo pendiente</span><strong>{formatMoney(detailLoan.saldo)}</strong></div>
                            <div className="detail-item"><span>Cuota periodica</span><strong>{formatMoney(detailLoan.deduccionMensual)}</strong></div>
                            <div className="detail-item"><span>Periodo de inicio</span><strong>{detailLoan.periodoInicio || '—'}</strong></div>
                            <div className="detail-item"><span>Pagado</span><strong>{formatMoney(detail.paid)}</strong></div>
                            <div className="detail-item"><span>Avance</span><strong>{detail.percent}%</strong></div>
                        </div>

                        <div className="loan-progress mt-2">
                            <div className="loan-progress-bar"><span style={{ width: `${detail.percent}%` }} /></div>
                            <small>{detail.percent}% del prestamo pagado</small>
                        </div>

                        <div className="section-title mt-3">
                            <h2>Cuotas programadas</h2>
                            <span className="toolbar-note">{formatNumber(installments.length)}</span>
                        </div>

                        {installments.length > 0 ? (
                            <div className="table-wrap">
                                <table className="table">
                                    <thead>
                                        <tr>
                                            <th>Periodo</th>
                                            <th className="num">Cuota #</th>
                                            <th className="num">Monto</th>
                                            <th>Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {installments.map((item, index) => (
                                            <tr key={`${item.periodo || 'cuota'}-${index}`}>
                                                <td className="mono">{item.periodo || '—'}</td>
                                                <td className="num">{formatNumber(item.numero)}</td>
                                                <td className="num">{formatMoney(item.monto)}</td>
                                                <td><Badge value={item.estado} /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : <p className="muted">No hay cuotas programadas.</p>}
                    </>
                )}
            </Modal>
        </>
    );
}
