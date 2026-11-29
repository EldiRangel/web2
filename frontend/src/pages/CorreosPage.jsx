import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Api, unwrap } from '../api.js';
import { Badge, EmptyState, Icon, formatDateTime, formatNumber, humanize } from '../ui.jsx';
import { AlertBox, LoadingBlock, PageHeader, Pagination, Toolbar } from '../components.jsx';

const STATUSES = ['TODOS', 'PENDIENTE', 'ENVIADO', 'FALLIDO'];
const DEFAULT_PAGE_SIZE = 20;

function readPositive(value, fallback = 1) {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

export default function CorreosPage() {
    const [params, setParams] = useSearchParams();
    const status = STATUSES.includes(params.get('correo')) ? params.get('correo') : 'TODOS';
    const page = readPositive(params.get('mailPage'));
    const pageSize = [20, 50, 100].includes(Number(params.get('mailSize')))
        ? Number(params.get('mailSize'))
        : DEFAULT_PAGE_SIZE;

    const [rows, setRows] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');

        Api.listMailOutbox({
            estado: status === 'TODOS' ? null : status,
            limite: pageSize,
            offset: (page - 1) * pageSize,
            paginado: true
        }).then(response => {
            if (!active) return;
            try {
                const payload = unwrap(response, 'No se pudo consultar la cola de correos.') || {};
                setRows(payload.rows || []);
                setTotal(Number(payload.total) || 0);
            } catch (requestError) {
                setRows([]);
                setTotal(0);
                setError(requestError.message || 'No se pudo consultar la cola de correos.');
            } finally {
                setLoading(false);
            }
        }).catch(requestError => {
            if (active) {
                setRows([]);
                setTotal(0);
                setError(requestError.message || 'No se pudo consultar la cola de correos.');
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [status, page, pageSize, refreshKey]);

    const patchParams = patch => {
        const next = new URLSearchParams(params);
        Object.entries(patch).forEach(([key, value]) => {
            if (value === null || value === '' || value === 1 && key.endsWith('Page')) {
                next.delete(key);
            } else {
                next.set(key, String(value));
            }
        });
        setParams(next);
    };

    return (
        <>
            <PageHeader
                title="Correos"
                subtitle="Consulta los mensajes generados por el sistema y su estado de envío."
                actions={(
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setRefreshKey(value => value + 1)}
                    >
                        <Icon name="refresh" size={16} /> Actualizar
                    </button>
                )}
            />

            <div className="card">
                <Toolbar>
                    <div className="filter-pills">
                        {STATUSES.map(option => (
                            <button
                                key={option}
                                type="button"
                                className={`filter-pill ${status === option ? 'is-active' : ''}`}
                                onClick={() => patchParams({ correo: option === 'TODOS' ? null : option, mailPage: 1 })}
                            >
                                {option === 'TODOS' ? 'Todos' : humanize(option)}
                            </button>
                        ))}
                    </div>
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note" aria-live="polite">
                        {formatNumber(total)} correo(s)
                    </span>
                </Toolbar>

                {loading ? <LoadingBlock rows={5} /> : (error ? <AlertBox message={error} /> : (
                    rows.length > 0 ? (
                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Fecha</th>
                                        <th>Destinatario</th>
                                        <th>Asunto</th>
                                        <th>Plantilla</th>
                                        <th>Estado</th>
                                        <th className="num">Intentos</th>
                                        <th>Enviado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map(mail => (
                                        <tr key={mail.id}>
                                            <td className="nowrap">{formatDateTime(mail.createdAt)}</td>
                                            <td>
                                                <strong>{mail.toName || mail.toEmail}</strong>
                                                <div className="muted" style={{ fontSize: '0.74rem' }}>
                                                    {mail.toEmail}
                                                </div>
                                            </td>
                                            <td>{mail.subject}</td>
                                            <td>
                                                <span className="template-chip">{mail.template || 'general'}</span>
                                            </td>
                                            <td><Badge value={mail.status} /></td>
                                            <td className="num">{formatNumber(mail.intentos)}</td>
                                            <td className="nowrap">
                                                {mail.enviadoEn ? formatDateTime(mail.enviadoEn) : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState
                            iconName="mail"
                            title="Cola de correos vacía"
                            message="Las notificaciones y los correos de la cola aparecerán aquí."
                        />
                    )
                ))}

                {!loading && !error && (
                    <Pagination
                        page={page}
                        pageSize={pageSize}
                        total={total}
                        onPageChange={next => patchParams({ mailPage: next })}
                        onPageSizeChange={next => patchParams({ mailSize: next, mailPage: 1 })}
                    />
                )}
            </div>

            <AlertBox
                type="info"
                message="La cola outbox guarda los correos para que un proceso SMTP los envíe."
            />
        </>
    );
}
