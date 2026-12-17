import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { loadGallery, unavailableGallery } from './data/gallery';

const root = createRoot(document.getElementById('root')!);
async function start() {
  const gallery = await loadGallery().catch(() => unavailableGallery);
  root.render(<StrictMode><App gallery={gallery} /></StrictMode>);
}

void start();
