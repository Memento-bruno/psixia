// Estado do app aberto: situação do banco (novo, bloqueado, aberto), pacientes carregados e o
// bloqueio automático por inatividade.
import { hojeLocal, paletaClinica } from '@psixia/core';
import { aplicarCorClinica } from '@psixia/ui';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import { type Atendimento, TIPOS_PADRAO } from '../banco/convenios';
import type { ResumoImportacao, Situacao } from '../banco/protocolo';
import { apagarAcessosAntigos, esquecerAcessos } from '../nuvem/conta';
import { emDemonstracao } from './demonstracao';
import { esquecerFiscal } from './fiscalDoAno';

/** Sem tocar na tela por este tempo, o app se fecha e pede a digital (ou a conta) de novo. */
export const BLOQUEIO_MINUTOS = 10;

// Atualizar a página (F5) não pede a conta de novo. Até 01/11 a chave do banco ficava no
// sessionStorage, que o Chrome grava no disco do perfil: quem copiasse o perfil levava a chave junto
// com o banco. Agora ela fica só na MEMÓRIA do service worker (sw.js), nunca no disco, com prazo do
// bloqueio por inatividade, e sai de lá na primeira leitura. Se o navegador tiver encerrado o
// service worker (ou não houver um, como no modo de desenvolvimento), o F5 pede a digital ou a conta.
// O service worker vale para todas as abas: a chave vai com o número desta aba (no sessionStorage,
// que é só dela e continua no F5) e só volta para quem mostrar o mesmo número. Outra aba aberta
// logo depois de fechar esta pede a conta.
const CHAVE_ABA_ANTIGA = 'psixia.aba';
const CHAVE_ID_ABA = 'psixia.idAba';
const BLOQUEIO_MS = BLOQUEIO_MINUTOS * 60_000;

type Recado =
  | { tipo: 'psixia-chave'; chave: ArrayBuffer; ate: number; aba: string }
  | { tipo: 'psixia-toque'; ate: number; aba: string }
  | { tipo: 'psixia-vivo' }
  | { tipo: 'psixia-ler-chave'; aba: string }
  | { tipo: 'psixia-esquecer' };

/** O número desta aba (sem sessionStorage, um novo a cada carga: o F5 pede a conta). */
let idDestaAba: string | undefined;
function idDaAba(): string {
  if (idDestaAba) return idDestaAba;
  try {
    idDestaAba = sessionStorage.getItem(CHAVE_ID_ABA) ?? undefined;
  } catch {}
  if (!idDestaAba) {
    idDestaAba = crypto.randomUUID();
    try {
      sessionStorage.setItem(CHAVE_ID_ABA, idDestaAba);
    } catch {}
  }
  return idDestaAba;
}

/** O service worker ativo, se houver um em até `espera` ms. */
async function trabalhador(espera = 1_500): Promise<ServiceWorker | null> {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  if (!sw) return null;
  const pronto = sw.ready.then((r) => r.active).catch(() => null);
  const tempo = new Promise<null>((ok) => setTimeout(() => ok(null), espera));
  return Promise.race([pronto, tempo]);
}

async function avisar(recado: Recado, transferir: Transferable[] = []) {
  (await trabalhador())?.postMessage(recado, transferir);
}

/** Pergunta e espera a resposta (a chave, ou nada). */
async function perguntar(recado: Recado): Promise<ArrayBuffer | null> {
  const sw = await trabalhador();
  if (!sw) return null;
  return new Promise((ok) => {
    const canal = new MessageChannel();
    const tempo = setTimeout(() => ok(null), 1_500);
    canal.port1.onmessage = (e: MessageEvent<{ chave?: ArrayBuffer | null }>) => {
      clearTimeout(tempo);
      ok(e.data?.chave ?? null);
    };
    sw.postMessage(recado, [canal.port2]);
  });
}

/** Esquece a chave guardada para o F5 (bloquear, sair, fechar de verdade). */
export const esquecerChaveDaAba = () => perguntar({ tipo: 'psixia-esquecer' });

async function guardarChaveNaAba() {
  const chave = await pedir('chaveDaAba', {});
  await avisar({ tipo: 'psixia-chave', chave, ate: Date.now() + BLOQUEIO_MS, aba: idDaAba() }, [
    chave,
  ]);
}

/** Ao abrir a página: reabre pela chave guardada para o F5, se ela ainda vale. */
async function reabrirPelaAba(s: Situacao): Promise<Situacao> {
  // A chave antiga, de antes de 01/11, sai do sessionStorage (e do disco) para sempre. E os
  // acessos à conta, que ficaram lá até 06/11.
  try {
    sessionStorage.removeItem(CHAVE_ABA_ANTIGA);
  } catch {}
  apagarAcessosAntigos();
  if (s !== 'bloqueado') return s;
  const chave = await perguntar({ tipo: 'psixia-ler-chave', aba: idDaAba() });
  if (!chave) return s;
  try {
    return await pedir('abrirPelaAba', { chave });
  } catch {
    return s;
  }
}

type Sessao = {
  situacao: Situacao | 'carregando';
  /** O banco não abriu (por exemplo, o app já está aberto em outra aba). */
  erroAoAbrir: string | undefined;
  pacientes: PacienteLista[];
  /** Tipos de paciente e convênios/plataformas, para os cadastros e o custo de aquisição. */
  atendimento: Atendimento;
  /** A lista de pacientes já veio do banco depois de abrir (até lá, `pacientes` está vazia). */
  carregado: boolean;
  definirSituacao: (s: Situacao) => void;
  recarregar: () => Promise<void>;
  /** Quantos pacientes a regra dos 90 dias passou para inativo ao abrir o app. */
  inativadosAgora: number;
  bloquear: () => Promise<void>;
  /** "Sair": fecha o app e esquece o login desta aba (a próxima entrada pede a conta ou a digital). */
  sair: () => Promise<void>;
  /** Resultado da última importação, mostrado até o usuário fechar o aviso. */
  ultimaImportacao: ResumoImportacao | undefined;
  definirUltimaImportacao: (r: ResumoImportacao | undefined) => void;
};

const ATENDIMENTO_VAZIO: Atendimento = {
  tipos: [...TIPOS_PADRAO],
  convenios: [],
  pacientesPorTipo: {},
};

const Contexto = createContext<Sessao | null>(null);

export function useSessao(): Sessao {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSessao fora do ProvedorSessao');
  return s;
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [situacao, setSituacao] = useState<Situacao | 'carregando'>('carregando');
  const [pacientes, setPacientes] = useState<PacienteLista[]>([]);
  const [atendimento, setAtendimento] = useState<Atendimento>(ATENDIMENTO_VAZIO);
  const [carregado, setCarregado] = useState(false);
  const [ultimaImportacao, definirUltimaImportacao] = useState<ResumoImportacao>();
  const [erroAoAbrir, setErroAoAbrir] = useState<string>();
  const [inativadosAgora, setInativadosAgora] = useState(0);

  // Junto com os pacientes vem a cor da clínica: escolhida em outro aparelho, chega pela
  // sincronização e vale aqui na próxima recarga.
  const recarregar = useCallback(async () => {
    const [lista, identidade, tipos] = await Promise.all([
      pedir('listarPacientes', {}),
      pedir('obterIdentidade', {}),
      pedir('obterAtendimento', {}),
    ]);
    setPacientes(lista);
    setAtendimento(tipos);
    setCarregado(true);
    aplicarCorClinica(identidade.cor ? paletaClinica(identidade.cor) : null);
    // O logo e a foto também podem ter chegado pela sincronização (teste geral, 03/11).
    window.dispatchEvent(new Event('psixia:imagem'));
  }, []);

  // Bloquear também esquece os acessos à conta (nuvem, agenda e e-mail das campanhas): só ficam na
  // memória, e depois de abrir de novo o app os pede outra vez pela renovação do banco cifrado.
  const bloquear = useCallback(async () => {
    esquecerAcessos();
    await esquecerChaveDaAba();
    setSituacao(await pedir('bloquear', {}));
    setPacientes([]);
    setCarregado(false);
    esquecerFiscal();
  }, []);

  // Como o bloqueio, que já esquece os acessos desta aba (o de enviar e-mail das campanhas também:
  // depois de "Sair", ninguém nesta aba manda e-mail pela conta da psicóloga sem abrir o app).
  const sair = bloquear;

  useEffect(() => {
    pedir('situacao', {})
      .then(reabrirPelaAba)
      .then(setSituacao, (e: Error) => setErroAoAbrir(e.message));
  }, []);

  // Ao abrir: a regra dos 90 dias sem vir (vai para inativo) e depois a lista.
  useEffect(() => {
    if (situacao !== 'aberto') return;
    void pedir('inativarAusentes', { hoje: hojeLocal() })
      .then(setInativadosAgora, () => {})
      .finally(() => void recarregar());
  }, [situacao, recarregar]);

  // Bloqueio por inatividade: qualquer toque, tecla ou rolagem reinicia a contagem.
  useEffect(() => {
    // A demonstração (só em memória) não guarda chave nem se bloqueia sozinha.
    if (situacao !== 'aberto' || emDemonstracao()) return;
    void guardarChaveNaAba().catch(() => {});
    let timer = 0;
    let ultimoToque = Date.now();
    const reiniciar = () => {
      // Celular com a tela apagada (ou aba em segundo plano): o navegador congela o relógio do
      // bloqueio. Ao voltar, a volta em si conta como toque; sem esta conferência, o app ficava
      // aberto depois de horas parado. Passou do tempo: bloqueia antes de qualquer coisa.
      if (Date.now() - ultimoToque >= BLOQUEIO_MINUTOS * 60_000) {
        clearTimeout(timer);
        void bloquear();
        return;
      }
      // O prazo da chave guardada para o F5 anda junto (no máximo a cada 15 s).
      if (Date.now() - ultimoToque > 15_000)
        void avisar({ tipo: 'psixia-toque', ate: Date.now() + BLOQUEIO_MS, aba: idDaAba() });
      ultimoToque = Date.now();
      clearTimeout(timer);
      timer = window.setTimeout(() => void bloquear(), BLOQUEIO_MINUTOS * 60_000);
    };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'] as const;
    for (const e of eventos) window.addEventListener(e, reiniciar, { passive: true });
    reiniciar();
    // O navegador encerra o service worker parado há 30 s, e a chave do F5 iria junto: um sinal
    // a cada 20 s (só uma mensagem, sem internet) o mantém vivo enquanto o app está aberto.
    const vivo = window.setInterval(() => void avisar({ tipo: 'psixia-vivo' }), 20_000);
    return () => {
      clearInterval(vivo);
      clearTimeout(timer);
      for (const e of eventos) window.removeEventListener(e, reiniciar);
    };
  }, [situacao, bloquear]);

  return (
    <Contexto.Provider
      value={{
        situacao,
        erroAoAbrir,
        pacientes,
        atendimento,
        carregado,
        definirSituacao: setSituacao,
        recarregar,
        bloquear,
        sair,
        ultimaImportacao,
        definirUltimaImportacao,
        inativadosAgora,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}
