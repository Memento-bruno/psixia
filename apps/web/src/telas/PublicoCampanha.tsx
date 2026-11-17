// Público montado pela psicóloga (pedido do Bruno, 30/10): filtros que se somam e a escolha de
// pacientes um a um, com a contagem e a lista de quem entra mudando enquanto ela mexe.
import { hojeLocal } from '@psixia/core';
import { Botao, CampoEscolha, CampoTexto, estiloBotao } from '@psixia/ui';
import { Plus, X } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type Filtro, filtrarPublico, nomeDoMes } from '../app/campanhas';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { Atendimento } from '../banco/convenios';

/** Quantos aparecem na lista de quem entra (a contagem é sempre a de todos). */
const MOSTRAR = 60;

export function PublicoCampanha({
  filtro: f,
  aoMudar,
}: {
  filtro: Filtro;
  aoMudar: (f: Filtro) => void;
}) {
  const { pacientes } = useSessao();
  const [atendimento, setAtendimento] = useState<Atendimento>();
  const [busca, setBusca] = useState('');
  useEffect(() => {
    void pedir('obterAtendimento', {}).then(setAtendimento);
  }, []);

  const hoje = hojeLocal();
  const entram = useMemo(() => filtrarPublico(f, pacientes, hoje), [f, pacientes, hoje]);
  const porId = useMemo(() => new Map(pacientes.map((p) => [p.id, p])), [pacientes]);
  const muda = <K extends keyof Filtro>(k: K, v: Filtro[K]) => aoMudar({ ...f, [k]: v });
  const alternar = (k: 'tipos' | 'convenios', id: string, sim: boolean) =>
    muda(k, sim ? [...f[k], id] : f[k].filter((x) => x !== id));
  const incluir = (id: string) =>
    aoMudar({
      ...f,
      incluir: f.incluir.includes(id) ? f.incluir : [...f.incluir, id],
      excluir: f.excluir.filter((x) => x !== id),
    });
  const tirar = (id: string) =>
    aoMudar({
      ...f,
      incluir: f.incluir.filter((x) => x !== id),
      excluir: f.excluir.includes(id) ? f.excluir : [...f.excluir, id],
    });

  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const achados = termo
    ? pacientes
        .filter(
          (p) =>
            p.status !== 'alta' &&
            !f.incluir.includes(p.id) &&
            p.nome.toLocaleLowerCase('pt-BR').includes(termo),
        )
        .slice(0, 8)
    : [];
  const convenios = atendimento?.convenios ?? [];

  return (
    <fieldset className="m-0 flex flex-col gap-3 rounded-ui border border-borda p-3">
      <legend className="px-1 text-sm font-semibold">Quem recebe</legend>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={f.soEscolhidos}
          onChange={(e) => muda('soEscolhidos', e.target.checked)}
          className="size-4 accent-[var(--primaria)]"
        />
        Só os pacientes que eu escolher (sem filtros)
      </label>

      {!f.soEscolhidos && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CampoEscolha
              rotulo="Situação"
              value={f.situacao}
              onChange={(e) => muda('situacao', e.target.value as Filtro['situacao'])}
              opcoes={[
                { valor: 'ativos', rotulo: 'Ativos' },
                { valor: 'inativos', rotulo: 'Inativos' },
                { valor: 'todos', rotulo: 'Ativos e inativos' },
              ]}
              ajuda="Pacientes de alta nunca entram."
            />
            <CampoEscolha
              rotulo="Com pagamento em aberto"
              value={f.devendoMes ?? ''}
              onChange={(e) => muda('devendoMes', e.target.value || null)}
              opcoes={[
                { valor: '', rotulo: 'Não filtrar' },
                ...mesesParaCobrar(hoje, f.devendoMes).map((m) => ({
                  valor: m,
                  rotulo: `Devendo sessões de ${nomeDoMes(m)}`,
                })),
              ]}
              ajuda="Só quem ainda tem sessão a receber naquele mês. Quem paga sai da lista sozinho."
            />
          </div>
          {atendimento && (
            <Marcas titulo="Tipo de paciente">
              {atendimento.tipos.map((t) => (
                <Marca
                  key={t.id}
                  rotulo={t.nome}
                  marcado={f.tipos.includes(t.id)}
                  aoMudar={(sim) => alternar('tipos', t.id, sim)}
                />
              ))}
            </Marcas>
          )}
          {convenios.length > 0 && (
            <Marcas titulo="Convênio ou plataforma">
              {convenios.map((c) => (
                <Marca
                  key={c.id}
                  rotulo={c.nome}
                  marcado={f.convenios.includes(c.id)}
                  aoMudar={(sim) => alternar('convenios', c.id, sim)}
                />
              ))}
            </Marcas>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Faixa
              rotulo="Dias desde a última sessão"
              de={f.semVirMin}
              ate={f.semVirMax}
              aoMudar={(de, ate) => aoMudar({ ...f, semVirMin: de, semVirMax: ate })}
            />
            <Faixa
              rotulo="Idade"
              de={f.idadeMin}
              ate={f.idadeMax}
              aoMudar={(de, ate) => aoMudar({ ...f, idadeMin: de, idadeMax: ate })}
            />
            <Faixa
              rotulo="Sessões feitas"
              de={f.sessoesMin}
              ate={f.sessoesMax}
              aoMudar={(de, ate) => aoMudar({ ...f, sessoesMin: de, sessoesMax: ate })}
            />
            <Numero
              rotulo="Faltas nos últimos 90 dias (pelo menos)"
              valor={f.faltasMin}
              aoMudar={(v) => muda('faltasMin', v)}
            />
            <Numero
              rotulo="Aniversário nos próximos (dias)"
              valor={f.aniversarioDias}
              aoMudar={(v) => muda('aniversarioDias', v)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={f.semMarcada}
              onChange={(e) => muda('semMarcada', e.target.checked)}
              className="size-4 accent-[var(--primaria)]"
            />
            Só quem não tem sessão marcada
          </label>
        </>
      )}

      <div className="flex flex-col gap-1.5">
        <CampoTexto
          rotulo="Adicionar paciente pelo nome"
          placeholder="Digite parte do nome"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        {achados.length > 0 && (
          <ul aria-label="Pacientes encontrados" className="m-0 flex list-none flex-col p-0">
            {achados.map((p) => (
              <li key={p.id} className="flex items-center gap-2 border-t border-borda-suave py-1">
                <span className="flex-1 truncate text-sm">
                  {p.nome}
                  {p.status === 'inativo' && (
                    <span className="text-xs text-texto-suave"> (inativo)</span>
                  )}
                </span>
                <Botao tamanho="pequeno" onClick={() => incluir(p.id)}>
                  <Plus size={14} aria-hidden />
                  Incluir {p.nome.split(' ')[0]}
                </Botao>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-sm font-semibold">
          Entram nesta campanha:{' '}
          <span className="tabular-nums" data-testid="contagem-publico">
            {entram.length} {entram.length === 1 ? 'paciente' : 'pacientes'}
          </span>
        </h3>
        {entram.length > 0 && (
          <ul
            aria-label="Quem entra"
            className="m-0 flex max-h-64 list-none flex-col overflow-y-auto p-0"
          >
            {entram.slice(0, MOSTRAR).map(({ paciente: p, motivo }) => (
              <li key={p.id} className="flex items-center gap-2 border-t border-borda-suave py-1">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{p.nome}</span>
                  <span className="truncate text-xs text-texto-suave">{motivo}</span>
                </span>
                <button
                  type="button"
                  aria-label={`Tirar ${p.nome}`}
                  title="Tirar desta campanha"
                  onClick={() => tirar(p.id)}
                  className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
                >
                  <X size={15} aria-hidden />
                </button>
              </li>
            ))}
            {entram.length > MOSTRAR && (
              <li className="border-t border-borda-suave py-1 text-xs text-texto-suave">
                e mais {entram.length - MOSTRAR}
              </li>
            )}
          </ul>
        )}
        {f.excluir.length > 0 && (
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
            Tirados por você:
            {f.excluir.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  muda(
                    'excluir',
                    f.excluir.filter((x) => x !== id),
                  )
                }
                className="rounded-full bg-superficie px-2 py-0.5 text-texto hover:bg-borda"
                title="Devolver à campanha"
              >
                {porId.get(id)?.nome ?? 'paciente apagado'} ↺
              </button>
            ))}
          </p>
        )}
      </div>
    </fieldset>
  );
}

function Marcas({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">
        {titulo} <span className="font-normal text-texto-suave">(nenhum marcado = todos)</span>
      </span>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">{children}</div>
    </div>
  );
}

function Marca({
  rotulo,
  marcado,
  aoMudar,
}: {
  rotulo: string;
  marcado: boolean;
  aoMudar: (sim: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input
        type="checkbox"
        checked={marcado}
        onChange={(e) => aoMudar(e.target.checked)}
        className="size-4 accent-[var(--primaria)]"
      />
      {rotulo}
    </label>
  );
}

const numero = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v))));

const ESTILO_NUMERO =
  'h-11 w-full min-w-0 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria';

function Numero({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (v: number | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {rotulo}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={valor ?? ''}
        onChange={(e) => aoMudar(numero(e.target.value))}
        className={ESTILO_NUMERO}
      />
    </label>
  );
}

function Faixa({
  rotulo,
  de,
  ate,
  aoMudar,
}: {
  rotulo: string;
  de: number | null;
  ate: number | null;
  aoMudar: (de: number | null, ate: number | null) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-medium">{rotulo}</legend>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label={`${rotulo}: de`}
          placeholder="de"
          value={de ?? ''}
          onChange={(e) => aoMudar(numero(e.target.value), ate)}
          className={ESTILO_NUMERO}
        />
        <span className="text-sm text-texto-suave">a</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label={`${rotulo}: até`}
          placeholder="até"
          value={ate ?? ''}
          onChange={(e) => aoMudar(de, numero(e.target.value))}
          className={ESTILO_NUMERO}
        />
      </div>
    </fieldset>
  );
}

/** Os últimos 24 meses (do mais novo), mais o mês já escolhido se ficou mais para trás. */
function mesesParaCobrar(hoje: string, escolhido: string | null | undefined): string[] {
  const r: string[] = [];
  let a = Number(hoje.slice(0, 4));
  let m = Number(hoje.slice(5, 7));
  for (let i = 0; i < 24; i++) {
    r.push(`${a}-${String(m).padStart(2, '0')}`);
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
  }
  if (escolhido && !r.includes(escolhido)) r.push(escolhido);
  return r;
}
