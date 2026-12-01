import { formatDate, formatMoney, initials } from '../ui.jsx';
import { periodLabel } from './helpers.js';
import PortalPanel from './PortalPanel.jsx';
import { StatusChip } from './PortalBits.jsx';

// Resumen general de la cuenta del empleado.
export default function SummaryPanel({
    data,
    active,
    onRefresh,
    refreshing,
    onDownload,
    downloadingPeriod
}) {
    // Datos del resumen.
    const employee = data.empleado || {};
    // Último recibo de nómina.
    const receipt = data.ultimoRecibo;
    // Salario vigente.
    const salary = data.salario;
    // Préstamos del empleado.
    const loans = data.prestamos || {};
    // Totales del periodo.
    const totals = data.totalesPeriodo || {};

    // Renderiza el resumen del empleado.
    return (
        <PortalPanel name="resumen" active={active}>
            <div className="portal-hero">
                <div className="portal-hero-head">
                    <span className="portal-avatar">{initials(employee.nombre)}</span>
                    <div className="portal-hero-text">
                        <span className="portal-eyebrow">Hola,</span>
                        <h1>{employee.nombre}</h1>
                        <p>{employee.codigo} · {employee.puesto || 'Colaborador'}</p>
                    </div>
                    <button
                        type="button"
                        className="portal-icon-btn portal-refresh"
                        data-refresh
                        aria-label="Actualizar datos"
                        title="Actualizar datos"
                        disabled={refreshing}
                        onClick={onRefresh}
                    >
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                        </svg>
                    </button>
                </div>
                <div className="portal-hero-meta">
                    <StatusChip status={employee.estado} />
                    <span>{employee.departamento || 'Sin departamento'}</span>
                    <span>Desde {formatDate(employee.fechaIngreso)}</span>
                </div>
            </div>

            <div className="portal-card portal-highlight">
                <div className="portal-card-top">
                    <span className="portal-label">Último pago registrado</span>
                    {receipt ? <StatusChip status={receipt.estadoPeriodo} /> : null}
                </div>
                {receipt ? (
                    <>
                        <strong className="portal-amount">{formatMoney(receipt.neto)}</strong>
                        <span className="portal-amount-note">Neto · {periodLabel(receipt.periodo)}</span>
                        <div className="portal-mini-grid">
                            <div>
                                <span>Percepciones</span>
                                <strong>{formatMoney(receipt.percepciones)}</strong>
                            </div>
                            <div>
                                <span>Deducciones</span>
                                <strong>{formatMoney(receipt.deducciones)}</strong>
                            </div>
                        </div>
                        <button
                            type="button"
                            className="portal-primary-btn"
                            data-download-period={receipt.periodo}
                            disabled={downloadingPeriod === receipt.periodo}
                            onClick={() => onDownload(receipt.periodo)}
                        >
                            Descargar recibo PDF
                        </button>
                    </>
                ) : (
                    <>
                        <strong className="portal-amount portal-amount-empty">Sin recibo disponible</strong>
                        <span className="portal-amount-note">Todavía no hay una nómina calculada para tu cuenta.</span>
                    </>
                )}
            </div>

            <div className="portal-grid">
                <div className="portal-card">
                    <span className="portal-label">Salario vigente</span>
                    <strong className="portal-value">{salary ? formatMoney(salary.monto) : '—'}</strong>
                    <span className="portal-note">{salary ? `Desde ${formatDate(salary.vigenteDesde)}` : 'No registrado'}</span>
                    {salary && salary.concepto ? <span className="portal-note">{salary.concepto}</span> : null}
                </div>
                <div className="portal-card">
                    <span className="portal-label">Préstamos activos</span>
                    <strong className="portal-value">{loans.activos}</strong>
                    <span className="portal-note">Saldo {formatMoney(loans.saldoTotal)}</span>
                    <span className="portal-note">Cuota {formatMoney(loans.cuotaTotal)}</span>
                    <span className="portal-note">{loans.pendientes} solicitud(es) pendiente(s)</span>
                </div>
            </div>

            <div className="portal-card">
                <div className="portal-card-top">
                    <span className="portal-label">Este periodo</span>
                    <span className="portal-note">{periodLabel(data.periodoActual)}</span>
                </div>
                <div className="portal-stat-list">
                    <div><span>Bonos aprobados</span><strong>{formatMoney(totals.bonos)}</strong></div>
                    <div><span>Horas extra</span><strong>{formatMoney(totals.horasExtras)}</strong></div>
                    <div><span>Horas registradas</span><strong>{formatMoney(totals.horasTrabajadas)}</strong></div>
                    <div><span>Cuotas de préstamo</span><strong>{formatMoney(loans.cuotaTotal)}</strong></div>
                </div>
            </div>
        </PortalPanel>
    );
}
