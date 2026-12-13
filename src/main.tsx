import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary, { CrashTest } from './app/ErrorBoundary';
import { deviceOf, innerUrl } from './app/device';
import './styles.css';
import './soft.css';

let store: Storage | null = null;
try { store = window.localStorage; } catch { /* private window */ }
const device = deviceOf(location.search, store);
// laptop layout on a phone: the page is laid out 1280 px wide and the browser zooms it out to fit
if (device === 'laptop' && window.innerWidth < 900) document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=1280');
document.documentElement.dataset.device = device;

const root = createRoot(document.getElementById('root')!);
// phone layout on a wide screen: the app runs in a phone-sized frame, so it is laid out exactly as on a phone
if (device === 'phone' && window.innerWidth >= 600) {
  root.render(<div className="phoneframe"><iframe title="Sangha Bol" src={innerUrl(location.href)} allow="microphone; autoplay" /></div>);
} else {
  root.render(<ErrorBoundary><CrashTest /><App /></ErrorBoundary>);
}
