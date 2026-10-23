import { aplicarCorClinica, aplicarTema, lerCorClinicaGuardada, lerTema } from '@psieasy/ui';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProvedorSessao } from './app/sessao';
import { ProvedorSincronia } from './app/sincronia';
import { roteador } from './rotas';
import './estilo.css';

aplicarTema(lerTema());
aplicarCorClinica(lerCorClinicaGuardada());

// Sem internet, o app abre do cache do service worker (src/sw/sw.js). Só no build.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

const raiz = document.getElementById('app');
if (!raiz) throw new Error('elemento #app não encontrado');
createRoot(raiz).render(
  <StrictMode>
    <ProvedorSessao>
      <ProvedorSincronia>
        <RouterProvider router={roteador} />
      </ProvedorSincronia>
    </ProvedorSessao>
  </StrictMode>,
);
