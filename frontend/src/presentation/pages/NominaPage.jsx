import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Api, PayrollApi, unwrap } from '../../infrastructure/api.js';
import { routePath } from '../../app/navigation.js';
import { useSession } from '../../infrastructure/session.jsx';
import { Badge, Icon, formatDate, formatDateTime, formatMoney, formatNumber, humanize, toast } from '../ui.jsx';
import { AlertBox, ConfirmDialog, LoadingBlock, PageHeader, Toolbar } from '../components.jsx';
import { periodLabel } from '../../infrastructure/periods.js';

// Componente principal de la pantalla de nómina definitiva.
export default function NominaPage() {
    const { periods, selectedPeriod, setSelectedPeriod, reloadPeriods } = useOutletContext();
    const { manage, canClose } = useSession();
    const [status, setStatus] = useState(null);
    const [statusError, setStatusError] = useState('');
    const [loading, setLoading] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [busy, setBusy] = useState('');

    // Código del periodo seleccionado.
    const periodo = selectedPeriod ? selectedPeriod.code : '';

    // Consulta el estado de la nómina del periodo elegido.
    useEffect(() => {
        if (!periodo) {
            setStatus(null);
            setStatusError('');
            return undefined;
        }

        let active = true;
        setLoading(true);
        setStatusError('');

        // Petición a la API para consultar el estado de la nómina.
        PayrollApi.getNominalStatus({ periodo }).then(response => {
            if (!active) return;
            try {
                setStatus(unwrap(response, 'No se pudo consultar la nomina definitiva.'));
            } catch (error) {
                setStatus(null);
                setStatusError(error.message);
            } finally {
                setLoading(false);
            }
        }).catch(error => {
            if (active) {
                setStatus(null);
                setStatusError(error.message || 'No se pudo consultar la nomina definitiva.');
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [periodo]);

    // Indica si la nómina está cerrada y si se puede cerrar.
    const closed = Boolean(status && status.estado === 'CERRADA');
    const readyToClose = Boolean(canClose && status && status.calculada && status.estado !== 'CERRADA');

    // Cierra definitivamente la nómina del periodo.
    const close = async () => {
        if (!periodo) return;

        setBusy('close');
        try {
            // Petición a la API para cerrar la nómina.
            unwrap(
                await PayrollApi.closePayroll({ periodo }),
                'No se pudo cerrar la nomina.'
            );
            toast(`Nomina ${periodo} cerrada correctamente.`, 'success');
            setConfirmOpen(false);
            await reloadPeriods();
        } catch (error) {
            toast(error.message || 'No se pudo cerrar la nomina.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Descarga el reporte PDF de la nómina.
    const downloadReport = async () => {
        setBusy('report');
        try {
            // Petición a la API para generar el reporte.
            const result = await Api.downloadPayrollReport({ periodo });
            if (!result.ok) {
                throw new Error(result.message || 'No se pudo generar el reporte.');
            }
            toast(`Reporte de ${periodo} descargado.`, 'success');
        } catch (error) {
            toast(error.message || 'No se pudo generar el reporte.', 'error');
        } finally {
            setBusy('');
        }
    };

    // Botones de reporte y cierre del encabezado.
    const actions = (
        <>
            {status && status.calculada && (
                <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={downloadReport}
                    disabled={Boolean(busy)}
                >
                    <Icon name="download" size={16} /> Reporte PDF
                </button>
            )}
            {readyToClose && (
                <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setConfirmOpen(true)}
                >
                    <Icon name="lock" size={16} /> Cerrar nomina
                </button>
            )}
        </>
    );

    // Renderiza selector de periodo, estado, totales y confirmación de cierre.
    return (
        <>
            <PageHeader
                actions={actions}
            />

            <div className="card">
                <Toolbar>
                    <label className="toolbar-note" htmlFor="nomina-period">Periodo</label>
                    <select
                        id="nomina-period"
                        aria-label="Periodo de nomina definitiva"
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
                    {status && <Badge value={status.estado} />}
                </Toolbar>

                {loading ? <LoadingBlock rows={5} /> : (status ? (
                    <div className="card-body">
                        <div className="status-hero">
                            <span className="status-hero-icon">
                                <Icon
                                    name={closed ? 'checkCircle' : status.calculada ? 'lock' : 'calculator'}
                                    size={24}
                                />
                            </span>
                            <div>
                                <h3>
                                    {closed ? 'Nomina cerrada' : status.calculada ? 'Lista para cierre' : 'Periodo abierto'}
                                </h3>
                                <p>
                                    {status.calculada
                                        ? `Calculada ${formatDateTime(status.calculadaEn)}${status.cerradaEn ? ` · Cerrada ${formatDateTime(status.cerradaEn)}` : ''}`
                                        : 'La prenomina debe calcularse antes de cerrar la nomina definitiva.'}
                                </p>
                            </div>
                            <Badge value={status.estado} />
                        </div>

                        <div className="timeline">
                            <div className="timeline-step is-done">
                                <span className="timeline-dot">1</span>
                                <span>Periodo</span>
                            </div>
                            <div className={`timeline-step ${status.calculada ? 'is-done' : 'is-current'}`}>
                                <span className="timeline-dot">2</span>
                                <span>Prenomina calculada</span>
                            </div>
                            <div className={`timeline-step ${closed ? 'is-done' : (status.calculada ? 'is-current' : '')}`}>
                                <span className="timeline-dot">3</span>
                                <span>Nomina cerrada</span>
                            </div>
                        </div>

                        {status.totales && (
                            <div className="totals-grid mt-3">
                                {[
                                    ['Salario base', 'salarioBase', ''],
                                    ['Bonos', 'bonos', ''],
                                    ['Horas extra', 'horasExtras', ''],
                                    ['Total bruto', 'percepciones', 'is-primary'],
                                    ['Deducciones', 'deducciones', 'is-danger'],
                                    ['Neto a pagar', 'neto', 'is-success']
                                ].map(([label, key, tone]) => (
                                    <div className={`total-tile ${tone}`} key={key}>
                                        <span>{label}</span>
                                        <strong>{formatMoney(status.totales[key])}</strong>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="detail-list mt-3">
                            <div className="detail-item">
                                <span>Tipo de periodo</span>
                                <strong>{humanize(status.periodoInfo.tipo)}</strong>
                            </div>
                            <div className="detail-item">
                                <span>Inicio</span>
                                <strong>{formatDate(status.periodoInfo.inicio)}</strong>
                            </div>
                            <div className="detail-item">
                                <span>Fin</span>
                                <strong>{formatDate(status.periodoInfo.fin)}</strong>
                            </div>
                            <div className="detail-item">
                                <span>Fecha de pago</span>
                                <strong>{formatDate(status.periodoInfo.fechaPago)}</strong>
                            </div>
                            <div className="detail-item">
                                <span>Run</span>
                                <strong>
                                    {status.run
                                        ? `#${status.run.numero} · ${humanize(status.run.estado)}`
                                        : '—'}
                                </strong>
                            </div>
                            <div className="detail-item">
                                <span>Pagos generados</span>
                                <strong>{formatNumber(status.pagosGenerados)}</strong>
                            </div>
                        </div>

                        {!status.calculada && (
                            <>
                                <AlertBox
                                    type="warning"
                                    message="Primero calcula la prenomina del periodo. Al cerrar la nomina definitiva ya no se podra recalcular."
                                />
                                <Link className="btn btn-primary" to={routePath('prenomina')}>
                                    <Icon name="calculator" size={16} /> Ir a la prenomina
                                </Link>
                            </>
                        )}

                        {status.calculada && !closed && manage && !canClose && (
                            <AlertBox
                                type="info"
                                message="Solo el perfil administrador puede cerrar la nomina definitiva."
                            />
                        )}

                        {closed && (
                            <AlertBox
                                type="success"
                                message="El periodo quedo cerrado correctamente. Los recibos y el reporte estan disponibles en PDF."
                            />
                        )}
                    </div>
                ) : (
                    <div className="card-body">
                        <AlertBox message={statusError || 'No se pudo consultar el periodo.'} />
                    </div>
                ))}
            </div>

            <ConfirmDialog
                open={confirmOpen}
                title={`Cerrar nomina ${periodo}`}
                message="El cierre es definitivo: se generara la nomina definitiva del periodo y no se podra recalcular. Verifica que los montos, bonos y deducciones sean correctos."
                confirmLabel="Cerrar nomina"
                requireCheckbox
                checkboxLabel="Confirmo que revise la prenomina y entiendo que el cierre es irreversible."
                busy={busy === 'close'}
                onConfirm={close}
                onClose={() => setConfirmOpen(false)}
            />
        </>
    );
}
