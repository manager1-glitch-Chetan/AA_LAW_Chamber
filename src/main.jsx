import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import '../css/style.css';
import '../css/responsive.css';
import '../css/upgrade.css';
import '../css/theme.css';
import '../css/polish.css';

createRoot(document.getElementById('root')).render(<App />);
