import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

// KB Rule 24: Prevent accidental long-press text selection and context callouts on touch devices
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

document.addEventListener('selectstart', (e) => {
  if (!isEditableTarget(e.target)) e.preventDefault();
});

document.addEventListener('contextmenu', (e) => {
  if (!isEditableTarget(e.target)) e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
