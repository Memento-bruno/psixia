import { aplicarTema, lerTema } from '@psieasy/ui';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProvedorSessao } from './app/sessao';
import { roteador } from './rotas';
import './estilo.css';

aplicarTema(lerTema());

const raiz = document.getElementById('app');
if (!raiz) throw new Error('elemento #app não encontrado');
createRoot(raiz).render(
  <StrictMode>
    <ProvedorSessao>
      <RouterProvider router={roteador} />
    </ProvedorSessao>
  </StrictMode>,
);
