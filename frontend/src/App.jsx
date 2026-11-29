import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './AppShell.jsx';
import DashboardPage from './DashboardPage.jsx';
import LoginPage from './LoginPage.jsx';
import BonosPage from './pages/BonosPage.jsx';
import ConceptosPage from './pages/ConceptosPage.jsx';
import CorreosPage from './pages/CorreosPage.jsx';
import DespidosPage from './pages/DespidosPage.jsx';
import EmployeePortalPage from './pages/EmployeePortalPage.jsx';
import EmployeesPage from './pages/EmployeesPage.jsx';
import NominaPage from './pages/NominaPage.jsx';
import OvertimePage from './pages/OvertimePage.jsx';
import PrestamosPage from './pages/PrestamosPage.jsx';
import PrenominaPage from './pages/PrenominaPage.jsx';
import ReportesPage from './pages/ReportesPage.jsx';
import TiempoPage from './pages/TiempoPage.jsx';
import { RequireEmployeePortal, RequireSession, SessionProvider } from './session.jsx';

function ProtectedApp() {
    return (
        <RequireSession>
            <AppShell />
        </RequireSession>
    );
}

export default function App() {
    return (
        <SessionProvider>
            <BrowserRouter>
                <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route element={<ProtectedApp />}>
                        <Route index element={<DashboardPage />} />
                        <Route path="dashboard" element={<DashboardPage />} />
                        <Route path="empleados" element={<EmployeesPage />} />
                        <Route path="prenomina" element={<PrenominaPage />} />
                        <Route path="nomina" element={<NominaPage />} />
                        <Route path="bonos" element={<BonosPage />} />
                        <Route path="horas-extra" element={<OvertimePage />} />
                        <Route path="tiempo" element={<TiempoPage />} />
                        <Route path="prestamos" element={<PrestamosPage />} />
                        <Route path="conceptos" element={<ConceptosPage />} />
                        <Route path="despidos" element={<DespidosPage />} />
                        <Route path="reportes" element={<ReportesPage />} />
                        <Route path="correos" element={<CorreosPage />} />
                    </Route>
                    <Route
                        path="/mi-cuenta"
                        element={(
                            <RequireEmployeePortal>
                                <EmployeePortalPage />
                            </RequireEmployeePortal>
                        )}
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </BrowserRouter>
        </SessionProvider>
    );
}
