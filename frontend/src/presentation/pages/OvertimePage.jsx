import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PayrollApi, unwrap } from '../../infrastructure/api.js';
import { AlertBox, Field, LoadingBlock, Modal, PageHeader, Toolbar } from '../components.jsx';
import { periodLabel, todayISO } from '../../infrastructure/periods.js';
import { useSession } from '../../infrastructure/session.jsx';
import {
    Badge,
    EmptyState,
    Icon,
    formatDate,
    formatMoney,
    formatNumber,
    humanize,
    initials,
    toast
} from '../ui.jsx';
import BulkApprovalTable from './BulkApprovalTable.jsx';
import { round2, useRecordCatalog } from '../../application/recordsApi.js';

// Estados, columnas y formulario inicial de horas extra.
const STATUSES = ['TODOS', 'PENDIENTE', 'APROBADO'];

const COLUMNS = [
    { label: 'Empleado' },
    { label: 'Periodo' },
    { label: 'Fecha' },
    { label: 'Horas', className: 'num' },
    { label: 'Tarifa', className: 'num' },
    { label: 'Factor', className: 'num' },
    { label: 'Importe', className: 'num' },
    { label: 'Estado' },
    { label: 'Acciones', className: 'actions' }
];

const EMPTY_FORM = {
    empleadoId: '',
    periodo: '',
    date: todayISO(),
    hours: '',
    rate: '',
    factor: '1.5',
    conceptoId: ''
};

// Componente principal de la pantalla de horas extra.
export default function OvertimePage() {
    const sessionInfo = useSession();
    const { manage } = sessionInfo;
    const write = typeof sessionInfo.write === 'boolean' ? sessionInfo.write : manage;
    const { periods, currentPeriod, employees, concepts, catalogError } = useRecordCatalog();
    const [searchParams, setSearchParams] = useSearchParams();

    // Filtros de periodo y estado leídos de la URL.
    const periodFilter = searchParams.get('overtimePeriod') || 'TODOS';
    const statusFilter = searchParams.get('overtimeStatus') || 'TODOS';

    // Estado local de la lista, el diálogo y el formulario.
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formErrors, setFormErrors] = useState({});
    const [formError, setFormError] = useState('');
    const [rateHelp, setRateHelp] = useState('Selecciona un empleado para sugerir la tarifa.');
    const [saving, setSaving] = useState(false);

    // Deriva periodos abiertos, conceptos válidos y permiso de creación.
    const openPeriods = useMemo(() => periods.filter(period => period.status === 'ABIERTO'), [periods]);
    const overtimeConcepts = useMemo(() => concepts.filter(concept =>
        concept.active && (concept.codigo === 'HORA_EXTRA' || concept.categoria === 'HORA_EXTRA')
    ), [concepts]);
    const canCreate = write && openPeriods.length > 0 && employees.length > 0;

    // Carga las horas extra del periodo seleccionado.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);

        // Petición a la API para listar las horas extra.
        PayrollApi.listOvertime({ periodo: periodFilter === 'TODOS' ? null : periodFilter })
            .then(response => {
                if (!active) return;
                setRows(unwrap(response, 'No se pudieron cargar las horas extra.') || []);
                setLoading(false);
            })
            .catch(requestError => {
                if (!active) return;
                setError(requestError.message || 'No se pudieron cargar las horas extra.');
                setRows([]);
                setLoading(false);
            });

        return () => { active = false; };
    }, [periodFilter, refreshKey]);

    // Sugiere la tarifa por hora a partir del salario del empleado.
    useEffect(() => {
        if (!dialogOpen || !form.empleadoId) return undefined;
        let active = true;

        // Petición a la API para consultar el salario.
        PayrollApi.getSalary(form.empleadoId)
            .then(response => {
                if (!active) return;
                const salary = unwrap(response);
                const rate = round2(Number(salary.salarioBase) / 240);
                if (Number.isFinite(rate) && rate > 0) {
                    setForm(previous => ({ ...previous, rate: rate.toFixed(2) }));
                }
                setRateHelp(`Tarifa sugerida: ${formatMoney(rate)} (salario mensual / 240 horas). Puedes editarla.`);
            })
            .catch(() => {
                if (active) setRateHelp('No se pudo obtener el salario para sugerir la tarifa.');
            });

        return () => { active = false; };
    }, [dialogOpen, form.empleadoId]);

    // Guarda los filtros en la URL.
    const setFilter = (name, value) => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.set(name, value);
            return next;
        }, { replace: true });
    };

    // Fuerza una nueva carga de las horas extra.
    const reload = () => setRefreshKey(value => value + 1);

    // Aplica el filtro de estado a las horas extra.
    const filtered = statusFilter === 'TODOS'
        ? rows
        : rows.filter(item => item.estado === statusFilter);

    // Abre el diálogo para registrar horas extra.
    const openDialog = () => {
        if (openPeriods.length === 0) {
            toast('No hay periodos abiertos. Las horas extra solo se registran en periodos abiertos.', 'warning');
            return;
        }
        if (employees.length === 0) {
            toast('No hay empleados activos disponibles.', 'warning');
            return;
        }

        const defaultPeriod = openPeriods.some(period => period.code === currentPeriod?.code)
            ? currentPeriod.code
            : openPeriods[0].code;

        setForm({
            empleadoId: employees[0]?.id ?? '',
            periodo: defaultPeriod,
            date: todayISO(),
            hours: '',
            rate: '',
            factor: '1.5',
            conceptoId: overtimeConcepts[0]?.id ?? ''
        });
        setFormErrors({});
        setFormError('');
        setRateHelp('Selecciona un empleado para sugerir la tarifa.');
        setDialogOpen(true);
    };

    // Actualiza un campo del formulario y limpia su error.
    const updateField = (name, value) => {
        setForm(previous => ({ ...previous, [name]: value }));
        setFormErrors(previous => {
            if (!previous[name]) return previous;
            const next = { ...previous };
            delete next[name];
            return next;
        });
    };

    // Valida y registra las horas extra.
    const submit = async event => {
        event.preventDefault();

        const empleadoId = Number(form.empleadoId);
        const horas = Number(form.hours);
        const tarifaHora = Number(form.rate);
        const factor = Number(form.factor);
        const conceptoId = Number(form.conceptoId);
        const errors = {};

        if (!empleadoId) errors.empleadoId = 'Selecciona un empleado.';
        if (!form.periodo) errors.periodo = 'Selecciona un periodo abierto.';
        if (!form.date) errors.date = 'Selecciona la fecha de las horas extra.';
        if (!Number.isFinite(horas) || horas <= 0 || horas > 24) {
            errors.hours = 'Las horas deben ser un numero entre 0 y 24.';
        }
        if (!Number.isFinite(tarifaHora) || tarifaHora <= 0) {
            errors.rate = 'La tarifa por hora debe ser mayor que cero.';
        }
        if (!Number.isFinite(factor) || factor <= 0) errors.factor = 'El factor debe ser mayor que cero.';
        if (!conceptoId) errors.conceptoId = 'Selecciona el concepto de horas extra.';

        setFormErrors(errors);
        if (Object.keys(errors).length > 0) {
            setFormError(Object.values(errors)[0]);
            return;
        }

        setFormError('');
        setSaving(true);
        try {
            // Petición a la API para crear las horas extra.
            unwrap(
                await PayrollApi.createOvertime({
                    empleadoId,
                    periodo: form.periodo,
                    fecha: form.date,
                    horas,
                    tarifaHora,
                    factor,
                    conceptoId
                }),
                'No se pudieron registrar las horas extra.'
            );
            toast('Horas extra registradas. Recuerda aprobarlas antes de calcular.', 'success');
            setDialogOpen(false);
            reload();
        } catch (requestError) {
            setFormError(requestError.message || 'No se pudieron registrar las horas extra.');
        } finally {
            setSaving(false);
        }
    };

    // Renderiza las celdas de una fila de horas extra.
    const renderRow = (item, approveButton) => (
        <>
            <td>
                <div className="cell-person">
                    <span className="avatar avatar-sm">{initials(item.nombreEmpleado)}</span>
                    <div className="cell-person-text">
                        <strong>{item.nombreEmpleado}</strong>
                        <span>{item.codigoEmpleado}</span>
                    </div>
                </div>
            </td>
            <td className="mono">{item.periodo}</td>
            <td className="nowrap">{formatDate(item.fecha)}</td>
            <td className="num">{formatNumber(item.horas)}</td>
            <td className="num">{formatMoney(item.tarifaHora)}</td>
            <td className="num">×{formatNumber(item.factor)}</td>
            <td className="num money-strong">{formatMoney(item.importe)}</td>
            <td><Badge value={item.estado} /></td>
            <td className="actions">
                {item.estado === 'PENDIENTE' && manage
                    ? approveButton
                    : <span className="muted">{item.estado === 'APROBADO' ? 'Aprobado' : 'Sin acciones'}</span>}
            </td>
        </>
    );

    // Renderiza encabezado, filtros, tabla y diálogo de registro.
    return (
        <>
            <PageHeader
                actions={canCreate ? (
                    <button type="button" className="btn btn-primary" data-new-overtime onClick={openDialog}>
                        <Icon name="plus" size={16} /> Registrar horas extra
                    </button>
                ) : null}
            />

            {catalogError && <AlertBox message={catalogError} type="warning" />}

            <div className="card">
                <Toolbar>
                    <select
                        id="overtime-period"
                        aria-label="Filtrar horas extra por periodo"
                        value={periodFilter}
                        onChange={event => setFilter('overtimePeriod', event.target.value)}
                    >
                        <option value="TODOS">Todos los periodos</option>
                        {periods.map(period => (
                            <option value={period.code} key={period.code}>{periodLabel(period)}</option>
                        ))}
                    </select>
                    <div className="filter-pills">
                        {STATUSES.map(status => (
                            <button
                                type="button"
                                key={status}
                                data-overtime-status={status}
                                className={`filter-pill ${statusFilter === status ? 'is-active' : ''}`}
                                onClick={() => setFilter('overtimeStatus', status)}
                            >
                                {status === 'TODOS' ? 'Todos' : humanize(status)}
                            </button>
                        ))}
                    </div>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">{formatNumber(filtered.length)} registro(s)</span>
                </Toolbar>

                {loading ? (
                    <LoadingBlock rows={10} />
                ) : error ? (
                    <div className="card-body"><AlertBox message={error} /></div>
                ) : (
                    <BulkApprovalTable
                        kind="overtime"
                        label="horas extra"
                        rows={filtered}
                        manage={manage}
                        columns={COLUMNS}
                        renderRow={renderRow}
                        onChanged={reload}
                        empty={(
                            <EmptyState
                                iconName="clock"
                                title="Sin horas extra para mostrar"
                                message="No hay registros que coincidan con los filtros seleccionados."
                                action={canCreate ? (
                                    <button type="button" className="btn btn-primary" data-new-overtime onClick={openDialog}>
                                        <Icon name="plus" size={16} /> Registrar horas extra
                                    </button>
                                ) : null}
                            />
                        )}
                    />
                )}
            </div>

            <Modal
                open={dialogOpen}
                title="Registrar horas extra"
                subtitle="El registro queda pendiente hasta su aprobacion."
                onClose={() => setDialogOpen(false)}
                size="modal-lg"
                footer={(
                    <>
                        <button type="button" className="btn btn-secondary" onClick={() => setDialogOpen(false)}>
                            Cancelar
                        </button>
                        <button type="submit" form="overtime-form" className="btn btn-primary" id="overtime-submit" disabled={saving}>
                            <Icon name="plus" size={16} /> {saving ? 'Registrando...' : 'Registrar'}
                        </button>
                    </>
                )}
            >
                <div className="alert alert-info">
                    <Icon name="info" size={18} />
                    <span className="alert-text">
                        El importe se calcula como <strong>horas × tarifa × factor</strong>.
                        Solo las horas aprobadas entran en la prenomina.
                    </span>
                </div>
                <form id="overtime-form" onSubmit={submit} noValidate>
                    {formError && <AlertBox message={formError} />}
                    <div className="form-grid">
                        <Field label="Empleado" htmlFor="overtime-employee" error={formErrors.empleadoId} required>
                            <select
                                id="overtime-employee"
                                value={form.empleadoId}
                                onChange={event => updateField('empleadoId', event.target.value)}
                                aria-invalid={Boolean(formErrors.empleadoId)}
                                aria-describedby={formErrors.empleadoId ? 'overtime-employee-error' : undefined}
                            >
                                {employees.length === 0 && <option value="">Sin empleados disponibles</option>}
                                {employees.map(employee => (
                                    <option value={employee.id} key={employee.id}>
                                        {employee.codigo} — {employee.nombre}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Periodo" htmlFor="overtime-period" error={formErrors.periodo} required>
                            <select
                                id="overtime-period"
                                value={form.periodo}
                                onChange={event => updateField('periodo', event.target.value)}
                                aria-invalid={Boolean(formErrors.periodo)}
                                aria-describedby={formErrors.periodo ? 'overtime-period-error' : undefined}
                            >
                                {openPeriods.length === 0 && <option value="">Sin periodos disponibles</option>}
                                {openPeriods.map(period => (
                                    <option value={period.code} key={period.code}>{periodLabel(period)}</option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Fecha" htmlFor="overtime-date" error={formErrors.date} required>
                            <input
                                id="overtime-date"
                                type="date"
                                value={form.date}
                                onChange={event => updateField('date', event.target.value)}
                                aria-invalid={Boolean(formErrors.date)}
                            />
                        </Field>
                        <Field label="Horas" htmlFor="overtime-hours" error={formErrors.hours} required>
                            <input
                                id="overtime-hours"
                                type="number"
                                min="0.01"
                                max="24"
                                step="0.5"
                                placeholder="0"
                                value={form.hours}
                                onChange={event => updateField('hours', event.target.value)}
                                aria-invalid={Boolean(formErrors.hours)}
                            />
                        </Field>
                        <Field label="Tarifa por hora" htmlFor="overtime-rate" error={formErrors.rate} hint={rateHelp} required>
                            <input
                                id="overtime-rate"
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="0,00"
                                value={form.rate}
                                onChange={event => updateField('rate', event.target.value)}
                                aria-invalid={Boolean(formErrors.rate)}
                            />
                        </Field>
                        <Field label="Factor" htmlFor="overtime-factor" error={formErrors.factor} hint="Ejemplo: 1.5 para hora extra al 150%." required>
                            <input
                                id="overtime-factor"
                                type="number"
                                min="0.1"
                                step="0.1"
                                value={form.factor}
                                onChange={event => updateField('factor', event.target.value)}
                                aria-invalid={Boolean(formErrors.factor)}
                            />
                        </Field>
                        <Field label="Concepto" htmlFor="overtime-concept" error={formErrors.conceptoId} required>
                            <select
                                id="overtime-concept"
                                value={form.conceptoId}
                                onChange={event => updateField('conceptoId', event.target.value)}
                                aria-invalid={Boolean(formErrors.conceptoId)}
                                aria-describedby={formErrors.conceptoId ? 'overtime-concept-error' : undefined}
                            >
                                {overtimeConcepts.length === 0 && <option value="">Sin conceptos disponibles</option>}
                                {overtimeConcepts.map(concept => (
                                    <option value={concept.id} key={concept.id}>
                                        {concept.codigo} — {concept.nombre}
                                    </option>
                                ))}
                            </select>
                        </Field>
                    </div>
                </form>
            </Modal>
        </>
    );
}
