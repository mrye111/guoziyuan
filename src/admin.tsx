import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { GalleryAdmin } from './components/GalleryAdmin';

createRoot(document.getElementById('root')!).render(
  <StrictMode><GalleryAdmin /></StrictMode>,
);
