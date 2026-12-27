import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { EvaluationDashboard } from './components/EvaluationDashboard.tsx';
import './index.css';

const isEvalRoute = window.location.pathname === '/evaluation';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isEvalRoute ? (
      <EvaluationDashboard onBack={() => window.location.assign('/')} />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
