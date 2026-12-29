// Appens rutter. HashRouter fungerar utan serverkonfiguration på GitHub Pages och i Capacitor.
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CreatePage } from './CreatePage';
import { GamePage } from './GamePage';
import { StartPage } from './StartPage';

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<StartPage />} />
        <Route path="/new" element={<CreatePage />} />
        <Route path="/game/:code" element={<GamePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
