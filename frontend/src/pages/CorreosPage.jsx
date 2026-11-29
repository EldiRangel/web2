import { useEffect, useState } from 'react';
import { PayrollApi, unwrap } from '../api.js';
import { Badge, EmptyState, toast } from '../ui.jsx';
import { AlertBox, Field, PageHeader } from '../components.jsx';

export default function CorreosPage() {
    const [employees, setEmployees] = useState([]);
    const [employeeId, setEmployeeId] = useState('');
    const [correo, setCorreo] = useState('');
    const [password, setPassword] = useState('');
    const [accessError, setAccessError] = useState('');
    const [savingAccess, setSavingAccess] = useState(false);
    const [accessKey, setAccessKey] = useState(0);

    useEffect(() => {
        let active = true;
        PayrollApi.listEmployees({ estado: 'ACTIVO', limite: 200 }).then(response => {
            if (!active) return;
            try {
                const payload = unwrap(response, 'No se pudo consultar los empleados.') || [];
                setEmployees(Array.isArray(payload) ? payload : payload.rows || []);
            } catch (requestError) {
                if (active) setEmployees([]);
            }
        }).catch(() => {
            if (active) setEmployees([]);
        });
        return () => { active = false; };
    }, [accessKey]);

    const selectedEmployee = employees.find(item => String(item.id) === String(employeeId)) || null;

    useEffect(() => {
        if (!employees.length) {
            setEmployeeId('');
            setCorreo('');
            return;
        }
        const chosen = employees.find(item => String(item.id) === String(employeeId)) || employees[0];
        if (String(chosen.id) !== String(employeeId)) setEmployeeId(String(chosen.id));
        setCorreo(chosen.correo || '');
    }, [employees, employeeId]);

    const chooseEmployee = id => {
        const chosen = employees.find(item => String(item.id) === String(id));
        setEmployeeId(id);
        setCorreo(chosen ? chosen.correo || '' : '');
        setPassword('');
        setAccessError('');
    };

    const saveAccess = async event => {
        event.preventDefault();
        setAccessError('');
        const cleanCorreo = correo.trim();
        if (!selectedEmployee) {
            setAccessError('Selecciona un empleado activo.');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanCorreo) || cleanCorreo.length > 150) {
            setAccessError('Indica un correo electronico valido.');
            return;
        }
        if (password && (password.length < 6 || password.length > 128)) {
            setAccessError('La contraseña debe tener entre 6 y 128 caracteres.');
            return;
        }
        if (!selectedEmployee.acceso && !password) {
            setAccessError('Indica una contraseña para crear el acceso del empleado.');
            return;
        }

        setSavingAccess(true);
        try {
            unwrap(
                await PayrollApi.saveEmployeeAccess({
                    empleadoId: selectedEmployee.id,
                    correo: cleanCorreo,
                    password
                }),
                'No se pudo guardar el correo y el acceso.'
            );
            toast('Correo y acceso guardados correctamente.', 'success');
            setPassword('');
            setAccessKey(value => value + 1);
        } catch (requestError) {
            setAccessError(requestError.message || 'No se pudo guardar el correo y el acceso.');
            toast(requestError.message || 'No se pudo guardar el correo y el acceso.', 'error');
        } finally {
            setSavingAccess(false);
        }
    };

    return (
        <>
            <PageHeader title="Correos" />

            <div className="card">
                <div className="card-header">
                    <div>
                        <h2>Correo y acceso del empleado</h2>
                        <p>El correo se guarda en la ficha y en la cuenta con la que entra a Mi cuenta.</p>
                    </div>
                    {selectedEmployee && (
                        <Badge value={
                            selectedEmployee.acceso
                                ? selectedEmployee.acceso.active ? 'ACTIVO' : 'INACTIVO'
                                : 'SIN ACCESO'
                        } />
                    )}
                </div>
                <div className="card-body">
                    {employees.length === 0 ? (
                        <EmptyState
                            iconName="user"
                            title="Sin empleados activos"
                            message="Registra un empleado para poder asignarle correo y acceso."
                        />
                    ) : (
                        <form id="employee-access-email-form" onSubmit={saveAccess} noValidate>
                            <div className="form-grid">
                                <Field label="Empleado" htmlFor="access-employee" required>
                                    <select
                                        id="access-employee"
                                        value={employeeId}
                                        onChange={event => chooseEmployee(event.target.value)}
                                    >
                                        {employees.map(item => (
                                            <option key={item.id} value={item.id}>
                                                {item.nombre} · {item.codigo}
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <Field
                                    label="Correo de acceso"
                                    htmlFor="access-email"
                                    hint="Se actualiza en la ficha y en el portal en un solo paso."
                                    required
                                >
                                    <input
                                        id="access-email"
                                        type="email"
                                        maxLength="150"
                                        autoComplete="email"
                                        value={correo}
                                        onChange={event => { setCorreo(event.target.value); setAccessError(''); }}
                                    />
                                </Field>
                                <Field
                                    label={selectedEmployee && selectedEmployee.acceso
                                        ? 'Nueva contraseña (opcional)'
                                        : 'Contraseña'}
                                    htmlFor="access-password"
                                    hint="Mínimo 6 caracteres. Déjala vacía para conservar la actual."
                                    required={!(selectedEmployee && selectedEmployee.acceso)}
                                >
                                    <input
                                        id="access-password"
                                        type="password"
                                        minLength="6"
                                        maxLength="128"
                                        autoComplete="new-password"
                                        value={password}
                                        onChange={event => { setPassword(event.target.value); setAccessError(''); }}
                                    />
                                </Field>
                            </div>
                            {accessError && <AlertBox message={accessError} />}
                            <div className="page-actions">
                                <button type="submit" className="btn btn-primary" disabled={savingAccess}>
                                    {savingAccess ? 'Guardando...' : 'Guardar correo y acceso'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </>
    );
}
