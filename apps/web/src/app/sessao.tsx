// Estado do app aberto: situação do banco (novo, bloqueado, aberto), pacientes carregados e o
// bloqueio automático por inatividade.
import { hojeLocal, paletaClinica } from '@psieasy/core';
import { aplicarCorClinica } from '@psieasy/ui';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import { type Atendimento, TIPOS_PADRAO } from '../banco/convenios';
import type { ResumoImportacao, Situacao } from '../banco/protocolo';
import { esquecerAcesso } from '../nuvem/conta';

/** Sem tocar na tela por este tempo, o app se fecha e pede a digital (ou a conta) de novo. */
export const BLOQUEIO_MINUTOS = 10;

// Atualizar a página (F5) não pede a conta de novo: a chave do banco fica nesta aba
// (sessionStorage, que some ao fechar a aba) junto com a hora do último toque. Ao recarregar, a aba
// reabre sozinha se não passou o tempo do bloqueio. Bloquear (ou o bloqueio por inatividade) apaga.
const CHAVE_ABA = 'psixia.aba';
type Aba = { chave: string; toque: number };

function lerAba(): Aba | null {
  try {
    const a = JSON.parse(sessionStorage.getItem(CHAVE_ABA) ?? 'null') as Aba | null;
    return a && Date.now() - a.toque < BLOQUEIO_MINUTOS * 60_000 ? a : null;
  } catch {
    return null;
  }
}

function gravarAba(a: Aba | null) {
  try {
    if (a) sessionStorage.setItem(CHAVE_ABA, JSON.stringify(a));
    else sessionStorage.removeItem(CHAVE_ABA);
  } catch {
    // Sem sessionStorage (janela anônima restrita): o F5 volta a pedir a conta.
  }
}

async function guardarChaveNaAba() {
  const bytes = new Uint8Array(await pedir('chaveDaAba', {}));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  bytes.fill(0);
  gravarAba({ chave: btoa(bin), toque: Date.now() });
}

/** Ao abrir a página: reabre pela chave da aba, se ela ainda vale. */
async function reabrirPelaAba(s: Situacao): Promise<Situacao> {
  if (s !== 'bloqueado') return s;
  const a = lerAba();
  gravarAba(null);
  if (!a) return s;
  try {
    const bytes = Uint8Array.from(atob(a.chave), (c) => c.charCodeAt(0));
    return await pedir('abrirPelaAba', { chave: bytes.buffer });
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
  }, []);

  const bloquear = useCallback(async () => {
    gravarAba(null);
    setSituacao(await pedir('bloquear', {}));
    setPacientes([]);
    setCarregado(false);
  }, []);

  const sair = useCallback(async () => {
    esquecerAcesso('nuvem');
    esquecerAcesso('agenda');
    // O acesso de enviar e-mail das campanhas também sai: depois de "Sair", ninguém nesta aba
    // manda e-mail pela conta da psicóloga sem entrar de novo.
    esquecerAcesso('email');
    await bloquear();
  }, [bloquear]);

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
    if (situacao !== 'aberto') return;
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
      ultimoToque = Date.now();
      const a = lerAba();
      if (a && Date.now() - a.toque > 15_000) gravarAba({ ...a, toque: Date.now() });
      clearTimeout(timer);
      timer = window.setTimeout(() => void bloquear(), BLOQUEIO_MINUTOS * 60_000);
    };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'] as const;
    for (const e of eventos) window.addEventListener(e, reiniciar, { passive: true });
    reiniciar();
    return () => {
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
