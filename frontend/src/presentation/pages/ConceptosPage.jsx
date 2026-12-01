import { useEffect, useState } from 'react';
import { Api, settleValue } from '../../infrastructure/api.js';
import { AlertBox, Badge, EmptyState, Icon, formatMoney, formatNumber, humanize } from '../ui.jsx';
import { PageHeader, Toolbar } from '../components.jsx';

// filtrar
const CONCEPT_TYPES = ['TODOS', 'PERCEPCION', 'DEDUCCION', 'APORTACION_PATRONAL'];

// Componente principal de la pantalla de catálogos.
export default function ConceptosPage() {
   
    const [tab, setTab] = useState('conceptos');
    const [type, setType] = useState('TODOS');
    const [concepts, setConcepts] = useState([]);
    const [aportes, setAportes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [partialError, setPartialError] = useState(false);

    // Carga conceptos y aportes de ley al montar la pantalla.
    useEffect(() => {
        let active = true;
        setLoading(true);
        setPartialError(false);

        // Peticiones a la API para ambos catálogos.
        Promise.allSettled([
            Api.listConcepts({ active: true }),
            Api.listAportesLey()
        ]).then(results => {
            if (!active) return;
            setConcepts(settleValue(results[0], []));
            setAportes(settleValue(results[1], []));
            setPartialError(results.some(result => result.status !== 'fulfilled'));
            setLoading(false);
        });

        return () => { active = false; };
    }, []);

    // Filtra los conceptos por el tipo seleccionado.
    const filtered = type === 'TODOS'
        ? concepts
        : concepts.filter(concept => concept.tipo === type);

    // Renderiza pestañas, tablas de catálogos y notas informativas.
    return (
        <>
            <PageHeader />

            {partialError && (
                <AlertBox message="Algunos catálogos no se pudieron cargar por completo." type="warning" />
            )}

            <div className="card">
                <Toolbar>
                    <div className="tabs">
                        <button
                            type="button"
                            className={`tab ${tab === 'conceptos' ? 'is-active' : ''}`}
                            onClick={() => setTab('conceptos')}
                        >
                            Conceptos
                        </button>
                        <button
                            type="button"
                            className={`tab ${tab === 'aportes' ? 'is-active' : ''}`}
                            onClick={() => setTab('aportes')}
                        >
                            Aportes de ley
                        </button>
                    </div>
                    {tab === 'conceptos' && (
                        <div className="filter-pills">
                            {CONCEPT_TYPES.map(option => (
                                <button
                                    key={option}
                                    type="button"
                                    className={`filter-pill ${type === option ? 'is-active' : ''}`}
                                    onClick={() => setType(option)}
                                >
                                    {option === 'TODOS' ? 'Todos' : humanize(option)}
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="toolbar-spacer" />
                    <span className="toolbar-note">
                        {formatNumber(tab === 'conceptos' ? filtered.length : aportes.length)}
                        {tab === 'conceptos' ? ' concepto(s)' : ' aporte(s)'}
                    </span>
                </Toolbar>

                {loading ? <p className="muted">Cargando catálogos...</p> : (tab === 'conceptos'
                    ? (filtered.length > 0 ? (
                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Código</th>
                                        <th>Nombre</th>
                                        <th>Tipo</th>
                                        <th>Categoría</th>
                                        <th>Cálculo</th>
                                        <th className="num">Porcentaje</th>
                                        <th>Estado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map(concept => (
                                        <tr key={concept.codigo}>
                                            <td className="mono">{concept.codigo}</td>
                                            <td><strong>{concept.nombre}</strong></td>
                                            <td>
                                                <span className={`concept-type ${concept.tipo === 'DEDUCCION' ? 'deduccion' : 'percepcion'}`}>
                                                    {humanize(concept.tipo)}
                                                </span>
                                            </td>
                                            <td>{humanize(concept.categoria)}</td>
                                            <td>{humanize(concept.calculo)}</td>
                                            <td className="num">
                                                {concept.porcentaje
                                                    ? `${(Number(concept.porcentaje) * 100).toFixed(2)}%`
                                                    : '—'}
                                            </td>
                                            <td><Badge value={concept.active ? 'ACTIVO' : 'INACTIVO'} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState
                            iconName="sliders"
                            title="Sin conceptos"
                            message="No hay conceptos que coincidan con el filtro seleccionado."
                        />
                    ))
                    : (aportes.length > 0 ? (
                        <div className="table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Código</th>
                                        <th>Aporte</th>
                                        <th className="num">Porcentaje</th>
                                        <th className="num">Tope salarial</th>
                                        <th>Estado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {aportes.map(aporte => (
                                        <tr key={aporte.codigo}>
                                            <td className="mono">{aporte.codigo}</td>
                                            <td>
                                                <strong>{aporte.nombre}</strong>
                                                <div className="muted" style={{ fontSize: '0.74rem' }}>
                                                    {aporte.conceptoNombre}
                                                </div>
                                            </td>
                                            <td className="num">
                                                {(Number(aporte.porcentaje) * 100).toFixed(2)}%
                                            </td>
                                            <td className="num">
                                                {aporte.topeSalario ? formatMoney(aporte.topeSalario) : 'Sin tope'}
                                            </td>
                                            <td><Badge value={aporte.active ? 'ACTIVO' : 'INACTIVO'} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState
                            iconName="shield"
                            title="Sin aportes de ley"
                            message="No hay aportes patronales registrados."
                        />
                    )))}
            </div>

            <div className="card mt-3">
                <div className="card-body">
                    <div className="info-list">
                        <div className="info-item">
                            <Icon name="shield" size={18} />
                            <span>
                                <strong>Deducciones de ley automáticas:</strong> SSO 4%, Paro Forzoso 2% y
                                FAOV 2% sobre el salario base, aplicadas al calcular la prenómina.
                            </span>
                        </div>
                        <div className="info-item">
                            <Icon name="briefcase" size={18} />
                            <span>
                                <strong>Aportes patronales:</strong> SSO patronal 17,25% y FAOV patronal 2%.
                                Son informativos y no se descuentan al trabajador.
                            </span>
                        </div>
                        <div className="info-item">
                            <Icon name="calculator" size={18} />
                            <span>
                                <strong>Prorrateo por días:</strong> el salario mensual se ajusta si el
                                empleado ingresó o cesó durante el periodo.
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
