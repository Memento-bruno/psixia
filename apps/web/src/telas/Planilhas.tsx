// Mais > Planilhas: exportar pacientes, sessões, anamnese e histórico para o Excel, e cadastrar
// vários pacientes de uma vez a partir de uma planilha (Configurações do app antigo, §6.11).
import { Botao } from '@psieasy/ui';
import { Download, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { TipoPlanilha } from '../banco/exportar';
import type { ResultadoPlanilha } from '../banco/planilhaPacientes';
import { entregar } from '../documentos/emitir';
import { CabecalhoInterno } from './comum';

const PLANILHAS: { tipo: TipoPlanilha; rotulo: string }[] = [
  { tipo: 'pacientes', rotulo: 'Pacientes' },
  { tipo: 'sessoes', rotulo: 'Sessões' },
  { tipo: 'anamnese', rotulo: 'Anamnese' },
  { tipo: 'historico', rotulo: 'Histórico' },
];

const MODELO =
  '﻿nome;data_nascimento;cpf;email;celular;valor\r\nPaciente Inventado da Silva;25/12/1990;529.982.247-25;exemplo@email.com;(11) 98888-7777;150,00\r\n';

/** Baixa (computador) ou compartilha (celular) uma planilha que o worker montou. */
export async function baixarPlanilha(
  tipo: TipoPlanilha,
  filtro: { ano?: string; pacienteId?: string },
): Promise<number> {
  const { nome, csv, linhas } = await pedir('exportarPlanilha', { tipo, filtro });
  await entregar(new File([csv], nome, { type: 'text/csv' }));
  return linhas;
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
  const [pacienteId, setPacienteId] = useState('');
  const [aviso, setAviso] = useState<string>();
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoPlanilha>();
  const [erro, setErro] = useState<string>();

  async function exportar(tipo: TipoPlanilha, rotulo: string) {
    setAviso(undefined);
    const filtro = {
      ...(ano && tipo === 'sessoes' ? { ano } : {}),
      ...(pacienteId ? { pacienteId } : {}),
    };
    const n = await baixarPlanilha(tipo, filtro);
    setAviso(`${rotulo}: ${n} ${n === 1 ? 'linha' : 'linhas'}.`);
  }

  async function importar(f: File | undefined) {
    if (!f) return;
    setImportando(true);
    setErro(undefined);
    setResultado(undefined);
    try {
      setResultado(await pedir('importarPlanilhaPacientes', { texto: await f.text() }));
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
      <CabecalhoInterno voltar={{ rotulo: 'Mais', link: { to: '/mais' } }} titulo="Planilhas" />
      <section className="flex flex-col gap-3 border-b border-borda px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Exportar para o Excel</h2>
        <div className="grid gap-3 sm:grid-cols-2">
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
        </div>
        <div className="flex flex-wrap gap-2">
          {PLANILHAS.map((p) => (
            <Botao key={p.tipo} onClick={() => void exportar(p.tipo, p.rotulo)}>
              <Download size={16} aria-hidden />
              {p.rotulo}
            </Botao>
          ))}
        </div>
        <p className="m-0 text-xs text-texto-suave" role="status">
          {aviso ??
            'O ano vale só para as sessões. A planilha sai com ";" entre as colunas, do jeito que o Excel abre direto. Ela não vai cifrada: guarde com cuidado.'}
        </p>
      </section>

      <section className="flex flex-col gap-3 px-4 py-4">
        <h2 className="m-0 text-sm font-semibold">Cadastrar pacientes de uma planilha</h2>
        <p className="m-0 text-xs text-texto-suave">
          Colunas: nome (obrigatório), data_nascimento, cpf, email, celular e valor. Paciente com
          CPF já cadastrado fica de fora. Os outros dados se completam depois, na ficha.
        </p>
        <div className="flex flex-wrap gap-2">
          <Botao
            onClick={() =>
              void entregar(new File([MODELO], 'Modelo de pacientes.csv', { type: 'text/csv' }))
            }
          >
            <Download size={16} aria-hidden />
            Baixar o modelo
          </Botao>
          <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-ui bg-primaria px-3.5 text-sm font-semibold text-sobre-primaria hover:bg-primaria-forte">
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
    </>
  );
}
