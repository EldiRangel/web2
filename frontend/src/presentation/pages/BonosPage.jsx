import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PayrollApi, unwrap } from '../../infrastructure/api.js';
import { AlertBox, Field, LoadingBlock, Modal, PageHeader, Toolbar } from '../components.jsx';
import { periodLabel } from '../../infrastructure/periods.js';
import { useSession } from '../../infrastructure/session.jsx';
import { Badge, EmptyState, Icon, formatMoney, formatNumber, humanize, initials, toast } from '../ui.jsx';
import BulkApprovalTable from './BulkApprovalTable.jsx';
import { round2, useRecordCatalog } from '../../application/recordsApi.js';

// Catálogos y valores iniciales del formulario de bonos.
const STATUSES = ['TODOS', 'PENDIENTE', 'APROBADO'];

const COLUMNS = [
    { label: 'Empleado' },
    { label: 'Periodo' },
    { label: 'Concepto' },
    { label: 'Motivo' },
    { label: 'Monto', className: 'num' },
    { label: 'Estado' },
    { label: 'Acciones', className: 'actions' }
];

const EMPTY_FORM = {
    empleadoId: '',
    periodo: '',
    conceptoId: '',
    amount: '',
    motivo: ''
};

// Componente principal de la pantalla de bonos.
export default function BonosPage() {
    // Permisos y catálogos compartidos de la sesión.
    const sessionInfo = useSession();
    const { manage } = sessionInfo;
    const write = typeof sessionInfo.write === 'boolean' ? sessionInfo.write : manage;
    const { periods, currentPeriod, employees, concepts, catalogError } = useRecordCatalog();
    const [searchParams, setSearchParams] = useSearchParams();

    // Filtros de periodo y estado leídos de la URL.
    const periodFilter = searchParams.get('bonusPeriod') || 'TODOS';
    const statusFilter = searchParams.get('bonusStatus') || 'TODOS';

    // Estado local de la lista, el diálogo y el formulario.
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formErrors, setFormErrors] = useState({});
    const [formError, setFormError] = useState('');
    const [saving, setSaving] = useState(false);

    // Deriva periodos abiertos, conceptos de bono y permiso de creación.
    const openPeriods = useMemo(() => periods.filter(period => period.status === 'ABIERTO'), [periods]);
    const bonusConcepts = useMemo(() => concepts.filter(concept =>
        concept.active && concept.tipo === 'PERCEPCION' && concept.categoria === 'BONO'
    ), [concepts]);
    const canCreate = write && openPeriods.length > 0 && employees.length > 0;

    // Carga los bonos del periodo seleccionado.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);

        // Petición a la API para listar los bonos.
        PayrollApi.listBonuses({ periodo: periodFilter === 'TODOS' ? null : periodFilter })
            .then(response => {
                if (!active) return;
                setRows(unwrap(response, 'No se pudieron cargar los bonos.') || []);
                setLoading(false);
            })
            .catch(requestError => {
                if (!active) return;
                setError(requestError.message || 'No se pudieron cargar los bonos.');
                setRows([]);
                setLoading(false);
            });

        return () => { active = false; };
    }, [periodFilter, refreshKey]);

    // Guarda los filtros en la URL.
    const setFilter = (name, value) => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.set(name, value);
            return next;
        }, { replace: true });
    };

    // Fuerza una nueva carga de los bonos.
    const reload = () => setRefreshKey(value => value + 1);

    // Aplica el filtro de estado a los bonos cargados.
    const filtered = statusFilter === 'TODOS'
        ? rows
        : rows.filter(item => item.estado === statusFilter);

    // Abre el diálogo para registrar un bono.
    const openDialog = () => {
        if (openPeriods.length === 0) {
            toast('No hay periodos abiertos. Los bonos solo se registran en periodos abiertos.', 'warning');
            return;
        }
        if (employees.length === 0) {
            toast('No hay empleados activos disponibles para registrar bonos.', 'warning');
            return;
        }

        const defaultPeriod = openPeriods.some(period => period.code === currentPeriod?.code)
            ? currentPeriod.code
            : openPeriods[0].code;

        setForm({
            empleadoId: employees[0]?.id ?? '',
            periodo: defaultPeriod,
            conceptoId: bonusConcepts[0]?.id ?? '',
            amount: '',
            motivo: ''
        });
        setFormErrors({});
        setFormError('');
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

    // Valida y registra un nuevo bono.
    const submit = async event => {
        event.preventDefault();

        const empleadoId = Number(form.empleadoId);
        const conceptoId = Number(form.conceptoId);
        const amount = Number(form.amount);
        const motivo = form.motivo.trim();
        const errors = {};

        if (!empleadoId) errors.empleadoId = 'Selecciona un empleado.';
        if (!form.periodo) errors.periodo = 'Selecciona un periodo abierto.';
        if (!conceptoId) errors.conceptoId = 'Selecciona un concepto de bono.';
        if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'El monto debe ser mayor que cero.';

        setFormErrors(errors);
        if (Object.keys(errors).length > 0) {
            setFormError(Object.values(errors)[0]);
            return;
        }

        setFormError('');
        setSaving(true);
        try {
            // Petición a la API para crear el bono.
            unwrap(
                await PayrollApi.createBonus({
                    empleadoId,
                    periodo: form.periodo,
                    conceptoId,
                    monto: round2(amount),
                    motivo: motivo || null
                }),
                'No se pudo registrar el bono.'
            );
            toast('Bono registrado. Recuerda aprobarlo antes de calcular.', 'success');
            setDialogOpen(false);
            reload();
        } catch (requestError) {
            setFormError(requestError.message || 'No se pudo registrar el bono.');
        } finally {
            setSaving(false);
        }
    };

    // Renderiza las celdas de una fila de bono.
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
            <td>{item.concepto}</td>
            <td className="muted">{item.motivo || '—'}</td>
            <td className="num money-strong">{formatMoney(item.monto)}</td>
            <td><Badge value={item.estado} /></td>
            <td className="actions">
                {item.estado === 'PENDIENTE' && manage
                    ? approveButton
                    : <span className="muted">{item.estado === 'APROBADO' ? 'Aprobado' : 'Sin acciones'}</span>}
            </td>
        </>
    );

    // Renderiza encabezado, filtros, tabla y diálogo.
    return (
        <>
            <PageHeader
                actions={canCreate ? (
                    <button type="button" className="btn btn-primary" data-new-bonus onClick={openDialog}>
                        <Icon name="plus" size={16} /> Nuevo bono
                    </button>
                ) : null}
            />

            {catalogError && <AlertBox message={catalogError} type="warning" />}

            <div className="card">
                <Toolbar>
                    <select
                        id="bonus-period-filter"
                        aria-label="Filtrar bonos por periodo"
                        value={periodFilter}
                        onChange={event => setFilter('bonusPeriod', event.target.value)}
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
                                data-bonus-status={status}
                                className={`filter-pill ${statusFilter === status ? 'is-active' : ''}`}
                                onClick={() => setFilter('bonusStatus', status)}
                            >
                                {status === 'TODOS' ? 'Todos' : humanize(status)}
                            </button>
                        ))}
                    </div>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">{formatNumber(filtered.length)} registro(s)</span>
                </Toolbar>

                {loading ? (
                    <LoadingBlock rows={7} />
                ) : error ? (
                    <div className="card-body"><AlertBox message={error} /></div>
                ) : (
                    <BulkApprovalTable
                        kind="bonus"
                        label="bonos"
                        rows={filtered}
                        manage={manage}
                        columns={COLUMNS}
                        renderRow={renderRow}
                        onChanged={reload}
                        empty={(
                            <EmptyState
                                iconName="banknote"
                                title="Sin bonos para mostrar"
                                message="No hay bonos que coincidan con los filtros seleccionados."
                                action={canCreate ? (
                                    <button type="button" className="btn btn-primary" data-new-bonus onClick={openDialog}>
                                        <Icon name="plus" size={16} /> Registrar bono
                                    </button>
                                ) : null}
                            />
                        )}
                    />
                )}
            </div>

            <Modal
                open={dialogOpen}
                title="Registrar bono"
                subtitle="El bono queda pendiente hasta que sea aprobado."
                onClose={() => setDialogOpen(false)}
                size="modal-md"
                footer={(
                    <>
                        <button type="button" className="btn btn-secondary" onClick={() => setDialogOpen(false)}>
                            Cancelar
                        </button>
                        <button type="submit" form="bonus-form" className="btn btn-primary" id="bonus-submit" disabled={saving}>
                            <Icon name="plus" size={16} /> {saving ? 'Registrando...' : 'Registrar bono'}
                        </button>
                    </>
                )}
            >
                <div className="alert alert-info">
                    <Icon name="info" size={18} />
                    <span className="alert-text">
                        Solo los bonos <strong>aprobados</strong> se incluyen al calcular la prenomina.
                    </span>
                </div>
                <form id="bonus-form" onSubmit={submit} noValidate>
                    {formError && <AlertBox message={formError} />}
                    <div className="form-grid">
                        <Field label="Empleado" htmlFor="bonus-employee" error={formErrors.empleadoId} required>
                            <select
                                id="bonus-employee"
                                value={form.empleadoId}
                                onChange={event => updateField('empleadoId', event.target.value)}
                                aria-invalid={Boolean(formErrors.empleadoId)}
                                aria-describedby={formErrors.empleadoId ? 'bonus-employee-error' : undefined}
                            >
                                {employees.length === 0 && <option value="">Sin empleados disponibles</option>}
                                {employees.map(employee => (
                                    <option value={employee.id} key={employee.id}>
                                        {employee.codigo} — {employee.nombre}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Periodo" htmlFor="bonus-period" error={formErrors.periodo} required>
                            <select
                                id="bonus-period"
                                value={form.periodo}
                                onChange={event => updateField('periodo', event.target.value)}
                                aria-invalid={Boolean(formErrors.periodo)}
                                aria-describedby={formErrors.periodo ? 'bonus-period-error' : undefined}
                            >
                                {openPeriods.length === 0 && <option value="">Sin periodos disponibles</option>}
                                {openPeriods.map(period => (
                                    <option value={period.code} key={period.code}>{periodLabel(period)}</option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Concepto" htmlFor="bonus-concept" error={formErrors.conceptoId} required>
                            <select
                                id="bonus-concept"
                                value={form.conceptoId}
                                onChange={event => updateField('conceptoId', event.target.value)}
                                aria-invalid={Boolean(formErrors.conceptoId)}
                                aria-describedby={formErrors.conceptoId ? 'bonus-concept-error' : undefined}
                            >
                                {bonusConcepts.length === 0 && <option value="">Sin conceptos disponibles</option>}
                                {bonusConcepts.map(concept => (
                                    <option value={concept.id} key={concept.id}>
                                        {concept.codigo} — {concept.nombre}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Monto" htmlFor="bonus-amount" error={formErrors.amount} required>
                            <input
                                id="bonus-amount"
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="0,00"
                                value={form.amount}
                                onChange={event => updateField('amount', event.target.value)}
                                aria-invalid={Boolean(formErrors.amount)}
                                aria-describedby={formErrors.amount ? 'bonus-amount-error' : undefined}
                            />
                        </Field>
                        <Field label="Motivo (opcional)" htmlFor="bonus-reason">
                            <textarea
                                id="bonus-reason"
                                maxLength={255}
                                placeholder="Describe el motivo del bono"
                                value={form.motivo}
                                onChange={event => updateField('motivo', event.target.value)}
                            />
                        </Field>
                    </div>
                </form>
            </Modal>
        </>
    );
}
