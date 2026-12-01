// Panel principal con métricas, flujo de nómina y aprobaciones pendientes.
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, settleValue, unwrap } from '../infrastructure/api.js';
import { Field, Modal } from './components.jsx';
import { routePath } from '../app/navigation.js';
import { periodLabel, todayISO } from '../infrastructure/periods.js';
import { useSession } from '../infrastructure/session.jsx';
import {
    Badge,
    EmptyState,
    Icon,
    SkeletonBlock,
    formatDate,
    formatMoney,
    formatNumber,
    toast
} from './ui.jsx';

// Construye los pasos del flujo de cierre de nómina.
function buildFlowSteps({ periods, employees, status, pendingTotal, canClose }) {
    const hasPeriods = periods.length > 0;
    const hasEmployees = employees.length > 0;
    const calculada = Boolean(status && status.calculada);
    const cerrada = Boolean(status && status.estado === 'CERRADA');

    return [
        {
            label: 'Periodo',
            hint: hasPeriods
                ? `${periods.length} periodo(s) configurado(s)`
                : 'Configura un periodo para comenzar',
            route: 'prenomina',
            done: hasPeriods,
            blocked: false
        },
        {
            label: 'Salarios',
            hint: hasEmployees
                ? `${employees.length} empleado(s) activo(s)`
                : 'Registra personal con salario base',
            route: 'empleados',
            done: hasEmployees,
            blocked: !hasPeriods
        },
        {
            label: 'Prenómina',
            hint: calculada ? 'Cálculo listo para revisar' : 'Calcula percepciones y deducciones',
            route: 'prenomina',
            done: calculada,
            blocked: !hasEmployees
        },
        {
            label: 'Aprobación',
            hint: pendingTotal > 0
                ? `${pendingTotal} registro(s) pendiente(s)`
                : 'Sin aprobaciones pendientes',
            route: 'bonos',
            done: pendingTotal === 0,
            blocked: !calculada
        },
        {
            label: 'Cierre',
            hint: cerrada
                ? 'Nómina cerrada'
                : (!canClose
                    ? 'Requiere perfil administrador'
                    : (calculada ? 'Lista para cerrar' : 'Cierra la prenómina primero')),
            route: 'nomina',
            done: cerrada,
            blocked: !calculada || !canClose
        }
    ];
}

// Muestra el avance del flujo de nómina.
function FlowStepper({ steps }) {
    // Cuenta los pasos terminados y localiza el actual.
    const completed = steps.filter(step => step.done).length;
    const currentIndex = steps.findIndex(step => !step.done);

    // Renderiza los pasos como enlaces o elementos bloqueados.
    return (
        <section className="card flow-card" aria-labelledby="flow-title">
            <div className="card-header">
                <div>
                    <h2 id="flow-title">Flujo de nómina</h2>
                    <p>Sigue los pasos para cerrar el periodo sin omitir la revisión.</p>
                </div>
                <span className="flow-progress">{completed} de {steps.length} pasos</span>
            </div>
            <div className="card-body">
                <ol className="stepper">
                    {steps.map((step, index) => {
                        const current = index === currentIndex;
                        const stepState = step.done
                            ? 'done'
                            : (step.blocked ? 'blocked' : (current ? 'current' : 'pending'));
                        const content = (
                            <>
                                <span className="stepper-marker" aria-hidden="true">
                                    {step.done ? <Icon name="check" size={14} /> : index + 1}
                                </span>
                                <span className="stepper-text">
                                    <span className="stepper-title">{step.label}</span>
                                    <span className="stepper-hint">{step.hint}</span>
                                </span>
                            </>
                        );

                        return (
                            <li className={`stepper-item is-${stepState}`} key={step.label}>
                                {step.blocked ? (
                                    <span className="stepper-link" aria-disabled="true" title={step.hint}>
                                        {content}
                                    </span>
                                ) : (
                                    <Link
                                        className="stepper-link"
                                        to={routePath(step.route)}
                                        aria-current={current ? 'step' : undefined}
                                    >
                                        {content}
                                    </Link>
                                )}
                            </li>
                        );
                    })}
                </ol>
            </div>
        </section>
    );
}

// Página de resumen y gestiones rápidas del periodo.
export default function DashboardPage() {
    const { manage, canClose } = useSession();
    const { periods, selectedPeriod, setSelectedPeriod, reloadPeriods } = useOutletContext();
    // Datos y estados de carga del panel.
    const [employees, setEmployees] = useState([]);
    const [bonuses, setBonuses] = useState([]);
    const [overtime, setOvertime] = useState([]);
    const [timeEntries, setTimeEntries] = useState([]);
    const [status, setStatus] = useState(null);
    const [statusError, setStatusError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [busy, setBusy] = useState('');
    // Estado del diálogo para crear periodos.
    const [periodDialogOpen, setPeriodDialogOpen] = useState(false);
    const [periodForm, setPeriodForm] = useState({
        periodo: '',
        fechaInicio: todayISO(),
        fechaFin: '',
        fechaPago: ''
    });
    const [periodErrors, setPeriodErrors] = useState({});

    // Carga empleados, bonos, horas extra y registros de tiempo al montar.
    useEffect(() => {
        let active = true;
        setLoading(true);

        Promise.allSettled([
            PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 }),
            PayrollApi.listBonuses({}),
            PayrollApi.listOvertime({}),
            Api.listTimeEntries({ estado: 'PENDIENTE' })
        ]).then(results => {
            if (!active) return;
            setEmployees(settleValue(results[0], []));
            setBonuses(settleValue(results[1], []));
            setOvertime(settleValue(results[2], []));
            setTimeEntries(settleValue(results[3], []));
            setLoading(false);
        });

        return () => { active = false; };
    }, [refreshKey]);

    // Consulta el estado de nómina del periodo seleccionado.
    useEffect(() => {
        if (!selectedPeriod || !['CALCULADO', 'CERRADO'].includes(selectedPeriod.status)) {
            setStatus(null);
            setStatusError(null);
            return undefined;
        }

        let active = true;
        setStatus(null);
        setStatusError(null);

        PayrollApi.getNominalStatus({ periodo: selectedPeriod.code })
            .then(response => {
                if (!active) return;
                try {
                    setStatus(unwrap(response, 'No se pudo consultar el estado de la nómina.'));
                } catch (error) {
                    setStatusError(error.message);
                }
            })
            .catch(error => {
                if (active) setStatusError(error.message);
            });

        return () => { active = false; };
    }, [selectedPeriod]);

    // Calcula pendientes, totales y datos derivados de la vista.
    const pendingBonuses = bonuses.filter(item => item.estado === 'PENDIENTE');
    const pendingOvertime = overtime.filter(item => item.estado === 'PENDIENTE');
    const pendingTime = timeEntries.filter(item => item.status === 'PENDIENTE');
    const pendingTotal = pendingBonuses.length + pendingOvertime.length + pendingTime.length;
    const totals = status && status.totales ? status.totales : null;

    // Memoiza los pasos del flujo según el estado actual.
    const flowSteps = useMemo(() => buildFlowSteps({
        periods,
        employees,
        status,
        pendingTotal,
        canClose
    }), [periods, employees, status, pendingTotal, canClose]);

    // Memoiza la lista de aprobaciones recientes.
    const activity = useMemo(() => [
        ...pendingBonuses.map(item => ({
            kind: 'bonus',
            id: item.id,
            iconName: 'banknote',
            tone: 'tone-bonus',
            title: `Bono · ${item.nombreEmpleado}`,
            meta: `${item.periodo} · ${item.concepto}`,
            amount: formatMoney(item.monto)
        })),
        ...pendingOvertime.map(item => ({
            kind: 'overtime',
            id: item.id,
            iconName: 'clock',
            tone: 'tone-overtime',
            title: `Horas extra · ${item.nombreEmpleado}`,
            meta: `${item.periodo} · ${formatDate(item.fecha)} · ${formatNumber(item.horas)} h`,
            amount: formatMoney(item.importe)
        })),
        ...pendingTime.map(item => ({
            kind: 'time',
            id: item.id,
            iconName: 'calendar',
            tone: '',
            title: `Tiempo · ${item.employeeName}`,
            meta: `${formatDate(item.workDate)} · ${formatNumber(item.hours)} h`,
            amount: formatMoney(item.amount)
        }))
    ].slice(0, 6), [pendingBonuses, pendingOvertime, pendingTime]);

    // Aprueba un registro pendiente según su tipo.
    const approveRecord = async (kind, id) => {
        setBusy(`${kind}-${id}`);
        try {
            if (kind === 'bonus') {
                unwrap(await PayrollApi.approveBonus(id), 'No se pudo aprobar el bono.');
            } else if (kind === 'overtime') {
                unwrap(await PayrollApi.approveOvertime(id), 'No se pudieron aprobar las horas extra.');
            } else if (kind === 'time') {
                unwrap(await PayrollApi.approveTimeEntry(id), 'No se pudo aprobar el registro de tiempo.');
            } else {
                throw new Error('Tipo de registro desconocido.');
            }

            toast('Registro aprobado. Se incluirá en el próximo cálculo.', 'success');
            setRefreshKey(value => value + 1);
        } catch (error) {
            toast(error.message || 'No se pudo aprobar el registro.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Descarga el reporte PDF del periodo elegido.
    const downloadReport = async () => {
        if (!selectedPeriod) {
            toast('Selecciona un periodo para generar el reporte.', 'warning');
            return;
        }

        setBusy('report');
        try {
            const result = await Api.downloadPayrollReport({ periodo: selectedPeriod.code });
            if (!result.ok) {
                throw new Error(result.message || 'No se pudo generar el reporte.');
            }
            toast(`Reporte de ${selectedPeriod.code} descargado.`, 'success');
        } catch (error) {
            toast(error.message || 'No se pudo generar el reporte.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Cambia el periodo seleccionado en el panel.
    const changePeriod = async code => {
        const period = periods.find(item => item.code === code);
        if (!period) return;
        setSelectedPeriod(period);
    };

    // Abre el formulario de creación de periodo.
    const openPeriodDialog = () => {
        setPeriodErrors({});
        setPeriodForm({
            periodo: '',
            fechaInicio: todayISO(),
            fechaFin: '',
            fechaPago: ''
        });
        setPeriodDialogOpen(true);
    };

    // Valida y crea un nuevo periodo.
    const createPeriod = async event => {
        event.preventDefault();
        const errors = {};

        if (!/^\d{4}-\d{2}$/.test(periodForm.periodo)) {
            errors.periodo = 'Usa el formato AAAA-MM, por ejemplo 2027-03.';
        }
        if (!periodForm.fechaInicio) errors.fechaInicio = 'Indica la fecha de inicio.';
        if (!periodForm.fechaFin) errors.fechaFin = 'Indica la fecha de fin.';
        if (periodForm.fechaInicio && periodForm.fechaFin && periodForm.fechaFin < periodForm.fechaInicio) {
            errors.fechaFin = 'La fecha de fin debe ser posterior al inicio.';
        }

        setPeriodErrors(errors);
        if (Object.keys(errors).length > 0) return;

        setBusy('period');
        try {
            unwrap(
                await Api.createPeriod({
                    periodo: periodForm.periodo,
                    fechaInicio: periodForm.fechaInicio,
                    fechaFin: periodForm.fechaFin,
                    fechaPago: periodForm.fechaPago || null
                }),
                'No se pudo crear el periodo.'
            );
            toast(`Periodo ${periodForm.periodo} creado correctamente.`, 'success');
            await reloadPeriods();
            setPeriodDialogOpen(false);
        } catch (error) {
            toast(error.message || 'No se pudo crear el periodo.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Muestra un esqueleto mientras cargan los datos.
    if (loading) {
        return <SkeletonBlock rows={7} />;
    }

    // Renderiza el panel completo con sus tarjetas y diálogos.
    return (
        <>
            {manage && (
                <div className="dashboard-actions">
                    <button type="button" className="btn btn-secondary" onClick={openPeriodDialog}>
                        <Icon name="plus" size={16} /> Crear periodo
                    </button>
                    <Link className="btn btn-primary" to={routePath('bonos')}>
                        <Icon name="plus" size={16} /> Registrar bono
                    </Link>
                </div>
            )}

            <div className="stats-grid">
                <div className="stat-card">
                    <span className="stat-icon"><Icon name="users" size={20} /></span>
                    <div className="stat-text">
                        <div className="stat-label">Empleados activos</div>
                        <div className="stat-value">{formatNumber(employees.length)}</div>
                        <div className="stat-meta">Personal disponible para nómina</div>
                    </div>
                </div>
                <div className="stat-card">
                    <span className="stat-icon tone-info"><Icon name="calendar" size={20} /></span>
                    <div className="stat-text">
                        <div className="stat-label">Periodo en curso</div>
                        <div className="stat-value">{selectedPeriod ? selectedPeriod.code : '—'}</div>
                        <div className="stat-meta">
                            {selectedPeriod
                                ? `${formatDate(selectedPeriod.startDate)} al ${formatDate(selectedPeriod.endDate)}`
                                : 'Sin periodos registrados'}
                        </div>
                    </div>
                </div>
                <div className="stat-card">
                    <span className={`stat-icon ${pendingTotal > 0 ? 'tone-warning' : 'tone-success'}`}>
                        <Icon name="alert" size={20} />
                    </span>
                    <div className="stat-text">
                        <div className="stat-label">Aprobaciones pendientes</div>
                        <div className="stat-value">{formatNumber(pendingTotal)}</div>
                        <div className="stat-meta">Bonos, horas extra y tiempo</div>
                    </div>
                </div>
                <div className="stat-card">
                    <span className="stat-icon tone-success"><Icon name="banknote" size={20} /></span>
                    <div className="stat-text">
                        <div className="stat-label">Neto del periodo</div>
                        <div className="stat-value">{totals ? formatMoney(totals.neto) : '—'}</div>
                        <div className="stat-meta">
                            {selectedPeriod ? `Periodo ${selectedPeriod.code}` : 'Sin prenómina calculada'}
                        </div>
                    </div>
                </div>
            </div>

            <FlowStepper steps={flowSteps} />

            <div className="grid-2">
                <div className="stack">
                    {selectedPeriod ? (
                        <div className="period-spotlight">
                            <div className="period-spotlight-top">
                                <div className="period-spotlight-select">
                                    <label className="eyebrow" htmlFor="dashboard-period">Periodo del panel</label>
                                    <select
                                        id="dashboard-period"
                                        aria-label="Periodo del panel"
                                        value={selectedPeriod.code}
                                        onChange={event => changePeriod(event.target.value)}
                                    >
                                        {periods.map(period => (
                                            <option value={period.code} key={period.code}>
                                                {periodLabel(period)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <Badge value={selectedPeriod.status} />
                            </div>
                            <p className="period-dates">
                                {formatDate(selectedPeriod.startDate)} al {formatDate(selectedPeriod.endDate)}
                                {' · '}Pago {formatDate(selectedPeriod.paymentDate)}
                            </p>

                            {totals ? (
                                <div className="period-metric">
                                    <div>
                                        <span>Percepciones</span>
                                        <strong>{formatMoney(totals.percepciones)}</strong>
                                    </div>
                                    <div>
                                        <span>Deducciones</span>
                                        <strong>{formatMoney(totals.deducciones)}</strong>
                                    </div>
                                    <div>
                                        <span>Neto</span>
                                        <strong>{formatMoney(totals.neto)}</strong>
                                    </div>
                                </div>
                            ) : (
                                <p className="period-dates">
                                    {statusError
                                        ? 'No se pudo consultar el estado de la nómina de este periodo.'
                                        : 'Este periodo aún no tiene una prenómina calculada.'}
                                </p>
                            )}

                            <div className="period-spotlight-actions">
                                <Link className="btn btn-secondary btn-sm" to={routePath('prenomina')}>
                                    <Icon name="calculator" size={15} /> Ver prenómina
                                </Link>
                                {totals && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={downloadReport}
                                        disabled={busy === 'report'}
                                    >
                                        <Icon name="download" size={15} />
                                        {busy === 'report' ? 'Generando...' : 'Reporte PDF'}
                                    </button>
                                )}
                                {canClose && status && status.calculada && status.estado !== 'CERRADA' && (
                                    <Link className="btn btn-secondary btn-sm" to={routePath('nomina')}>
                                        <Icon name="checkCircle" size={15} /> Cerrar nómina
                                    </Link>
                                )}
                            </div>
                        </div>
                    ) : (
                        <EmptyState
                            iconName="calendar"
                            title="Sin periodos de nómina"
                            message={manage
                                ? 'Crea el primer periodo para poder calcular la prenómina.'
                                : 'No hay periodos registrados en el sistema.'}
                            action={manage
                                ? '<a class="btn btn-primary" href="/prenomina">Crear periodo</a>'
                                : ''}
                        />
                    )}
                </div>

                <div className="stack">
                    <div className="card">
                        <div className="card-header">
                            <div>
                                <h2>Aprobaciones pendientes</h2>
                                <p>Registros que alimentan la próxima nómina.</p>
                            </div>
                            <Badge value={String(pendingTotal)} tone={pendingTotal > 0 ? 'warning' : 'success'} />
                        </div>
                        {activity.length > 0 ? (
                            <ul className="activity-list">
                                {activity.map(item => (
                                    <li className="activity-item" key={`${item.kind}-${item.id}`}>
                                        <span className={`activity-icon ${item.tone}`}>
                                            <Icon name={item.iconName} size={17} />
                                        </span>
                                        <div className="activity-text">
                                            <strong>{item.title}</strong>
                                            <span>{item.meta}</span>
                                        </div>
                                        <div className="activity-amount">
                                            <strong>{item.amount}</strong>
                                            {manage && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-success mt-1"
                                                    onClick={() => approveRecord(item.kind, item.id)}
                                                    disabled={busy === `${item.kind}-${item.id}`}
                                                >
                                                    Aprobar
                                                </button>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState
                                iconName="checkCircle"
                                title="Sin aprobaciones pendientes"
                                message="Los bonos, horas extra y registros de tiempo aprobados se incluirán en el próximo cálculo."
                            />
                        )}
                    </div>
                </div>
            </div>

            <Modal
                open={periodDialogOpen}
                title="Crear periodo"
                subtitle="Define el rango de fechas y la fecha de pago de la nómina."
                onClose={() => setPeriodDialogOpen(false)}
                size="modal-sm"
                footer={(
                    <>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setPeriodDialogOpen(false)}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            form="create-period-form"
                            className="btn btn-primary"
                            disabled={busy === 'period'}
                        >
                            {busy === 'period' ? 'Creando...' : 'Crear periodo'}
                        </button>
                    </>
                )}
            >
                <form id="create-period-form" onSubmit={createPeriod} noValidate>
                    <Field
                        label="Periodo"
                        htmlFor="period-code"
                        hint="Formato AAAA-MM"
                        error={periodErrors.periodo}
                        required
                    >
                        <input
                            id="period-code"
                            value={periodForm.periodo}
                            onChange={event => setPeriodForm(previous => ({
                                ...previous,
                                periodo: event.target.value
                            }))}
                            placeholder="2027-03"
                            aria-invalid={Boolean(periodErrors.periodo)}
                            aria-describedby={periodErrors.periodo ? 'period-code-error' : undefined}
                        />
                    </Field>
                    <Field
                        label="Fecha de inicio"
                        htmlFor="period-start"
                        error={periodErrors.fechaInicio}
                        required
                    >
                        <input
                            id="period-start"
                            type="date"
                            value={periodForm.fechaInicio}
                            onChange={event => setPeriodForm(previous => ({
                                ...previous,
                                fechaInicio: event.target.value
                            }))}
                            aria-invalid={Boolean(periodErrors.fechaInicio)}
                        />
                    </Field>
                    <Field
                        label="Fecha de fin"
                        htmlFor="period-end"
                        error={periodErrors.fechaFin}
                        required
                    >
                        <input
                            id="period-end"
                            type="date"
                            value={periodForm.fechaFin}
                            onChange={event => setPeriodForm(previous => ({
                                ...previous,
                                fechaFin: event.target.value
                            }))}
                            aria-invalid={Boolean(periodErrors.fechaFin)}
                        />
                    </Field>
                    <Field
                        label="Fecha de pago"
                        htmlFor="period-payment"
                        hint="Opcional"
                    >
                        <input
                            id="period-payment"
                            type="date"
                            value={periodForm.fechaPago}
                            onChange={event => setPeriodForm(previous => ({
                                ...previous,
                                fechaPago: event.target.value
                            }))}
                        />
                    </Field>
                </form>
            </Modal>
        </>
    );
}
