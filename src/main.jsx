import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { registerServiceWorker, watchInstall } from './lib/install.js';
import './styles.css';
watchInstall(); // before anything renders: the browser offers installing only once, early
registerServiceWorker();
createRoot(document.getElementById('root')).render(<App />);
