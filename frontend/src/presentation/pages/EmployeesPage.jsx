import { useEffect, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { PayrollApi, unwrap } from '../../infrastructure/api.js';
import { useSession } from '../../infrastructure/session.jsx';
import { Badge, EmptyState, Icon, formatDate, formatNumber, initials, toast } from '../ui.jsx';
import { AlertBox, ConfirmDialog, Field, LoadingBlock, Modal, PageHeader, Pagination, Toolbar } from '../components.jsx';
import { EmployeeDetailDialog, EmployeeFormDialog } from './employeeDialogs.jsx';

// Clave de almacenamiento y definición de columnas de la tabla.
const PREFS_KEY = 'nomina.ui.prefs';
const EMPLOYEE_COLUMNS = [
    { key: 'nombre', label: 'Empleado', fixed: true },
    { key: 'puesto', label: 'Puesto' },
    { key: 'departamento', label: 'Departamento' },
    { key: 'correo', label: 'Correo' },
    { key: 'fechaIngreso', label: 'Ingreso' },
    { key: 'estado', label: 'Estado' }
];
const COLUMN_KEYS = EMPLOYEE_COLUMNS.map(column => column.key);
const STATUSES = ['ACTIVO', 'INACTIVO', 'TODOS'];

// Lee las preferencias guardadas en el almacenamiento local.
function readPrefs() {
    try {
        const stored = JSON.parse(window.localStorage.getItem(PREFS_KEY) || '{}');
        return stored && typeof stored === 'object' ? stored : {};
    } catch (error) {
        return {};
    }
}

// Valida el tamaño de página permitido.
function safePageSize(value) {
    return [20, 50, 100].includes(Number(value)) ? Number(value) : 20;
}

// Hook que administra y persiste las preferencias de la tabla.
function useEmployeePrefs() {
    const [prefs, setPrefs] = useState(() => {
        const stored = readPrefs();
        return {
            pageSize: safePageSize(stored.pageSize),
            density: ['compact', 'normal', 'comfortable'].includes(stored.density) ? stored.density : 'normal',
            columns: Array.isArray(stored.employeeColumns)
                ? COLUMN_KEYS.filter(key => stored.employeeColumns.includes(key))
                : COLUMN_KEYS
        };
    });

    // Guarda las preferencias en el almacenamiento local.
    const save = next => {
        const value = {
            pageSize: safePageSize(next.pageSize),
            density: next.density,
            employeeColumns: COLUMN_KEYS.filter(key => next.columns.includes(key))
        };
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(value));
        setPrefs({
            pageSize: value.pageSize,
            density: value.density,
            columns: value.employeeColumns
        });
        return value;
    };

    return { prefs, save };
}

// Diálogo para personalizar columnas, densidad y paginación.
function TableOptionsDialog({ open, prefs, onSave, onClose }) {
    // Estado local del diálogo, sincronizado con las preferencias.
    const [pageSize, setPageSize] = useState(String(prefs.pageSize));
    const [density, setDensity] = useState(prefs.density);
    const [columns, setColumns] = useState(prefs.columns);

    // Sincroniza el formulario con las preferencias al abrir el diálogo.
    useEffect(() => {
        if (open) {
            setPageSize(String(prefs.pageSize));
            setDensity(prefs.density);
            setColumns(prefs.columns);
        }
    }, [open, prefs]);

    // Incluye o excluye una columna de la tabla.
    const toggle = key => {
        setColumns(previous => previous.includes(key)
            ? previous.filter(item => item !== key)
            : [...previous, key]);
    };

    // Renderiza el diálogo de configuración de la tabla.
    return (
        <Modal
            open={open}
            title="Personalizar tabla"
            subtitle="Tus preferencias se guardan en este navegador."
            onClose={onClose}
            size="modal-md"
            footer={(
                <>
                    <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                            onSave({ pageSize: Number(pageSize), density, columns });
                            onClose();
                        }}
                    >
                        Aplicar
                    </button>
                </>
            )}
        >
            <form id="table-options-form">
                <div className="form-grid">
                    <Field label="Filas por página" htmlFor="pref-page-size">
                        <select
                            id="pref-page-size"
                            value={pageSize}
                            onChange={event => setPageSize(event.target.value)}
                        >
                            {[20, 50, 100].map(size => (
                                <option value={size} key={size}>{size} filas</option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Densidad" htmlFor="pref-density">
                        <select
                            id="pref-density"
                            value={density}
                            onChange={event => setDensity(event.target.value)}
                        >
                            <option value="compact">Compacta</option>
                            <option value="normal">Normal</option>
                            <option value="comfortable">Amplia</option>
                        </select>
                    </Field>
                </div>
                <fieldset className="column-options">
                    <legend>Columnas visibles</legend>
                    {EMPLOYEE_COLUMNS.map(column => (
                        <label className="check-row" key={column.key}>
                            <input
                                type="checkbox"
                                value={column.key}
                                checked={column.fixed || columns.includes(column.key)}
                                disabled={column.fixed}
                                onChange={() => toggle(column.key)}
                            />
                            <span>{column.label}</span>
                        </label>
                    ))}
                </fieldset>
            </form>
        </Modal>
    );
}

// Componente principal de la pantalla de empleados.
export default function EmployeesPage() {
    const { reloadEmployees: reloadCatalog } = useOutletContext();
    const { manage } = useSession();
    const [params, setParams] = useSearchParams();
    const { prefs, save: savePrefs } = useEmployeePrefs();

    // Parámetros de filtrado, ordenación y paginación leídos de la URL.
    const status = STATUSES.includes(params.get('estado')) ? params.get('estado') : 'ACTIVO';
    const search = params.get('q') || '';
    const sort = params.get('orden') || 'nombre';
    const direction = params.get('dir') === 'DESC' ? 'DESC' : 'ASC';
    const pageParam = Number(params.get('page'));
    const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

    // Estado local de la búsqueda, los datos y los diálogos.
    const [searchDraft, setSearchDraft] = useState(search);
    const [rows, setRows] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);
    const [optionsOpen, setOptionsOpen] = useState(false);
    const [formMode, setFormMode] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const [detailId, setDetailId] = useState(null);

    // Sincroniza la búsqueda con el parámetro de la URL.
    useEffect(() => { setSearchDraft(search); }, [search]);

    // Aplica la búsqueda tras una pausa breve de escritura.
    useEffect(() => {
        if (searchDraft === search) return undefined;
        const timer = window.setTimeout(() => {
            const next = new URLSearchParams(params);
            if (searchDraft) next.set('q', searchDraft);
            else next.delete('q');
            next.delete('page');
            setParams(next);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [searchDraft, search, params, setParams]);

    // Carga la página de empleados según filtros, orden y paginación.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');

        // Petición a la API para listar el personal.
        PayrollApi.listEmployees({
            estado: status,
            limite: prefs.pageSize,
            offset: (page - 1) * prefs.pageSize,
            paginado: true,
            busqueda: search,
            orden: sort,
            direccion: direction
        }).then(response => {
            if (!active) return;
            try {
                const data = unwrap(response, 'No se pudo cargar el personal.') || {};
                setRows(data.rows || []);
                setTotal(Number(data.total) || 0);
            } catch (requestError) {
                setRows([]);
                setTotal(0);
                setError(requestError.message || 'No se pudo cargar el personal.');
            } finally {
                setLoading(false);
            }
        }).catch(requestError => {
            if (active) {
                setRows([]);
                setTotal(0);
                setError(requestError.message || 'No se pudo cargar el personal.');
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [status, search, sort, direction, page, prefs.pageSize, refreshKey]);

    // Actualiza los parámetros de la URL sin recargar la página.
    const patchParams = patch => {
        const next = new URLSearchParams(params);
        Object.entries(patch).forEach(([key, value]) => {
            if (value === null || value === '' || value === 1 && key === 'page') next.delete(key);
            else next.set(key, String(value));
        });
        setParams(next);
    };

    // Cambia la columna y el sentido de ordenación.
    const changeSort = key => {
        patchParams({
            orden: key,
            dir: sort === key && direction === 'ASC' ? 'DESC' : 'ASC',
            page: 1
        });
    };

    // Recarga la lista y el catálogo compartido de empleados.
    const reload = async () => {
        setRefreshKey(value => value + 1);
        if (reloadCatalog) await reloadCatalog();
    };

    // Columnas visibles según las preferencias guardadas.
    const columns = EMPLOYEE_COLUMNS.filter(column => prefs.columns.includes(column.key));

    // Renderiza la celda correspondiente a una columna del empleado.
    const cell = (column, employee) => {
        const key = column.key;
        if (key === 'nombre') {
            return (
                <td data-col="nombre" key={key}>
                    <div className="cell-person">
                        <span className="avatar avatar-sm">{initials(employee.nombre)}</span>
                        <div className="cell-person-text">
                            <strong>{employee.nombre}</strong>
                            <span>{employee.codigo}</span>
                        </div>
                    </div>
                </td>
            );
        }
        if (key === 'fechaIngreso') {
            return <td data-col={key} className="nowrap" key={key}>{formatDate(employee.fechaIngreso)}</td>;
        }
        if (key === 'estado') {
            return <td data-col={key} key={key}><Badge value={employee.estado} /></td>;
        }
        return <td data-col={key} key={key}>{employee[key] || '—'}</td>;
    };

    // Renderiza encabezado, barra de filtros, tabla paginada y diálogos.
    return (
        <>
            <PageHeader
                actions={manage ? (
                    <button type="button" className="btn btn-primary" onClick={() => setFormMode('create')}>
                        <Icon name="plus" size={16} /> Registrar empleado
                    </button>
                ) : null}
            />

            <div className="card">
                <Toolbar>
                    <div className="search-box">
                        <Icon name="search" size={16} className="input-icon" />
                        <input
                            id="employee-search"
                            type="search"
                            value={searchDraft}
                            onChange={event => setSearchDraft(event.target.value)}
                            placeholder="Buscar por nombre, codigo, puesto..."
                            autoComplete="off"
                            aria-label="Buscar empleados"
                        />
                    </div>
                    <select
                        id="employee-status"
                        aria-label="Filtrar por estado"
                        value={status}
                        onChange={event => patchParams({ estado: event.target.value, page: 1 })}
                    >
                        {STATUSES.map(option => (
                            <option value={option} key={option}>
                                {option === 'ACTIVO' ? 'Activos' : option === 'INACTIVO' ? 'Inactivos' : 'Todos'}
                            </option>
                        ))}
                    </select>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note" id="employee-count" aria-live="polite">
                        {formatNumber(total)} registro(s)
                    </span>
                    <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => setOptionsOpen(true)}
                        aria-label="Configurar columnas, densidad y tamaño de pagina"
                    >
                        <Icon name="sliders" size={15} /> Ver tabla
                    </button>
                </Toolbar>

                {loading ? <LoadingBlock rows={6} /> : (error ? <AlertBox message={error} /> : (
                    rows.length > 0 ? (
                        <div className={`table-wrap density-${prefs.density}`}>
                            <table className="table">
                                <thead>
                                    <tr>
                                        {columns.map(column => {
                                            const active = sort === column.key;
                                            return (
                                                <th
                                                    scope="col"
                                                    data-col={column.key}
                                                    aria-sort={active ? (direction === 'ASC' ? 'ascending' : 'descending') : 'none'}
                                                    key={column.key}
                                                >
                                                    <button
                                                        type="button"
                                                        className="th-sort"
                                                        onClick={() => changeSort(column.key)}
                                                        aria-label={`Ordenar por ${column.label}`}
                                                    >
                                                        {column.label}{' '}
                                                        <span aria-hidden="true">{active ? (direction === 'ASC' ? '↑' : '↓') : '↕'}</span>
                                                    </button>
                                                </th>
                                            );
                                        })}
                                        <th scope="col" className="actions">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody id="employees-body">
                                    {rows.map(employee => (
                                        <tr key={employee.id}>
                                            {columns.map(column => cell(column, employee))}
                                            <td className="actions">
                                                {manage && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-secondary"
                                                        onClick={() => setEditingId(employee.id)}
                                                    >
                                                        <Icon name="sliders" size={14} /> Editar
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-secondary"
                                                    onClick={() => setDetailId(employee.id)}
                                                >
                                                    <Icon name="eye" size={14} /> Ver ficha
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState
                            iconName={search ? 'search' : 'users'}
                            title={search ? 'Sin coincidencias' : 'Sin empleados en esta vista'}
                            message={search
                                ? `Ningun empleado coincide con «${search}». Prueba otro termino o limpia la busqueda.`
                                : 'Cambia el filtro de estado o registra personal en la base de datos.'}
                            action={(
                                <>
                                    {search && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={() => { setSearchDraft(''); patchParams({ q: null, page: 1 }); }}
                                        >
                                            <Icon name="x" size={16} /> Limpiar busqueda
                                        </button>
                                    )}
                                    {manage && (
                                        <button
                                            type="button"
                                            className="btn btn-primary"
                                            onClick={() => setFormMode('create')}
                                        >
                                            <Icon name="plus" size={16} /> Registrar empleado
                                        </button>
                                    )}
                                </>
                            )}
                        />
                    )
                ))}

                {!loading && !error && (
                    <Pagination
                        page={page}
                        pageSize={prefs.pageSize}
                        total={total}
                        onPageChange={next => patchParams({ page: next })}
                        sizes={[20, 50, 100]}
                        onPageSizeChange={next => {
                            savePrefs({ ...prefs, pageSize: next });
                            patchParams({ page: 1 });
                        }}
                    />
                )}
            </div>

            <TableOptionsDialog
                open={optionsOpen}
                prefs={prefs}
                onSave={next => {
                    savePrefs(next);
                    patchParams({ page: 1 });
                }}
                onClose={() => setOptionsOpen(false)}
            />

            {formMode === 'create' && (
                <EmployeeFormDialog
                    key="create"
                    open
                    onClose={() => setFormMode(null)}
                    onSaved={reload}
                />
            )}

            {editingId && (
                <EmployeeEditLoader
                    key={editingId}
                    employeeId={editingId}
                    onClose={() => setEditingId(null)}
                    onSaved={reload}
                />
            )}

            {detailId && (
                <EmployeeDetailDialog
                    employeeId={detailId}
                    onClose={() => setDetailId(null)}
                />
            )}
        </>
    );
}

// Carga los datos del empleado antes de abrir el diálogo de edición.
function EmployeeEditLoader({ employeeId, onClose, onSaved }) {
    const [employee, setEmployee] = useState(null);
    const [salary, setSalary] = useState(null);
    const [error, setError] = useState('');

    // Consulta la ficha y el salario del empleado a editar.
    useEffect(() => {
        let active = true;
        // Peticiones a la API para obtener empleado y salario.
        Promise.all([
            PayrollApi.getEmployee(employeeId),
            PayrollApi.getSalary(employeeId).catch(() => null)
        ]).then(([employeeResponse, salaryResponse]) => {
            if (!active) return;
            try {
                const loaded = unwrap(employeeResponse, 'No se encontro el empleado.');
                setEmployee(loaded);
                const salaryData = salaryResponse ? unwrap(salaryResponse, '') : null;
                setSalary(salaryData);
            } catch (requestError) {
                setError(requestError.message || 'No se pudo cargar el empleado.');
                toast(requestError.message || 'No se pudo cargar el empleado.', 'error');
            }
        }).catch(requestError => {
            if (active) {
                setError(requestError.message || 'No se pudo cargar el empleado.');
                toast(requestError.message || 'No se pudo cargar el empleado.', 'error');
            }
        });

        return () => { active = false; };
    }, [employeeId]);

    // Muestra el error de carga si la consulta falla.
    if (error) {
        return (
            <ConfirmDialog
                open
                title="No se pudo cargar el empleado"
                message={error}
                confirmLabel="Cerrar"
                onConfirm={onClose}
                onClose={onClose}
            />
        );
    }

    // Abre el formulario de edición con los datos ya cargados.
    if (!employee) return null;

    return (
        <EmployeeFormDialog
            open
            edit
            employee={employee}
            salary={salary}
            onClose={onClose}
            onSaved={onSaved}
        />
    );
}
