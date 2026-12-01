import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { Badge, Icon, formatDateTime, formatMoney, formatNumber, humanize, initials, toast } from '../ui.jsx';
import { AlertBox, PageHeader, Toolbar } from '../components.jsx';
import { periodLabel } from '../../infrastructure/periods.js';

// Componente principal de la pantalla de reportes.
export default function ReportesPage() {
    const { periods, selectedPeriod, setSelectedPeriod } = useOutletContext();
    const [detail, setDetail] = useState(null);
    const [detailError, setDetailError] = useState('');
    const [loading, setLoading] = useState(false);
    const [employeeId, setEmployeeId] = useState('');
    const [busy, setBusy] = useState('');

    // Consulta la nómina calculada del periodo seleccionado.
    useEffect(() => {
        if (!selectedPeriod) {
            setDetail(null);
            setDetailError('');
            return undefined;
        }

        let active = true;
        setLoading(true);
        setDetailError('');

        // Petición a la API para obtener los resultados de la nómina.
        PayrollApi.getPayroll({ periodo: selectedPeriod.code })
            .then(response => {
                if (!active) return;
                try {
                    const payload = unwrap(response, 'No se pudo consultar la nómina del periodo.');
                    setDetail(payload);
                    const rows = (payload && payload.resultados) || [];
                    setEmployeeId(previous => (
                        rows.some(row => String(row.empleadoId) === String(previous))
                            ? previous
                            : (rows[0] ? String(rows[0].empleadoId) : '')
                    ));
                } catch (error) {
                    setDetail(null);
                    setDetailError(error.message);
                } finally {
                    setLoading(false);
                }
            })
            .catch(error => {
                if (active) {
                    setDetail(null);
                    setDetailError(error.message || 'No se pudo consultar la nómina del periodo.');
                    setLoading(false);
                }
            });

        return () => { active = false; };
    }, [selectedPeriod]);

    // Empleados y totales extraídos de la nómina consultada.
    const employees = (detail && detail.resultados) || [];
    const totals = (detail && detail.totales) || null;

    // Descarga el reporte general o el recibo de un empleado.
    const download = async (kind, targetId) => {
        const periodo = selectedPeriod && selectedPeriod.code;
        if (!periodo) {
            toast('Selecciona un periodo para generar el documento.', 'warning');
            return;
        }

        setBusy(`${kind}-${targetId || 'general'}`);
        try {
            // Petición a la API para generar el documento PDF.
            const result = kind === 'report'
                ? await Api.downloadPayrollReport({ periodo })
                : await Api.downloadReceipt({ periodo, empleadoId: targetId });

            if (!result.ok) throw new Error(result.message || 'No se pudo generar el documento.');
            toast(kind === 'report' ? 'Reporte descargado correctamente.' : 'Recibo descargado correctamente.', 'success');
        } catch (error) {
            toast(error.message || 'No se pudo generar el documento.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Renderiza resumen, tarjetas de descarga y detalle por empleado.
    return (
        <>
            <PageHeader />

            <div className="card">
                <Toolbar>
                    <label className="toolbar-note" htmlFor="report-period">Periodo</label>
                    <select
                        id="report-period"
                        aria-label="Periodo del reporte"
                        value={selectedPeriod ? selectedPeriod.code : ''}
                        onChange={event => {
                            const period = periods.find(item => item.code === event.target.value);
                            if (period) setSelectedPeriod(period);
                        }}
                    >
                        {periods.length === 0 && <option value="">Sin periodos disponibles</option>}
                        {periods.map(period => (
                            <option value={period.code} key={period.code}>{periodLabel(period)}</option>
                        ))}
                    </select>
                    <div className="toolbar-spacer" />
                    {selectedPeriod && <Badge value={selectedPeriod.status} />}
                </Toolbar>
                <div className="card-body">
                    {loading ? <p className="muted">Consultando la nómina del periodo...</p> : (detail ? (
                        <>
                            <div className="status-hero">
                                <span className="status-hero-icon"><Icon name="receipt" size={24} /></span>
                                <div>
                                    <h3>Nómina calculada del periodo {detail.periodo}</h3>
                                    <p>
                                        Run #{detail.run.numero} · {humanize(detail.run.estado)} ·{' '}
                                        {formatNumber(employees.length)} empleado(s)
                                    </p>
                                </div>
                                <Badge value={selectedPeriod ? selectedPeriod.status : detail.run.estado} />
                            </div>
                            {totals && (
                                <div className="totals-grid mt-3">
                                    <div className="total-tile">
                                        <span>Percepciones</span>
                                        <strong>{formatMoney(totals.percepciones)}</strong>
                                    </div>
                                    <div className="total-tile is-danger">
                                        <span>Deducciones</span>
                                        <strong>{formatMoney(totals.deducciones)}</strong>
                                    </div>
                                    <div className="total-tile is-success">
                                        <span>Neto</span>
                                        <strong>{formatMoney(totals.neto)}</strong>
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <AlertBox
                            type="warning"
                            message={detailError || 'No hay una nómina calculada para este periodo.'}
                        />
                    ))}
                </div>
            </div>

            <div className="grid-2 mt-3">
                <div className="card">
                    <div className="card-header">
                        <div>
                            <h2>Reporte general</h2>
                            <p>Consolidado de todos los empleados del periodo.</p>
                        </div>
                        <Icon name="chart" size={20} />
                    </div>
                    <div className="card-body">
                        <p className="muted mb-2">
                            Incluye percepciones, deducciones y neto por empleado, además de los totales
                            del periodo.
                        </p>
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => download('report')}
                            disabled={!detail || busy === 'report-general'}
                        >
                            <Icon name="download" size={16} />
                            {busy === 'report-general' ? 'Generando...' : 'Descargar reporte PDF'}
                        </button>
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <div>
                            <h2>Recibo individual</h2>
                            <p>Documento de pago para un empleado específico.</p>
                        </div>
                        <Icon name="receipt" size={20} />
                    </div>
                    <div className="card-body">
                        <div className="field mb-2">
                            <label htmlFor="report-employee">Empleado</label>
                            <select
                                id="report-employee"
                                value={employeeId}
                                disabled={employees.length === 0}
                                onChange={event => setEmployeeId(event.target.value)}
                            >
                                {employees.length === 0 && <option value="">Sin recibos disponibles</option>}
                                {employees.map(employee => (
                                    <option value={employee.empleadoId} key={employee.empleadoId}>
                                        {employee.codigo} — {employee.nombre}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => download('receipt', employeeId)}
                            disabled={employees.length === 0 || busy === `receipt-${employeeId}`}
                        >
                            <Icon name="download" size={16} />
                            {busy === `receipt-${employeeId}` ? 'Generando...' : 'Descargar recibo PDF'}
                        </button>
                    </div>
                </div>
            </div>

            {detail && (
                <div className="card mt-3">
                    <div className="card-header">
                        <div>
                            <h2>Detalle por empleado</h2>
                            <p>Resumen de los recibos generados en el periodo.</p>
                        </div>
                        <span className="toolbar-note">{formatNumber(employees.length)} recibo(s)</span>
                    </div>
                    <div className="table-wrap">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    <th className="num">Salario base</th>
                                    <th className="num">Bruto</th>
                                    <th className="num">Deducciones</th>
                                    <th className="num">Neto</th>
                                    <th className="actions">Recibo</th>
                                </tr>
                            </thead>
                            <tbody>
                                {employees.map(employee => (
                                    <tr key={employee.empleadoId}>
                                        <td>
                                            <div className="cell-person">
                                                <span className="avatar avatar-sm">{initials(employee.nombre)}</span>
                                                <div className="cell-person-text">
                                                    <strong>{employee.nombre}</strong>
                                                    <span>{employee.codigo}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="num">{formatMoney(employee.salarioBase)}</td>
                                        <td className="num">{formatMoney(employee.percepciones)}</td>
                                        <td className="num">{formatMoney(employee.deducciones)}</td>
                                        <td className="num money-strong">{formatMoney(employee.neto)}</td>
                                        <td className="actions">
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-secondary"
                                                onClick={() => download('receipt', employee.empleadoId)}
                                                disabled={busy === `receipt-${employee.empleadoId}`}
                                            >
                                                <Icon name="download" size={14} /> PDF
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
            {detail && detail.run && (detail.run.fechaEjecucion || detail.run.fecha) && (
                <p className="muted mt-2">
                    Última ejecución: {formatDateTime(detail.run.fechaEjecucion || detail.run.fecha)}
                </p>
            )}
        </>
    );
}
