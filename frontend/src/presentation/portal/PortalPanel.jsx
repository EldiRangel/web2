// Oculta el panel cuando no está activo.
export default function PortalPanel({ name, active = true, children }) {
    return (
        <section
            className="portal-section"
            data-panel={name}
            hidden={!active}
            role="tabpanel"
            aria-label={`Sección ${name}`}
        >
            {children}
        </section>
    );
}
