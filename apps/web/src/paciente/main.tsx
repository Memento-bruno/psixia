// A área do paciente (ADR 0029), servida pelo Worker da agenda em /paciente (outra origem que o
// app da psicóloga). Vira publico/_/paciente.js e paciente.css com `pnpm build:agenda`.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AreaPaciente, type DadosPagina } from './AreaPaciente';
import '../estilo.css';

const raiz = document.getElementById('paciente');
if (!raiz) throw new Error('elemento #paciente não encontrado');
let dados: DadosPagina = { provedores: [] };
try {
  dados = JSON.parse(document.getElementById('dados-paciente')?.textContent ?? '{}') as DadosPagina;
} catch {
  // a página mostra só os botões de entrar
}
createRoot(raiz).render(
  <StrictMode>
    <AreaPaciente dados={dados} />
  </StrictMode>,
);
