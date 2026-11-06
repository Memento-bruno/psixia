// Página de volta do login do Google e da Microsoft (/app/entrar/). Ver nuvem/conta.ts.
import './chavesAntigas';
import { concluirLogin } from './nuvem/conta';

const mensagem = document.getElementById('mensagem') as HTMLElement;
const confirmar = document.getElementById('confirmar') as HTMLButtonElement;
const caixaCodigo = document.getElementById('caixa-codigo') as HTMLElement;
const codigo = document.getElementById('codigo') as HTMLElement;

concluirLogin().then(
  (fim) => {
    mensagem.textContent = fim.texto;
    const aoConfirmar = fim.confirmar;
    if (!aoConfirmar) return;
    // Volta no Safari do iPhone sem o pedido: nada vai para a ponte antes deste toque.
    mensagem.classList.add('aviso');
    confirmar.hidden = false;
    confirmar.addEventListener(
      'click',
      () => {
        confirmar.disabled = true;
        confirmar.textContent = 'Um momento…';
        void aoConfirmar().then((r) => {
          confirmar.hidden = true;
          mensagem.classList.remove('aviso');
          if ('erro' in r) {
            mensagem.textContent = r.erro;
            return;
          }
          mensagem.textContent = 'Volte ao Psixia e digite este código:';
          codigo.textContent = `${r.codigo.slice(0, 3)} ${r.codigo.slice(3)}`;
          caixaCodigo.hidden = false;
        });
      },
      { once: true },
    );
  },
  (erro: Error) => {
    mensagem.textContent = `O login não terminou: ${erro.message}`;
  },
);
