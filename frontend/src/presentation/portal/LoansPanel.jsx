import { useRef, useState } from 'react';
import { Api } from '../../infrastructure/api.js';
import { formatDate, formatMoney, formatNumber, toast } from '../ui.jsx';
import PortalPanel from './PortalPanel.jsx';
import { EmptyList, StatusChip } from './PortalBits.jsx';

// Texto inicial de la cuota estimada.
const INITIAL_ESTIMATE = 'Cuota estimada: —';

// Panel de solicitudes de préstamo.
export default function LoansPanel({ data, active, onSubmitted }) {
    // Datos de préstamos del empleado.
    const loans = data.prestamos || {};
    // Solicitudes enviadas.
    const requests = loans.solicitudes || [];
    // Referencia al formulario.
    const formRef = useRef(null);
    // Estado de la cuota estimada.
    const [estimate, setEstimate] = useState(INITIAL_ESTIMATE);
    // Estado de envío de la solicitud.
    const [submitting, setSubmitting] = useState(false);

    // Calcula la cuota estimada al escribir.
    function updateEstimate() {
        const form = formRef.current;
        if (!form) return;

        const totalCents = Math.round(Number(form.elements.monto.value) * 100);
        const cuotas = Number(form.elements.cuotas.value);
        setEstimate(
            totalCents > 0 && Number.isInteger(cuotas) && cuotas > 0
                ? `Cuota estimada: ${formatMoney(Math.floor(totalCents / cuotas) / 100)}`
                : INITIAL_ESTIMATE
        );
    }

    // Envía la solicitud de préstamo.
    async function handleSubmit(event) {
        event.preventDefault();
        const form = event.currentTarget;
        setSubmitting(true);

        try {
            // Petición para registrar la solicitud.
            const result = await Api.requestLoan({
                monto: form.elements.monto.value,
                cuotas: form.elements.cuotas.value,
                motivo: form.elements.motivo.value || ''
            });
            const responseData = result && result.data;

            if (!result || !result.ok || !responseData || responseData.success !== true) {
                toast(
                    (responseData && responseData.message)
                        || 'No se pudo enviar la solicitud. Intenta de nuevo.',
                    'error',
                    'Préstamos'
                );
                return;
            }

            toast(responseData.message || 'Solicitud enviada correctamente.', 'success', 'Préstamos');
            form.reset();
            setEstimate(INITIAL_ESTIMATE);
            await onSubmitted();
        } catch (error) {
            console.warn('[Portal Prestamos]', error);
            toast('No se pudo enviar la solicitud. Intenta de nuevo.', 'error', 'Préstamos');
        } finally {
            setSubmitting(false);
        }
    }

    // Renderiza el formulario y el historial.
    return (
        <PortalPanel name="prestamos" active={active}>
            <div className="portal-section-head">
                <h2>Préstamos</h2>
                <p>Envía una solicitud y sigue la respuesta de nómina desde aquí.</p>
            </div>

            <article className="portal-card">
                <div className="portal-card-top">
                    <span className="portal-label">Nueva solicitud</span>
                    <span className="portal-note">Hasta 24 cuotas</span>
                </div>
                <form
                    id="loan-request-form"
                    className="portal-form"
                    ref={formRef}
                    onInput={updateEstimate}
                    onSubmit={handleSubmit}
                >
                    <label className="portal-field">
                        <span>Monto a solicitar</span>
                        <input className="portal-input" type="number" name="monto" min="0.01" step="0.01" inputMode="decimal" required />
                    </label>
                    <label className="portal-field">
                        <span>Número de cuotas</span>
                        <input className="portal-input" type="number" name="cuotas" min="1" max="24" step="1" defaultValue="1" inputMode="numeric" required />
                    </label>
                    <label className="portal-field">
                        <span>Motivo (opcional)</span>
                        <input className="portal-input" type="text" name="motivo" maxLength={200} placeholder="Ej. emergencia médica" />
                    </label>
                    <p className="portal-note" id="loan-estimate">{estimate}</p>
                    <button type="submit" className="portal-primary-btn" data-submit-loan disabled={submitting}>
                        Enviar solicitud
                    </button>
                </form>
            </article>

            <div className="portal-card">
                <div className="portal-card-top">
                    <span className="portal-label">Mis solicitudes</span>
                    <span className="portal-note">{formatNumber(requests.length)} registro(s)</span>
                </div>
                {requests.length ? requests.map(item => (
                    <article className="portal-loan-item" key={item.id}>
                        <div className="portal-card-top">
                            <strong>Solicitud del {formatDate(item.fecha)}</strong>
                            <StatusChip status={item.estado} />
                        </div>
                        <div className="portal-stat-list">
                            <div><span>Monto</span><strong>{formatMoney(item.monto)}</strong></div>
                            <div><span>Cuota estimada</span><strong>{formatMoney(item.cuota)}</strong></div>
                            <div>
                                <span>Cuotas</span>
                                <strong>{item.cuotas === null || item.cuotas === undefined ? '—' : item.cuotas}</strong>
                            </div>
                        </div>
                        {item.motivo ? <p className="portal-note">Motivo: {item.motivo}</p> : null}
                        {item.decision ? <p className="portal-note">Respuesta de nómina: {item.decision}</p> : null}
                    </article>
                )) : <EmptyList>Todavía no has solicitado préstamos.</EmptyList>}
            </div>
        </PortalPanel>
    );
}
