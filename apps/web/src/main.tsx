import './chavesAntigas';
import { aplicarCorClinica, aplicarTema, lerCorClinicaGuardada, lerTema } from '@psixia/ui';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { pediuDemonstracao } from './app/demonstracao';
import { DOMINIO, noEnderecoAntigo } from './app/endereco';
import { ProvedorSessao } from './app/sessao';
import { ProvedorSincronia } from './app/sincronia';
import { pedir } from './banco/cliente';
import { acessoGuardado, esquecerAcesso, retomarLogins } from './nuvem/conta';
import { iniciarUso } from './nuvem/usoApi';
import { roteador } from './rotas';
import { PedirCodigoDoLogin } from './telas/CodigoDoLogin';
import './estilo.css';

// A demonstração não tem conta nem dados no navegador: no endereço antigo, vai direto para o domínio.
if (DOMINIO && noEnderecoAntigo() && pediuDemonstracao())
  location.replace(`https://${DOMINIO}${location.pathname}${location.search}`);

aplicarTema(lerTema());
aplicarCorClinica(lerCorClinicaGuardada());
// Um login que voltou no Safari em vez do Psixia instalado (iPhone) deixou recado na ponte.
void retomarLogins();
// Testes de tela: o atalho para montar um aparelho de antes de 28/10 (com senha).
if (__TESTE__) {
  (window as unknown as { pedirAoBanco: typeof pedir }).pedirAoBanco = pedir;
  // O acesso à nuvem fica só na memória (06/11): os testes o leem e o vencem por aqui.
  (window as unknown as { acessoParaTeste: object }).acessoParaTeste = {
    nuvem: () => acessoGuardado('nuvem'),
    vencer: () => esquecerAcesso('nuvem'),
  };
}

// Sem internet, o app abre do cache do service worker (src/sw/sw.js). Só no build.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}

// Logo depois de "Sair e limpar" (`?limpo=`), nada volta a ser guardado neste navegador, nem a
// contagem anônima de uso: a pessoa pediu o navegador vazio.
if (!new URLSearchParams(location.search).has('limpo')) iniciarUso();

const raiz = document.getElementById('app');
if (!raiz) throw new Error('elemento #app não encontrado');
createRoot(raiz).render(
  <StrictMode>
    <ProvedorSessao>
      <ProvedorSincronia>
        <RouterProvider router={roteador} />
        {/* O código do login que voltou no Safari (iPhone): pode ter começado em qualquer tela. */}
        <PedirCodigoDoLogin />
      </ProvedorSincronia>
    </ProvedorSessao>
  </StrictMode>,
);
