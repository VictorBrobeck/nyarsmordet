import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/tokens.css';
import './theme/fonts.css';
import './app/app.css';
import { App } from './app/App';

const root = document.getElementById('root');
if (!root) throw new Error('Saknar #root i index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
