// Configurações > Planilhas: exportar pacientes, sessões, anamnese e histórico para o Excel, e cadastrar
// vários pacientes de uma vez a partir de uma planilha (Configurações do app antigo, §6.11).
import { Botao, estiloBotao, Info } from '@psixia/ui';
import { Download, Upload } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { MESES } from '../app/painel';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import { type FiltroPlanilha, levaTextoClinico, type TipoPlanilha } from '../banco/exportar';
import type { ResultadoPlanilha } from '../banco/planilhaPacientes';
import { entregar } from '../documentos/emitir';
import { CabecalhoInterno, CorpoTela, SECAO } from './comum';

const PLANILHAS: { tipo: TipoPlanilha; rotulo: string }[] = [
  { tipo: 'pacientes', rotulo: 'Pacientes' },
  { tipo: 'sessoes', rotulo: 'Sessões' },
  { tipo: 'anamnese', rotulo: 'Anamnese' },
  { tipo: 'historico', rotulo: 'Histórico' },
];

const MODELO =
  '﻿nome;data_nascimento;cpf;email;celular;valor\r\nPaciente Inventado da Silva;25/12/1990;529.982.247-25;exemplo@email.com;(11) 98888-7777;150,00\r\n';

/** Baixa (computador) ou compartilha (celular) uma planilha que o worker montou. */
export async function baixarPlanilha(tipo: TipoPlanilha, filtro: FiltroPlanilha): Promise<number> {
  const { nome, csv, linhas } = await pedir('exportarPlanilha', { tipo, filtro });
  await entregar(new File([csv], nome, { type: 'text/csv' }));
  return linhas;
}

type Pedido = { tipo: TipoPlanilha; filtro: FiltroPlanilha; aoBaixar?: (linhas: number) => void };

/**
 * Baixar planilha com aviso: se ela leva texto clínico (evolução, anamnese, histórico), a tela
 * pergunta antes, porque o arquivo sai do app sem cifra. A planilha de sessões pode sair sem o
 * texto clínico. Devolve `baixar` e o aviso, que a tela põe onde quiser.
 */
export function usePlanilha(): {
  baixar: (tipo: TipoPlanilha, filtro: FiltroPlanilha, aoBaixar?: (linhas: number) => void) => void;
  aviso: ReactNode;
} {
  const [pedido, setPedido] = useState<Pedido>();
  const ir = async (p: Pedido, filtro: FiltroPlanilha) => {
    setPedido(undefined);
    const n = await baixarPlanilha(p.tipo, filtro);
    p.aoBaixar?.(n);
  };
  const baixar = (
    tipo: TipoPlanilha,
    filtro: FiltroPlanilha,
    aoBaixar?: (linhas: number) => void,
  ) => {
    const p = { tipo, filtro, ...(aoBaixar ? { aoBaixar } : {}) };
    if (levaTextoClinico(tipo, filtro)) setPedido(p);
    else void ir(p, filtro);
  };
  const aviso = pedido && (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="aviso-clinico-titulo"
        className="flex w-full max-w-md flex-col gap-3 rounded-ui bg-fundo p-4 shadow-ui"
      >
        <h2 id="aviso-clinico-titulo" className="m-0 text-base font-semibold">
          Esta planilha leva texto clínico
        </h2>
        <p className="m-0 text-sm text-texto-suave">
          {pedido.tipo === 'sessoes'
            ? 'Ela traz o objetivo, a evolução e as observações das sessões.'
            : 'Ela traz as respostas do prontuário.'}{' '}
          Fora do Psixia o arquivo não vai cifrado: quem abrir o computador ou o celular consegue
          ler. Guarde em lugar seguro e apague quando não precisar mais.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {pedido.tipo === 'sessoes' && (
            <Botao
              variante="primaria"
              onClick={() => void ir(pedido, { ...pedido.filtro, semClinico: true })}
            >
              Baixar sem o texto clínico
            </Botao>
          )}
          <Botao
            variante={pedido.tipo === 'sessoes' ? 'secundaria' : 'primaria'}
            onClick={() => void ir(pedido, pedido.filtro)}
          >
            Baixar com o texto clínico
          </Botao>
          <Botao variante="fantasma" onClick={() => setPedido(undefined)}>
            Cancelar
          </Botao>
        </div>
      </div>
    </div>
  );
  return { baixar, aviso };
}

export function TelaPlanilhas() {
  const { pacientes, recarregar } = useSessao();
  const anos = useMemo(() => {
    const a = new Set(
      pacientes.flatMap((p) => p.sessoes.map((s) => s.data?.slice(0, 4))).filter(Boolean),
    );
    return [...a].sort().reverse() as string[];
  }, [pacientes]);
  const ordenados = useMemo(
    () => [...pacientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [pacientes],
  );
  const [ano, setAno] = useState('');
  const [mes, setMes] = useState('');
  const planilha = usePlanilha();
  const [pacienteId, setPacienteId] = useState('');
  const [aviso, setAviso] = useState<string>();
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoPlanilha>();
  const [erro, setErro] = useState<string>();

  function exportar(tipo: TipoPlanilha, rotulo: string) {
    setAviso(undefined);
    const filtro = {
      ...(ano && tipo === 'sessoes' ? { ano } : {}),
      ...(mes && tipo === 'sessoes' ? { mes } : {}),
      ...(pacienteId ? { pacienteId } : {}),
    };
    planilha.baixar(tipo, filtro, (n) =>
      setAviso(`${rotulo}: ${n} ${n === 1 ? 'linha' : 'linhas'}.`),
    );
  }

  async function importar(f: File | undefined) {
    if (!f) return;
    setImportando(true);
    setErro(undefined);
    setResultado(undefined);
    try {
      setResultado(await pedir('importarPlanilhaPacientes', { texto: await lerTextoPlanilha(f) }));
      await recarregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setImportando(false);
    }
  }

  const select = 'h-10 w-full rounded-ui border border-borda bg-superficie px-2 text-sm';
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Planilhas"
      />
      <CorpoTela colunas>
        <section className={SECAO}>
          <div className="flex items-center gap-1.5">
            <h2 className="m-0 text-sm font-semibold">Exportar para o Excel</h2>
            <Info rotulo="Sobre exportar">
              Ano e mês valem só para as sessões. A planilha sai com ";" entre as colunas, do jeito
              que o Excel abre direto. Ela não vai cifrada: guarde com cuidado.
            </Info>
          </div>
          {planilha.aviso}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Paciente
              <select
                value={pacienteId}
                onChange={(e) => setPacienteId(e.target.value)}
                className={select}
              >
                <option value="">Todos os pacientes</option>
                {ordenados.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome} ({p.codigo})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Ano das sessões
              <select value={ano} onChange={(e) => setAno(e.target.value)} className={select}>
                <option value="">Todos os anos</option>
                {anos.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Mês das sessões
              <select value={mes} onChange={(e) => setMes(e.target.value)} className={select}>
                <option value="">Todos os meses</option>
                {MESES.map((m, i) => (
                  <option key={m} value={String(i + 1).padStart(2, '0')}>
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {PLANILHAS.map((p) => (
              <Botao key={p.tipo} onClick={() => exportar(p.tipo, p.rotulo)}>
                <Download size={16} aria-hidden />
                {p.rotulo}
              </Botao>
            ))}
          </div>
          <p className="m-0 text-xs text-texto-suave empty:hidden" role="status">
            {aviso}
          </p>
        </section>

        <section className={SECAO}>
          <div className="flex items-center gap-1.5">
            <h2 className="m-0 text-sm font-semibold">Cadastrar pacientes de uma planilha</h2>
            <Info rotulo="Colunas da planilha">
              Colunas: nome (obrigatório), data_nascimento, cpf, email, celular e valor. Paciente
              com CPF já cadastrado fica de fora. Os outros dados se completam depois, na ficha.
            </Info>
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao
              onClick={() =>
                void entregar(new File([MODELO], 'Modelo de pacientes.csv', { type: 'text/csv' }))
              }
            >
              <Download size={16} aria-hidden />
              Baixar o modelo
            </Botao>
            <label className={estiloBotao({ variante: 'primaria' })}>
              <Upload size={16} aria-hidden />
              {importando ? 'Cadastrando…' : 'Escolher a planilha'}
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                aria-label="Escolher a planilha de pacientes"
                onChange={(e) => {
                  void importar(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {erro && (
            <p className="m-0 text-sm text-perigo" role="alert">
              {erro}
            </p>
          )}
          {resultado && (
            <div role="status" className="flex flex-col gap-1 text-sm">
              <p className="m-0 font-semibold text-sucesso">
                {resultado.importados}{' '}
                {resultado.importados === 1 ? 'paciente cadastrado' : 'pacientes cadastrados'}.
              </p>
              {resultado.recusados.length > 0 && (
                <>
                  <p className="m-0 text-aviso">
                    {resultado.recusados.length}{' '}
                    {resultado.recusados.length === 1 ? 'linha ficou' : 'linhas ficaram'} de fora:
                  </p>
                  <ul className="m-0 pl-5 text-xs">
                    {resultado.recusados.map((r) => (
                      <li key={r.linha}>
                        Linha {r.linha}
                        {r.nome ? ` (${r.nome})` : ''}: {r.motivo}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      </CorpoTela>
    </>
  );
}

/**
 * O Excel em português salva o CSV em Windows-1252, não em UTF-8: lido como UTF-8, "João" vira
 * "Jo�o" e a linha é recusada (teste geral, 03/11). Se não for UTF-8 válido, lê como Windows-1252.
 */
export async function lerTextoPlanilha(f: Blob): Promise<string> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
