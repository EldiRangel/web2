// Punto de entrada: monta la aplicación React en el nodo #root.
import { createRoot } from 'react-dom/client';
import App from './app/App.jsx';
import './styles.css';

// Nodo raíz donde se monta la aplicación.
const container = document.getElementById('root');
// Renderiza la aplicación en el contenedor raíz.
createRoot(container).render(<App />);
