
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { useSession } from '../../infrastructure/session.jsx';
import { Badge, EmptyState, Icon, formatDateTime, formatMoney, formatNumber, humanize, initials, toast } from '../ui.jsx';
import { AlertBox, ConfirmDialog, LoadingBlock, PageHeader, Toolbar } from '../components.jsx';
import { periodLabel } from '../../infrastructure/periods.js';

// Muestra el detalle de conceptos aplicados a un empleado.
function ConceptDetail({ lines }) {
    const rows = lines || [];
    // Aviso cuando el empleado no tiene conceptos detallados.
    if (rows.length === 0) {
        return <div className="concept-empty">Sin conceptos detallados.</div>;
    }

    // Tabla con los conceptos aplicados al cálculo.
    return (
        <div className="detail-inner">
            <div className="detail-title"><Icon name="receipt" size={15} /> Conceptos aplicados</div>
            <table className="concept-table">
                <thead>
                    <tr>
                        <th>Concepto</th>
                        <th>Tipo</th>
                        <th className="num">Cantidad</th>
                        <th className="num">Tarifa</th>
                        <th className="num">Importe</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((line, index) => (
                        <tr key={`${line.codigoConcepto}-${index}`}>
                            <td>
                                <span className="mono">{line.codigoConcepto}</span>
                                <span className="muted"> · {line.concepto}</span>
                            </td>
                            <td>
                                <span className={`concept-type ${line.tipo === 'DEDUCCION' ? 'deduccion' : 'percepcion'}`}>
                                    {humanize(line.tipo)}
                                </span>
                            </td>
                            <td className="num">{formatNumber(line.cantidad)}</td>
                            <td className="num">{formatMoney(line.tarifa)}</td>
                            <td className="num money">{formatMoney(line.importe)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// Componente principal de la pantalla de prenómina.
export default function PrenominaPage() {
    const { periods, selectedPeriod, setSelectedPeriod, reloadPeriods } = useOutletContext();
    const { manage } = useSession();
    const [detail, setDetail] = useState(null);
    const [detailError, setDetailError] = useState('');
    const [loading, setLoading] = useState(false);
    const [expanded, setExpanded] = useState(() => new Set());
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [busy, setBusy] = useState('');

    // Periodo activo y bandera de periodo cerrado.
    const periodo = selectedPeriod ? selectedPeriod.code : '';
    const closed = Boolean(selectedPeriod && selectedPeriod.status === 'CERRADO');

    // Consulta la prenómina calculada del periodo seleccionado.
    useEffect(() => {
        if (!periodo) {
            setDetail(null);
            setDetailError('');
            return undefined;
        }

        let active = true;
        setLoading(true);
        setDetailError('');
        setExpanded(new Set());

        // Petición a la API para obtener la prenómina.
        PayrollApi.getPayroll({ periodo }).then(response => {
            if (!active) return;
            try {
                setDetail(unwrap(response, 'No se pudo consultar la prenomina.'));
            } catch (error) {
                setDetail(null);
                setDetailError(error.message);
            } finally {
                setLoading(false);
            }
        }).catch(error => {
            if (active) {
                setDetail(null);
                setDetailError(error.message || 'No se pudo consultar la prenomina.');
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [periodo]);

    // Expande o contrae el detalle de un empleado.
    const toggleRow = employeeId => {
        setExpanded(previous => {
            const next = new Set(previous);
            if (next.has(employeeId)) next.delete(employeeId);
            else next.add(employeeId);
            return next;
        });
    };

    // Calcula o recalcula la prenómina del periodo.
    const calculate = async () => {
        if (!periodo) {
            toast('Selecciona un periodo para calcular.', 'warning');
            return;
        }
        if (closed) {
            toast('El periodo esta cerrado; no se puede recalcular.', 'warning');
            return;
        }

        setBusy('calculate');
        try {
            // Petición a la API para calcular la prenómina.
            const result = unwrap(
                await PayrollApi.calculatePayroll({ periodo }),
                'No se pudo calcular la prenomina.'
            );
            toast(
                `Prenomina ${periodo} calculada para ${formatNumber(result.lineas ? result.lineas.length : 0)} empleado(s).`,
                'success'
            );
            setConfirmOpen(false);
            await reloadPeriods();
        } catch (error) {
            toast(error.message || 'No se pudo calcular la prenomina.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Descarga el reporte general o el recibo de un empleado.
    const download = async (kind, employeeId = null) => {
        setBusy(`${kind}-${employeeId || 'general'}`);
        try {
            // Petición a la API para generar el documento PDF.
            const result = kind === 'report'
                ? await Api.downloadPayrollReport({ periodo })
                : await Api.downloadReceipt({ periodo, empleadoId: employeeId });

            if (!result.ok) {
                throw new Error(result.message || (kind === 'report'
                    ? 'No se pudo generar el reporte.'
                    : 'No se pudo generar el recibo.'));
            }
            toast(kind === 'report'
                ? `Reporte de ${periodo} descargado.`
                : 'Recibo PDF descargado.', 'success');
        } catch (error) {
            toast(error.message || 'No se pudo generar el documento.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Botones de descarga y cálculo del encabezado.
    const actions = (
        <>
            {detail && (
                <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => download('report')}
                    disabled={Boolean(busy)}
                >
                    <Icon name="download" size={16} /> Reporte PDF
                </button>
            )}
            {manage && periodo && !closed && (
                <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setConfirmOpen(true)}
                >
                    <Icon name="calculator" size={16} /> Calcular prenomina
                </button>
            )}
        </>
    );

    // Renderiza selector de periodo, totales, tabla y confirmación de cálculo.
    return (
        <>
            <PageHeader
                actions={actions}
            />

            <div className="card">
                <Toolbar>
                    <label className="toolbar-note" htmlFor="prenomina-period">Periodo</label>
                    <select
                        id="prenomina-period"
                        aria-label="Periodo de prenomina"
                        value={periodo}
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

                {loading ? <LoadingBlock rows={6} /> : (detail ? (
                    <>
                        <div className="card-body">
                            <div className="status-hero mb-2">
                                <span className="status-hero-icon"><Icon name="calculator" size={24} /></span>
                                <div>
                                    <h3>Nomina del periodo {detail.periodo}</h3>
                                    <p>
                                        Run #{detail.run.numero} · {humanize(detail.run.estado)} ·
                                        {' '}Calculada {formatDateTime(detail.run.calculadaEn)}
                                        {detail.run.cerradaEn && ` · Cerrada ${formatDateTime(detail.run.cerradaEn)}`}
                                    </p>
                                </div>
                                <Badge value={selectedPeriod ? selectedPeriod.status : detail.run.estado} />
                            </div>

                            <div className="totals-grid mb-2">
                                {[
                                    ['Salario base', 'salarioBase', ''],
                                    ['Bonos', 'bonos', ''],
                                    ['Horas extra', 'horasExtras', ''],
                                    ['Otras percepciones', 'otrasPercepciones', ''],
                                    ['Total bruto', 'percepciones', 'is-primary'],
                                    ['Deducciones', 'deducciones', 'is-danger'],
                                    ['Neto a pagar', 'neto', 'is-success']
                                ].map(([label, key, tone]) => (
                                    <div className={`total-tile ${tone}`} key={key}>
                                        <span>{label}</span>
                                        <strong>{formatMoney((detail.totales || {})[key])}</strong>
                                    </div>
                                ))}
                            </div>

                            <AlertBox
                                type="info"
                                message="La prenomina es repetible mientras el periodo no este cerrado. Al recalcular se reemplaza el resultado anterior y se incluyen solo bonos, horas extra y tiempos aprobados."
                            />
                        </div>

                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Empleado</th>
                                        <th className="num">Salario base</th>
                                        <th className="num">Otros ingresos</th>
                                        <th className="num">Bruto</th>
                                        <th className="num">Deducciones</th>
                                        <th className="num">Neto</th>
                                        <th className="actions">Recibo</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {(detail.resultados || []).map(result => {
                                        const id = result.empleadoId;
                                        const open = expanded.has(id);
                                        return (
                                            <FragmentRow
                                                key={id}
                                                result={result}
                                                open={open}
                                                onToggle={() => toggleRow(id)}
                                                onReceipt={() => download('receipt', id)}
                                                receiptBusy={busy === `receipt-${id}`}
                                            />
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td>Totales</td>
                                        <td className="num">{formatMoney((detail.totales || {}).salarioBase)}</td>
                                        <td className="num">
                                            {formatMoney((detail.totales || {}).percepciones - (detail.totales || {}).salarioBase)}
                                        </td>
                                        <td className="num">{formatMoney((detail.totales || {}).percepciones)}</td>
                                        <td className="num">{formatMoney((detail.totales || {}).deducciones)}</td>
                                        <td className="num">{formatMoney((detail.totales || {}).neto)}</td>
                                        <td colSpan="2" />
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </>
                ) : (
                    <div className="card-body">
                        <AlertBox
                            type="warning"
                            message={detailError || 'No hay una prenomina calculada para el periodo seleccionado.'}
                        />
                        <EmptyState
                            iconName="calculator"
                            title="Sin prenomina calculada"
                            message={closed
                                ? 'Este periodo esta cerrado y no tiene resultados disponibles.'
                                : 'Genera la prenomina para ver salarios, deducciones de ley y neto por empleado.'}
                            action={manage && !closed && periodo ? (
                                <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={() => setConfirmOpen(true)}
                                >
                                    <Icon name="calculator" size={16} /> Calcular ahora
                                </button>
                            ) : null}
                        />
                    </div>
                ))}

                <ConfirmDialog
                    open={confirmOpen}
                    title={`Calcular prenomina ${periodo}`}
                    message="Se calcularan los salarios, bonos, horas extra, prestamos y deducciones de ley del periodo. Si ya existe un calculo, sera reemplazado."
                    confirmLabel="Calcular"
                    tone="primary"
                    busy={busy === 'calculate'}
                    onConfirm={calculate}
                    onClose={() => setConfirmOpen(false)}
                />
            </div>
        </>
    );
}

// Fila de empleado con su fila de detalle desplegable.
function FragmentRow({ result, open, onToggle, onReceipt, receiptBusy }) {
    // Renderiza la fila de totales y la fila de conceptos expandida.
    return (
        <>
            <tr
                className={`payroll-row ${open ? 'is-open' : ''}`}
                data-row={result.empleadoId}
                onClick={event => {
                    if (event.target.closest('button')) return;
                    onToggle();
                }}
            >
                <td>
                    <div className="cell-person">
                        <span className="avatar avatar-sm">{initials(result.nombre)}</span>
                        <div className="cell-person-text">
                            <strong>{result.nombre}</strong>
                            <span>{result.codigo}</span>
                        </div>
                    </div>
                </td>
                <td className="num">{formatMoney(result.salarioBase)}</td>
                <td className="num">{formatMoney(result.percepciones - result.salarioBase)}</td>
                <td className="num money-strong">{formatMoney(result.percepciones)}</td>
                <td className="num">{formatMoney(result.deducciones)}</td>
                <td className="num money-strong">{formatMoney(result.neto)}</td>
                <td className="actions">
                    <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={event => { event.stopPropagation(); onReceipt(); }}
                        disabled={receiptBusy}
                        title="Descargar recibo PDF"
                        aria-label={`Descargar recibo de ${result.nombre}`}
                    >
                        <Icon name="download" size={14} />
                    </button>
                </td>
                <td className="actions">
                    <span className="chevron">
                        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
                    </span>
                </td>
            </tr>
            <tr className="detail-row" data-detail={result.empleadoId} hidden={!open}>
                <td colSpan="8"><ConceptDetail lines={result.lineas} /></td>
            </tr>
        </>
    );
}
