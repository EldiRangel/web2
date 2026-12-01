import { useEffect, useState } from 'react';
import { PayrollApi, settleValue, unwrap } from '../../infrastructure/api.js';
import { Badge, Icon, formatDate, formatMoney, formatNumber, humanize, initials, toast } from '../ui.jsx';
import { AlertBox, Field, Modal } from '../components.jsx';
import { todayISO } from '../../infrastructure/periods.js';

// Frecuencias de pago disponibles en el formulario.
const FREQUENCIES = [
    ['MENSUAL', 'Mensual'],
    ['QUINCENAL', 'Quincenal'],
    ['SEMANAL', 'Semanal']
];

// Campos de salario, tarifa por hora y frecuencia de pago.
function paymentTypeFields(form, setForm, porHora, extra) {
    // Actualiza un campo de compensación y limpia su error.
    const update = (key, value) => setForm(previous => ({
        ...previous,
        [key]: value,
        errors: { ...previous.errors, [key]: '' }
    }));

    return (
        <>
            <Field label="Tipo de pago" htmlFor={extra ? 'edit-employee-payment-type' : 'employee-payment-type'}>
                <select
                    id={extra ? 'edit-employee-payment-type' : 'employee-payment-type'}
                    value={form.tipoPago}
                    onChange={event => setForm(previous => ({
                        ...previous,
                        tipoPago: event.target.value
                    }))}
                >
                    <option value="FIJO">Fijo (salario mensual)</option>
                    <option value="POR_HORA">Por hora</option>
                </select>
            </Field>
            <Field label="Frecuencia de pago" htmlFor={extra ? 'edit-employee-frequency' : 'employee-frequency'}>
                <select
                    id={extra ? 'edit-employee-frequency' : 'employee-frequency'}
                    value={form.frecuencia}
                    onChange={event => setForm(previous => ({
                        ...previous,
                        frecuencia: event.target.value
                    }))}
                >
                    {FREQUENCIES.map(([value, label]) => (
                        <option value={value} key={value}>{label}</option>
                    ))}
                </select>
            </Field>
            <div className="field" style={{ display: porHora ? 'none' : undefined }}>
                <label htmlFor={extra ? 'edit-employee-salary' : 'employee-salary'}>
                    Salario base mensual
                    {extra && form.hasSalary && <span className="optional">(vacío para conservar)</span>}
                    {!porHora && <span aria-hidden="true"> *</span>}
                </label>
                <input
                    id={extra ? 'edit-employee-salary' : 'employee-salary'}
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0,00"
                    value={form.salarioBase}
                    onChange={event => update('salarioBase', event.target.value)}
                    required={!porHora && (!extra || !form.hasSalary)}
                    aria-invalid={Boolean(form.errors.salarioBase)}
                />
                {extra && <span className="help">Debe ser igual o anterior a la fecha fin del periodo a calcular.</span>}
            </div>
            {extra && (
                <div className="field" style={{ display: porHora ? 'none' : undefined }}>
                    <label htmlFor="edit-employee-salary-date">Vigente desde</label>
                    <input
                        id="edit-employee-salary-date"
                        type="date"
                        value={form.salarioDesde}
                        onChange={event => update('salarioDesde', event.target.value)}
                        aria-invalid={Boolean(form.errors.salarioDesde)}
                    />
                </div>
            )}
            <div className="field" style={{ display: porHora ? undefined : 'none' }}>
                <label htmlFor={extra ? 'edit-employee-rate' : 'employee-rate'}>
                    Tarifa por hora{porHora && <span aria-hidden="true"> *</span>}
                </label>
                <input
                    id={extra ? 'edit-employee-rate' : 'employee-rate'}
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0,00"
                    value={form.hourlyRate}
                    onChange={event => update('hourlyRate', event.target.value)}
                    required={porHora}
                    aria-invalid={Boolean(form.errors.hourlyRate)}
                />
                {!extra && <span className="help">Se usa para calcular las horas normales registradas.</span>}
            </div>
            <div className="field" style={{ display: porHora ? undefined : 'none' }}>
                <label htmlFor={extra ? 'edit-employee-hours' : 'employee-monthly-hours'}>Horas mensuales</label>
                <input
                    id={extra ? 'edit-employee-hours' : 'employee-monthly-hours'}
                    type="number"
                    min="1"
                    step="1"
                    value={form.monthlyHours}
                    onChange={event => update('monthlyHours', event.target.value)}
                />
            </div>
        </>
    );
}

// Hook con el estado, la validación y el payload del formulario.
function useEmployeeForm(initial) {
    const [form, setForm] = useState(() => ({
        codigo: initial.codigo || '',
        nombre: initial.nombre || '',
        puesto: initial.puesto || '',
        departamento: initial.departamento || '',
        fechaIngreso: initial.fechaIngreso || todayISO(),
        tipoPago: initial.tipoPago || 'FIJO',
        frecuencia: initial.frecuencia || 'MENSUAL',
        salarioBase: initial.salarioBase || '',
        salarioDesde: initial.salarioDesde || todayISO(),
        hourlyRate: initial.hourlyRate || '',
        monthlyHours: initial.monthlyHours || 160,
        hasSalary: Boolean(initial.hasSalary),
        errors: {}
    }));

    // Valida los campos obligatorios y la compensación.
    const validate = () => {
        const errors = {};
        if (!form.codigo.trim()) errors.codigo = 'El codigo del empleado es obligatorio.';
        if (!form.nombre.trim()) errors.nombre = 'El nombre del empleado es obligatorio.';
        if (!form.fechaIngreso) errors.fechaIngreso = 'Selecciona la fecha de ingreso.';

        if (form.tipoPago === 'POR_HORA') {
            const rate = Number(form.hourlyRate);
            if (!Number.isFinite(rate) || rate <= 0) errors.hourlyRate = 'La tarifa por hora debe ser mayor que cero.';
        } else if (form.salarioBase !== '') {
            const salary = Number(form.salarioBase);
            if (!Number.isFinite(salary) || salary <= 0) errors.salarioBase = 'El salario base debe ser mayor que cero.';
            else if (!/^\d{4}-\d{2}-\d{2}$/.test(form.salarioDesde)) {
                errors.salarioDesde = 'Selecciona la fecha de vigencia del salario.';
            }
        } else if (!form.hasSalary) {
            errors.salarioBase = 'Indica el salario base para poder calcular la prenomina.';
        }

        setForm(previous => ({ ...previous, errors }));
        return Object.keys(errors).length === 0;
    };

    // Construye los datos a enviar a la API.
    const payload = () => ({
        codigo: form.codigo.trim(),
        nombre: form.nombre.trim(),
        puesto: form.puesto.trim() || null,
        departamento: form.departamento.trim() || null,
        fechaIngreso: form.fechaIngreso,
        paymentType: form.tipoPago,
        payFrequency: form.frecuencia,
        hourlyRate: form.tipoPago === 'POR_HORA' ? Number(form.hourlyRate) : null,
        monthlyHours: Number(form.monthlyHours) || 160,
        salarioBase: form.tipoPago === 'FIJO' && form.salarioBase !== '' ? Number(form.salarioBase) : null,
        salarioDesde: form.tipoPago === 'FIJO' && form.salarioBase !== '' ? form.salarioDesde : null
    });

    return { form, setForm, validate, payload };
}

// Muestra el mensaje de error de un campo del formulario.
function ErrorField({ error, id }) {
    return error
        ? <span className="field-error" id={`${id}-error`} role="alert">{error}</span>
        : null;
}

// Diálogo para registrar o editar un empleado y su compensación.
export function EmployeeFormDialog({ open, edit = false, employee = null, salary = null, onClose, onSaved }) {
    // Valores iniciales del formulario según modo de alta o edición.
    const initial = edit && employee
        ? {
            codigo: employee.codigo,
            nombre: employee.nombre,
            puesto: employee.puesto || '',
            departamento: employee.departamento || '',
            fechaIngreso: employee.fechaIngreso,
            tipoPago: employee.paymentType === 'POR_HORA' ? 'POR_HORA' : 'FIJO',
            frecuencia: employee.payFrequency || 'MENSUAL',
            salarioBase: salary ? salary.salarioBase : '',
            salarioDesde: salary && salary.vigenteDesde ? salary.vigenteDesde : todayISO(),
            hourlyRate: employee.hourlyRate || '',
            monthlyHours: employee.monthlyHours || 160,
            hasSalary: Boolean(salary)
        }
        : {};
    const { form, setForm, validate, payload } = useEmployeeForm(initial);
    // Estado de guardado y error general del diálogo.
    const [busy, setBusy] = useState(false);
    const [generalError, setGeneralError] = useState('');
    const porHora = form.tipoPago === 'POR_HORA';
    const formId = edit ? 'employee-edit-form' : 'employee-form';
    const prefix = edit ? 'edit-' : '';
    const fieldId = key => `${prefix}employee-${key}`;

    // Actualiza un campo del formulario y limpia su error.
    const change = key => event => setForm(previous => ({
        ...previous,
        [key]: event.target.value,
        errors: { ...previous.errors, [key]: '' }
    }));

    // Valida y guarda el alta o la edición del empleado.
    const submit = async event => {
        event.preventDefault();
        setGeneralError('');
        if (!validate()) return;

        setBusy(true);
        try {
            const data = payload();
            // El correo se administra en Correos; al editar solo lo conservamos
            // para que la actualizacion de la ficha no lo deje vacio.
            if (edit) data.correo = employee && employee.correo ? employee.correo : null;
            if (edit) {
                // Petición a la API para actualizar el empleado.
                unwrap(
                    await PayrollApi.updateEmployee({ empleadoId: employee.id, ...data }),
                    'No se pudo guardar el empleado.'
                );
                toast(`${data.nombre} fue actualizado correctamente.`, 'success');
            } else {
                // Petición a la API para crear el empleado.
                unwrap(await PayrollApi.createEmployee(data), 'No se pudo registrar el empleado.');
                toast(`${data.nombre} fue registrado correctamente.`, 'success');
            }
            onClose();
            await onSaved();
        } catch (error) {
            setGeneralError(error.message || 'No se pudo guardar el empleado.');
        } finally {
            setBusy(false);
        }
    };

    // Botones de cancelación y guardado del diálogo.
    const footer = (
        <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
                <Icon name={edit ? 'check' : 'plus'} size={16} />
                {busy ? 'Guardando...' : edit ? 'Guardar cambios' : 'Registrar empleado'}
            </button>
        </>
    );

    // Renderiza el modal con los campos de ficha y compensación.
    return (
        <>
            <Modal
                open={open}
                title={edit ? 'Editar empleado' : 'Registrar empleado'}
                subtitle={edit
                    ? `Corrige los datos de ${employee ? employee.nombre : ''}.`
                    : 'El personal queda activo y listo para la nomina.'}
                onClose={onClose}
                size="lg"
                footer={footer}
            >
                <AlertBox
                    type="info"
                    message={edit
                        ? 'Si el empleado no tenia salario, indicalo aqui para poder calcular la prenomina. El salario anterior se conserva en el historial.'
                        : 'El codigo debe ser unico. El salario base o la tarifa por hora se guardan como compensacion vigente desde la fecha de ingreso.'}
                />
                {generalError && <AlertBox message={generalError} />}
                <form id={formId} onSubmit={submit} noValidate>
                    <div className="form-grid">
                        <Field label="Codigo empleado" htmlFor={fieldId('code')} required error={form.errors.codigo}>
                            <input
                                id={fieldId('code')}
                                maxLength="30"
                                value={form.codigo}
                                onChange={change('codigo')}
                                placeholder="Ej: DEMO-005"
                                aria-invalid={Boolean(form.errors.codigo)}
                            />
                        </Field>
                        <Field label="Nombre completo" htmlFor={fieldId('name')} required error={form.errors.nombre}>
                            <input
                                id={fieldId('name')}
                                value={form.nombre}
                                onChange={change('nombre')}
                                placeholder="Nombre y apellido"
                                aria-invalid={Boolean(form.errors.nombre)}
                            />
                        </Field>
                        <Field label="Puesto (opcional)" htmlFor={fieldId('position')}>
                            <input
                                id={fieldId('position')}
                                maxLength="100"
                                value={form.puesto}
                                onChange={change('puesto')}
                                placeholder="Ej: Analista"
                            />
                        </Field>
                        <Field label="Departamento (opcional)" htmlFor={fieldId('department')}>
                            <input
                                id={fieldId('department')}
                                maxLength="100"
                                value={form.departamento}
                                onChange={change('departamento')}
                                placeholder="Ej: Administracion"
                            />
                        </Field>
                        <Field label="Fecha de ingreso" htmlFor={fieldId('hire-date')} required error={form.errors.fechaIngreso}>
                            <input
                                id={fieldId('hire-date')}
                                type="date"
                                value={form.fechaIngreso}
                                onChange={change('fechaIngreso')}
                                aria-invalid={Boolean(form.errors.fechaIngreso)}
                            />
                        </Field>
                        {paymentTypeFields(form, setForm, porHora, edit)}
                        <ErrorField error={form.errors.salarioBase} id={fieldId('salary')} />
                        <ErrorField error={form.errors.salarioDesde} id="edit-employee-salary-date" />
                        <ErrorField error={form.errors.hourlyRate} id={fieldId('rate')} />
                    </div>
                </form>
            </Modal>
        </>
    );
}

// Diálogo con la ficha, el salario y los movimientos recientes del empleado.
export function EmployeeDetailDialog({ employeeId, onClose }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');

    // Carga la ficha, el salario, bonos y horas extra del empleado.
    const load = async () => {
        if (!employeeId) return;
        setError('');
        setData(null);
        try {
            // Peticiones a la API para ficha y salario.
            const [employeeResponse, salaryResponse] = await Promise.all([
                PayrollApi.getEmployee(employeeId),
                PayrollApi.getSalary(employeeId)
            ]);
            const employee = unwrap(employeeResponse, 'No se encontro el empleado.');
            const salary = unwrap(salaryResponse, 'No se pudo consultar el salario.');
            // Peticiones a la API para los movimientos recientes.
            const [bonusRes, overtimeRes] = await Promise.allSettled([
                PayrollApi.listBonuses({ empleadoId }),
                PayrollApi.listOvertime({ empleadoId })
            ]);
            setData({
                employee,
                salary,
                bonuses: settleValue(bonusRes, []).slice(0, 5),
                overtime: settleValue(overtimeRes, []).slice(0, 5)
            });
        } catch (requestError) {
            setError(requestError.message || 'No se pudo cargar la ficha del empleado.');
            toast(requestError.message || 'No se pudo cargar la ficha del empleado.', 'error');
        }
    };

    // Carga la ficha al seleccionar un empleado.
    useEffect(() => { load(); }, [employeeId]);

    // Renderiza el modal de ficha con datos y tablas de movimientos.
    return (
        <Modal
            open={Boolean(employeeId)}
            title="Ficha del empleado"
            subtitle="Informacion personal, salario y movimientos recientes."
            onClose={onClose}
            size="modal-xl"
            footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Cerrar</button>}
        >
            {error && <AlertBox message={error} />}
            {!data && !error && <p className="muted">Cargando ficha...</p>}
            {data && (
                <>
                    <div className="cell-person mb-2">
                        <span className="avatar avatar-lg">{initials(data.employee.nombre)}</span>
                        <div className="cell-person-text">
                            <strong style={{ fontSize: '1.05rem' }}>{data.employee.nombre}</strong>
                            <span>{data.employee.codigo}</span>
                        </div>
                        <Badge value={data.employee.estado} />
                    </div>

                    <div className="detail-list">
                        {[
                            ['Puesto', data.employee.puesto || '—'],
                            ['Departamento', data.employee.departamento || '—'],
                            ['Correo', data.employee.correo || '—'],
                            ['Fecha de ingreso', formatDate(data.employee.fechaIngreso)],
                            ['Salario base', data.salary ? formatMoney(data.salary.salarioBase) : '—'],
                            ['Concepto de salario', data.salary && data.salary.concepto ? data.salary.concepto.nombre : '—'],
                            ['Vigente desde', data.salary ? formatDate(data.salary.vigenteDesde) : '—'],
                            ['Estado', humanize(data.employee.estado)]
                        ].map(([label, value]) => (
                            <div className="detail-item" key={label}>
                                <span>{label}</span><strong>{value}</strong>
                            </div>
                        ))}
                    </div>

                    {data.salary && (
                        <AlertBox
                            type="info"
                            message={`Salario mensual base: ${formatMoney(data.salary.salarioBase)}. Las deducciones de ley se calculan automaticamente al generar la prenomina.`}
                        />
                    )}

                    <div className="grid-2 mt-3">
                        <div>
                            <div className="section-title">
                                <h2>Bonos recientes</h2>
                                <span className="toolbar-note">{formatNumber(data.bonuses.length)}</span>
                            </div>
                            {data.bonuses.length > 0 ? (
                                <div className="table-wrap">
                                    <table className="table">
                                        <thead>
                                            <tr><th>Periodo</th><th>Concepto</th><th className="num">Monto</th><th>Estado</th></tr>
                                        </thead>
                                        <tbody>
                                            {data.bonuses.map(item => (
                                                <tr key={item.id}>
                                                    <td className="mono">{item.periodo}</td>
                                                    <td>{item.concepto}</td>
                                                    <td className="num">{formatMoney(item.monto)}</td>
                                                    <td><Badge value={item.estado} /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : <p className="muted">Sin bonos registrados.</p>}
                        </div>
                        <div>
                            <div className="section-title">
                                <h2>Horas extra recientes</h2>
                                <span className="toolbar-note">{formatNumber(data.overtime.length)}</span>
                            </div>
                            {data.overtime.length > 0 ? (
                                <div className="table-wrap">
                                    <table className="table">
                                        <thead>
                                            <tr><th>Fecha</th><th className="num">Horas</th><th className="num">Importe</th><th>Estado</th></tr>
                                        </thead>
                                        <tbody>
                                            {data.overtime.map(item => (
                                                <tr key={item.id}>
                                                    <td className="nowrap">{formatDate(item.fecha)}</td>
                                                    <td className="num">{formatNumber(item.horas)}</td>
                                                    <td className="num">{formatMoney(item.importe)}</td>
                                                    <td><Badge value={item.estado} /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : <p className="muted">Sin horas extra registradas.</p>}
                        </div>
                    </div>
                </>
            )}
        </Modal>
    );
}
