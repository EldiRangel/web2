import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { AlertBox, Field, LoadingBlock, Modal, PageHeader, Toolbar } from '../components.jsx';
import { todayISO } from '../../infrastructure/periods.js';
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

// Estados, columnas y formulario inicial de los registros de tiempo.
const STATUSES = ['TODOS', 'PENDIENTE', 'APROBADO'];

const COLUMNS = [
    { label: 'Empleado' },
    { label: 'Fecha' },
    { label: 'Horas', className: 'num' },
    { label: 'Tarifa', className: 'num' },
    { label: 'Importe', className: 'num' },
    { label: 'Notas' },
    { label: 'Estado' },
    { label: 'Acciones', className: 'actions' }
];

const EMPTY_FORM = {
    empleadoId: '',
    date: todayISO(),
    hours: '',
    rate: '',
    notes: ''
};

// Componente principal de la pantalla de registros de tiempo.
export default function TiempoPage() {
    const sessionInfo = useSession();
    const { manage } = sessionInfo;
    const write = typeof sessionInfo.write === 'boolean' ? sessionInfo.write : manage;
    const { employees, catalogError } = useRecordCatalog();
    const [searchParams, setSearchParams] = useSearchParams();
    // Filtro de estado leído de la URL.
    const statusFilter = searchParams.get('timeStatus') || 'TODOS';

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

    // Permiso para crear nuevos registros de tiempo.
    const canCreate = write && employees.length > 0;

    // Carga los registros de tiempo según el filtro de estado.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);

        // Petición a la API para listar los registros de tiempo.
        Api.listTimeEntries({ estado: statusFilter === 'TODOS' ? null : statusFilter })
            .then(response => {
                if (!active) return;
                setRows(unwrap(response, 'No se pudieron cargar los registros de tiempo.') || []);
                setLoading(false);
            })
            .catch(requestError => {
                if (!active) return;
                setError(requestError.message || 'No se pudieron cargar los registros de tiempo.');
                setRows([]);
                setLoading(false);
            });

        return () => { active = false; };
    }, [statusFilter, refreshKey]);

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

    // Guarda el filtro de estado en la URL.
    const setFilter = (name, value) => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.set(name, value);
            return next;
        }, { replace: true });
    };

    // Fuerza una nueva carga de los registros.
    const reload = () => setRefreshKey(value => value + 1);

    // Abre el diálogo para registrar tiempo trabajado.
    const openDialog = () => {
        if (employees.length === 0) {
            toast('No hay empleados activos disponibles.', 'warning');
            return;
        }

        setForm({
            empleadoId: employees[0]?.id ?? '',
            date: todayISO(),
            hours: '',
            rate: '',
            notes: ''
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

    // Valida y registra el tiempo trabajado.
    const submit = async event => {
        event.preventDefault();

        const empleadoId = Number(form.empleadoId);
        const horas = Number(form.hours);
        const tarifaHora = Number(form.rate);
        const notas = form.notes.trim();
        const errors = {};

        if (!empleadoId) errors.empleadoId = 'Selecciona un empleado.';
        if (!form.date) errors.date = 'Selecciona la fecha.';
        if (!Number.isFinite(horas) || horas <= 0 || horas > 24) {
            errors.hours = 'Las horas deben ser un numero entre 0 y 24.';
        }
        if (!Number.isFinite(tarifaHora) || tarifaHora <= 0) {
            errors.rate = 'La tarifa por hora debe ser mayor que cero.';
        }

        setFormErrors(errors);
        if (Object.keys(errors).length > 0) {
            setFormError(Object.values(errors)[0]);
            return;
        }

        setFormError('');
        setSaving(true);
        try {
            // Petición a la API para crear el registro de tiempo.
            unwrap(
                await PayrollApi.createTimeEntry({
                    empleadoId,
                    fecha: form.date,
                    horas,
                    tarifaHora,
                    notas: notas || null
                }),
                'No se pudo registrar el tiempo.'
            );
            toast('Tiempo registrado. Recuerda aprobarlo antes de calcular.', 'success');
            setDialogOpen(false);
            reload();
        } catch (requestError) {
            setFormError(requestError.message || 'No se pudo registrar el tiempo.');
        } finally {
            setSaving(false);
        }
    };

    // Renderiza las celdas de una fila de tiempo.
    const renderRow = (entry, approveButton) => (
        <>
            <td>
                <div className="cell-person">
                    <span className="avatar avatar-sm">{initials(entry.employeeName)}</span>
                    <div className="cell-person-text">
                        <strong>{entry.employeeName}</strong>
                        <span>{entry.employeeCode}</span>
                    </div>
                </div>
            </td>
            <td className="nowrap">{formatDate(entry.workDate)}</td>
            <td className="num">{formatNumber(entry.hours)}</td>
            <td className="num">{formatMoney(entry.hourlyRate)}</td>
            <td className="num money-strong">{formatMoney(entry.amount)}</td>
            <td className="muted">{entry.notes || '—'}</td>
            <td><Badge value={entry.status} /></td>
            <td className="actions">
                {entry.status === 'PENDIENTE' && manage
                    ? approveButton
                    : <span className="muted">{entry.status === 'APROBADO' ? 'Aprobado' : 'Sin acciones'}</span>}
            </td>
        </>
    );

    // Renderiza encabezado, filtros, tabla y diálogo de registro.
    return (
        <>
            <PageHeader
                actions={canCreate ? (
                    <button type="button" className="btn btn-primary" data-new-time onClick={openDialog}>
                        <Icon name="plus" size={16} /> Registrar tiempo
                    </button>
                ) : null}
            />

            {catalogError && <AlertBox message={catalogError} type="warning" />}

            <div className="card">
                <Toolbar>
                    <div className="filter-pills">
                        {STATUSES.map(status => (
                            <button
                                type="button"
                                key={status}
                                data-time-status={status}
                                className={`filter-pill ${statusFilter === status ? 'is-active' : ''}`}
                                onClick={() => setFilter('timeStatus', status)}
                            >
                                {status === 'TODOS' ? 'Todos' : humanize(status)}
                            </button>
                        ))}
                    </div>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">{formatNumber(rows.length)} registro(s)</span>
                </Toolbar>

                <div className="card-body" style={{ paddingBottom: 0 }}>
                    <div className="alert alert-info">
                        <Icon name="info" size={18} />
                        <span className="alert-text">
                            Los registros <strong>aprobados</strong> se suman como horas normales del empleado
                            al calcular la prenomina del periodo correspondiente.
                        </span>
                    </div>
                </div>

                {loading ? (
                    <LoadingBlock rows={8} />
                ) : error ? (
                    <div className="card-body"><AlertBox message={error} /></div>
                ) : (
                    <BulkApprovalTable
                        kind="time"
                        label="registros de tiempo"
                        rows={rows}
                        manage={manage}
                        columns={COLUMNS}
                        renderRow={renderRow}
                        onChanged={reload}
                        empty={(
                            <EmptyState
                                iconName="calendar"
                                title="Sin registros de tiempo"
                                message="Registra las horas normales trabajadas para que se incluyan en la prenomina."
                                action={canCreate ? (
                                    <button type="button" className="btn btn-primary" data-new-time onClick={openDialog}>
                                        <Icon name="plus" size={16} /> Registrar tiempo
                                    </button>
                                ) : null}
                            />
                        )}
                    />
                )}
            </div>

            <Modal
                open={dialogOpen}
                title="Registrar tiempo trabajado"
                subtitle="Horas normales que alimentan la prenomina."
                onClose={() => setDialogOpen(false)}
                size="modal-md"
                footer={(
                    <>
                        <button type="button" className="btn btn-secondary" onClick={() => setDialogOpen(false)}>
                            Cancelar
                        </button>
                        <button type="submit" form="time-form" className="btn btn-primary" id="time-submit" disabled={saving}>
                            <Icon name="plus" size={16} /> {saving ? 'Registrando...' : 'Registrar'}
                        </button>
                    </>
                )}
            >
                <div className="alert alert-info">
                    <Icon name="info" size={18} />
                    <span className="alert-text">
                        El registro queda <strong>pendiente</strong> hasta que sea aprobado.
                        Aplica a las horas normales, no a horas extra.
                    </span>
                </div>
                <form id="time-form" onSubmit={submit} noValidate>
                    {formError && <AlertBox message={formError} />}
                    <div className="form-grid">
                        <Field label="Empleado" htmlFor="time-employee" error={formErrors.empleadoId} required>
                            <select
                                id="time-employee"
                                value={form.empleadoId}
                                onChange={event => updateField('empleadoId', event.target.value)}
                                aria-invalid={Boolean(formErrors.empleadoId)}
                                aria-describedby={formErrors.empleadoId ? 'time-employee-error' : undefined}
                            >
                                {employees.length === 0 && <option value="">Sin empleados disponibles</option>}
                                {employees.map(employee => (
                                    <option value={employee.id} key={employee.id}>
                                        {employee.codigo} — {employee.nombre}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Fecha" htmlFor="time-date" error={formErrors.date} required>
                            <input
                                id="time-date"
                                type="date"
                                value={form.date}
                                onChange={event => updateField('date', event.target.value)}
                                aria-invalid={Boolean(formErrors.date)}
                            />
                        </Field>
                        <Field label="Horas" htmlFor="time-hours" error={formErrors.hours} required>
                            <input
                                id="time-hours"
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
                        <Field label="Tarifa por hora" htmlFor="time-rate" error={formErrors.rate} hint={rateHelp} required>
                            <input
                                id="time-rate"
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="0,00"
                                value={form.rate}
                                onChange={event => updateField('rate', event.target.value)}
                                aria-invalid={Boolean(formErrors.rate)}
                            />
                        </Field>
                        <Field label="Notas (opcional)" htmlFor="time-notes">
                            <textarea
                                id="time-notes"
                                maxLength={255}
                                placeholder="Detalle del trabajo realizado"
                                value={form.notes}
                                onChange={event => updateField('notes', event.target.value)}
                            />
                        </Field>
                    </div>
                </form>
            </Modal>
        </>
    );
}
