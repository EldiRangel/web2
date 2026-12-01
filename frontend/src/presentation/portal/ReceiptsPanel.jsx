import { formatDate, formatMoney } from '../ui.jsx';
import { periodLabel } from './helpers.js';
import PortalPanel from './PortalPanel.jsx';
import { EmptyList, StatusChip } from './PortalBits.jsx';

// Lista los recibos del empleado.
export default function ReceiptsPanel({ data, active, onDownload, downloadingPeriod }) {
    // Recibos disponibles.
    const items = data.recibos || [];

    // Renderiza las tarjetas de recibos.
    return (
        <PortalPanel name="recibos" active={active}>
            <div className="portal-section-head">
                <h2>Mis recibos</h2>
                <p>Descarga los comprobantes de pago disponibles.</p>
            </div>

            {items.length ? items.map(receipt => (
                <article className="portal-card portal-receipt" key={receipt.periodo}>
                    <div className="portal-card-top">
                        <div>
                            <strong>{periodLabel(receipt.periodo)}</strong>
                            <span className="portal-note">Pago {formatDate(receipt.fechaPago)}</span>
                        </div>
                        <StatusChip status={receipt.estadoPeriodo} />
                    </div>
                    <div className="portal-receipt-net">
                        <span>Neto recibido</span>
                        <strong>{formatMoney(receipt.neto)}</strong>
                    </div>
                    <button
                        type="button"
                        className="portal-secondary-btn"
                        data-download-period={receipt.periodo}
                        disabled={downloadingPeriod === receipt.periodo}
                        onClick={() => onDownload(receipt.periodo)}
                    >
                        Descargar PDF
                    </button>
                </article>
            )) : <EmptyList>Aún no hay recibos generados para tu cuenta.</EmptyList>}
        </PortalPanel>
    );
}
