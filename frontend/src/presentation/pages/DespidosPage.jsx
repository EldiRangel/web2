import { useEffect, useState } from 'react';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { useSession } from '../../infrastructure/session.jsx';
import { Badge, EmptyState, Icon, formatDate, formatNumber, humanize, initials, toast } from '../ui.jsx';
import { AlertBox, Field, LoadingBlock, Modal, PageHeader, Toolbar } from '../components.jsx';
import { todayISO } from '../../infrastructure/periods.js';

// Motivos disponibles para registrar un cese.
const MOTIVOS = [
    'RENUNCIA',
    'DESPIDO_JUSTIFICADO',
    'DESPIDO_INJUSTIFICADO',
    'FIN_DE_CONTRATO',
    'JUBILACION',
    'FALLECIMIENTO'
];

// Componente principal de la pantalla de despidos.
export default function DespidosPage() {
    const { manage } = useSession();
    // Estado de la lista, el diálogo y el formulario de cese.
    const [rows, setRows] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [dialogOpen, setDialogOpen] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({
        employeeId: '',
        fechaEfecto: todayISO(),
        tipoContrato: 'FINALIZADO',
        motivo: 'RENUNCIA'
    });
    const [formError, setFormError] = useState('');

    // Carga los despidos y los empleados activos.
    const load = async () => {
        setLoading(true);
        setLoadError('');
        try {
            // Peticiones a la API para obtener ambos listados.
            const [dismissals, activeEmployees] = await Promise.all([
                Api.listDespidos({}),
                PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 500 })
            ]);
            setRows(unwrap(dismissals, 'No se pudieron cargar los despidos.') || []);
            setEmployees(unwrap(activeEmployees, 'No se pudieron cargar los empleados.') || []);
        } catch (error) {
            setLoadError(error.message || 'No se pudieron cargar los despidos.');
        } finally {
            setLoading(false);
        }
    };

    // Carga los datos iniciales al montar la pantalla.
    useEffect(() => { load(); }, []);

    // Abre el diálogo para registrar un despido.
    const openDialog = () => {
        if (employees.length === 0) {
            toast('No hay empleados activos para registrar un despido.', 'warning');
            return;
        }
        setForm({
            employeeId: employees[0].id,
            fechaEfecto: todayISO(),
            tipoContrato: 'FINALIZADO',
            motivo: 'RENUNCIA'
        });
        setConfirmed(false);
        setFormError('');
        setDialogOpen(true);
    };

    // Valida y registra el cese del empleado.
    const submit = async event => {
        event.preventDefault();
        setFormError('');

        if (!confirmed) {
            setFormError('Debes confirmar el registro del despido.');
            return;
        }
        if (!form.employeeId) {
            setFormError('Selecciona un empleado.');
            return;
        }
        if (!form.fechaEfecto) {
            setFormError('Selecciona la fecha de efecto.');
            return;
        }

        setBusy(true);
        try {
            // Petición a la API para crear el despido.
            unwrap(
                await Api.createDespido({
                    employeeId: Number(form.employeeId),
                    fechaEfecto: form.fechaEfecto,
                    motivo: form.motivo,
                    tipoContrato: form.tipoContrato
                }),
                'No se pudo registrar el despido.'
            );
            toast('Despido registrado. El empleado quedó en estado BAJA.', 'success');
            setDialogOpen(false);
            await load();
        } catch (error) {
            setFormError(error.message || 'No se pudo registrar el despido.');
        } finally {
            setBusy(false);
        }
    };

    // Renderiza encabezado, tabla de ceses y diálogo de registro.
    return (
        <>
            <PageHeader
                actions={manage && employees.length > 0 ? (
                    <button type="button" className="btn btn-danger" onClick={openDialog}>
                        <Icon name="briefcase" size={16} /> Registrar despido
                    </button>
                ) : null}
            />

            <div className="card">
                <Toolbar>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">{formatNumber(rows.length)} despido(s)</span>
                </Toolbar>
                {loading ? <LoadingBlock rows={4} /> : (loadError ? (
                    <AlertBox message={loadError} />
                ) : (rows.length > 0 ? (
                    <div className="table-wrap">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    <th>Fecha de efecto</th>
                                    <th>Motivo</th>
                                    <th>Tipo de contrato</th>
                                    <th>Periodo</th>
                                    <th>Liquidación</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="cell-person">
                                                <span className="avatar avatar-sm">
                                                    {initials(item.employeeName)}
                                                </span>
                                                <div className="cell-person-text">
                                                    <strong>{item.employeeName}</strong>
                                                    <span>{item.employeeCode}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="nowrap">{formatDate(item.fechaEfecto)}</td>
                                        <td>{humanize(item.motivo)}</td>
                                        <td><Badge value={item.tipoContrato} /></td>
                                        <td className="mono">{item.periodoCode || '—'}</td>
                                        <td>
                                            <Badge value={item.liquidacionPagada ? 'PAGADO' : 'PENDIENTE'} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        iconName="briefcase"
                        title="Sin despidos registrados"
                        message="Cuando registres un cese, el empleado pasa a estado BAJA y su salario se prorratea por días."
                        action={manage ? (
                            <button type="button" className="btn btn-primary" onClick={openDialog}>
                                <Icon name="plus" size={16} /> Registrar despido
                            </button>
                        ) : null}
                    />
                )))}
            </div>

            <AlertBox
                type="warning"
                message="Registrar un despido marca al empleado como BAJA y fija su fecha de cese. El cálculo de prenómina prorratea el salario por los días trabajados en el periodo."
            />

            <Modal
                open={dialogOpen}
                title="Registrar despido"
                subtitle="El cese afecta el estado del empleado y el prorrateo del periodo."
                onClose={() => setDialogOpen(false)}
                footer={(
                    <>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setDialogOpen(false)}
                            disabled={busy}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            form="dismissal-form"
                            className="btn btn-danger"
                            disabled={busy || !confirmed}
                        >
                            {busy ? 'Registrando...' : 'Registrar despido'}
                        </button>
                    </>
                )}
            >
                <AlertBox
                    type="warning"
                    message="Esta acción marca al empleado como BAJA y no se puede deshacer desde la interfaz."
                />
                {formError && <AlertBox message={formError} />}
                <form id="dismissal-form" onSubmit={submit} noValidate>
                    <Field label="Empleado activo" htmlFor="dismissal-employee" required>
                        <select
                            id="dismissal-employee"
                            value={form.employeeId}
                            onChange={event => setForm(previous => ({
                                ...previous,
                                employeeId: event.target.value
                            }))}
                        >
                            {employees.map(employee => (
                                <option value={employee.id} key={employee.id}>
                                    {employee.codigo} — {employee.nombre}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Fecha de efecto" htmlFor="dismissal-date" required>
                        <input
                            id="dismissal-date"
                            type="date"
                            value={form.fechaEfecto}
                            onChange={event => setForm(previous => ({
                                ...previous,
                                fechaEfecto: event.target.value
                            }))}
                        />
                    </Field>
                    <Field label="Tipo de contrato" htmlFor="dismissal-type">
                        <select
                            id="dismissal-type"
                            value={form.tipoContrato}
                            onChange={event => setForm(previous => ({
                                ...previous,
                                tipoContrato: event.target.value
                            }))}
                        >
                            <option value="FINALIZADO">Finalizado</option>
                            <option value="VIGENTE">Vigente</option>
                            <option value="SUSPENDIDO">Suspendido</option>
                        </select>
                    </Field>
                    <Field label="Motivo" htmlFor="dismissal-reason" required>
                        <select
                            id="dismissal-reason"
                            value={form.motivo}
                            onChange={event => setForm(previous => ({
                                ...previous,
                                motivo: event.target.value
                            }))}
                        >
                            {MOTIVOS.map(motivo => (
                                <option value={motivo} key={motivo}>{humanize(motivo)}</option>
                            ))}
                        </select>
                    </Field>
                    <div className="field field-full">
                        <label className="check-row">
                            <input
                                type="checkbox"
                                checked={confirmed}
                                onChange={event => setConfirmed(event.target.checked)}
                            />
                            <span>
                                Confirmo que deseo registrar el cese y entiendo su impacto en la nómina.
                            </span>
                        </label>
                    </div>
                </form>
            </Modal>
        </>
    );
}
