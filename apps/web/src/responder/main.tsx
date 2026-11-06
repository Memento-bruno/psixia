// Página do paciente (/app/responder/, ADR 0026). Não abre o banco, não guarda nada da psicóloga,
// não registra o service worker do app e não fala com servidor nenhum: lê o pedido do fragmento do
// endereço, cifra a resposta no próprio navegador e devolve um link ou um arquivo.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Responder } from './Responder';
import '../estilo.css';

const raiz = document.getElementById('app');
if (!raiz) throw new Error('elemento #app não encontrado');
createRoot(raiz).render(
  <StrictMode>
    <Responder />
  </StrictMode>,
);
