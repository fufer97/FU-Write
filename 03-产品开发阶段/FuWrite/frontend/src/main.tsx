import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './App';
import { QuickCaptureApp } from './components/QuickCaptureApp';

const params = new URLSearchParams(window.location.search);
const isQuickCapture = params.get('window') === 'quick-capture';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isQuickCapture ? <QuickCaptureApp /> : <App />}</React.StrictMode>
);
