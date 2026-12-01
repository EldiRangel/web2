import { formatDate, formatMoney } from '../ui.jsx';
import PortalPanel from './PortalPanel.jsx';
import { EmptyList } from './PortalBits.jsx';

// Tarjeta reutilizable de movimientos.
function MovementList({ title, items, description }) {
    return (
        <div className="portal-card">
            <div className="portal-card-top">
                <span className="portal-label">{title}</span>
                <span className="portal-note">{items.length} registro(s)</span>
            </div>
            {items.length ? (
                <ul className="portal-list">
                    {items.map((item, index) => (
                        <li key={item.id || index}>
                            <span>
                                <strong>{item.concepto || description}</strong>
                                <small>
                                    {formatDate(item.fecha)}
                                    {item.horas ? ` · ${formatMoney(item.horas)} h` : ''}
                                </small>
                                {item.motivo ? <small>{item.motivo}</small> : null}
                            </span>
                            <b>{formatMoney(item.monto)}</b>
                        </li>
                    ))}
                </ul>
            ) : <EmptyList>No hay {description.toLowerCase()} aprobados en este periodo.</EmptyList>}
        </div>
    );
}

// Panel con el detalle de movimientos.
export default function MovementsPanel({ data, active }) {
    // Movimientos del empleado.
    const movements = data.movimientos || {};
    // Préstamos del empleado.
    const loans = data.prestamos || {};
    // Bonos aprobados.
    const bonuses = movements.bonos || [];
    // Horas extra aprobadas.
    const overtime = movements.horasExtras || [];
    // Registros de tiempo.
    const time = movements.tiempo || [];
    // Préstamos activos.
    const activeLoans = loans.lista || [];

    // Renderiza las listas de movimientos.
    return (
        <PortalPanel name="movimientos" active={active}>
            <div className="portal-section-head">
                <h2>Movimientos</h2>
                <p>Detalle de lo que se ha aprobado para tu nómina.</p>
            </div>

            <MovementList title="Bonos" items={bonuses} description="Bonos" />
            <MovementList title="Horas extra" items={overtime} description="Horas extra" />
            <MovementList title="Control de tiempo" items={time} description="Registros de tiempo" />

            <div className="portal-card">
                <div className="portal-card-top">
                    <span className="portal-label">Préstamos</span>
                    <span className="portal-note">{loans.activos} activo(s)</span>
                </div>
                {activeLoans.length ? (
                    <ul className="portal-list">
                        {activeLoans.map(loan => (
                            <li key={loan.id}>
                                <span>
                                    <strong>Préstamo {formatDate(loan.inicio)}</strong>
                                    <small>Cuota {formatMoney(loan.cuota)} · {loan.estado}</small>
                                </span>
                                <b>{formatMoney(loan.saldo)}</b>
                            </li>
                        ))}
                    </ul>
                ) : <EmptyList>No tienes préstamos activos.</EmptyList>}
            </div>
        </PortalPanel>
    );
}
