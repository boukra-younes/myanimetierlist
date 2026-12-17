import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { registerServiceWorker, watchInstall } from './lib/install.js';
import { startNativeApp } from './lib/native.js';
import './styles.css';
watchInstall(); // before anything renders: the browser offers installing only once, early
registerServiceWorker();
startNativeApp().catch(() => { /* the page works the same without the app's extras */ });
createRoot(document.getElementById('root')).render(<App />);
