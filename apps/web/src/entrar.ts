// Página de volta do login do Google e da Microsoft (/app/entrar/). Ver nuvem/conta.ts.
import './chavesAntigas';
import { concluirLogin } from './nuvem/conta';

const mensagem = document.getElementById('mensagem') as HTMLElement;
concluirLogin().then(
  (texto) => {
    mensagem.textContent = texto;
  },
  (erro: Error) => {
    mensagem.textContent = `O login não terminou: ${erro.message}`;
  },
);
