import {createRoot} from 'react-dom/client';
import {App} from './App';
import {openRepository} from './data/repository';
import './styles/index.css';
import './components/shell.css';
const target=document.getElementById('root')!;
const root=createRoot(target);
try {
 root.render(<App repo={openRepository()}/>);
} catch {
 root.render(<main><h1>Eluniva</h1><p role="alert">The development data connection is not configured. For this review, use the synthetic local setup or the approved loopback project configuration.</p></main>);
}
