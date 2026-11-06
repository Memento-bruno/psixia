// No fim do registro da sessão (06/11), tudo opcional e rápido: a nota de progresso (0 a 10) de cada
// meta do plano e a medida curta de aliança (instrumento próprio do Psixia, app/alianca.ts), que a
// psicóloga registra ou passa o aparelho para o paciente responder. Grava junto com a sessão.
import { Botao, Info } from '@psixia/ui';
import { HeartHandshake, Target, Trash2, UserRound } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITENS_ALIANCA, mediaAlianca, NOME_INSTRUMENTO } from '../app/alianca';
import { pedir } from '../banco/cliente';
import type { Meta, QuemRespondeu } from '../banco/clinico';

const NOTAS = Array.from({ length: 11 }, (_, i) => i);

export const fmtNota = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Fila de 0 a 10 (tocar de novo na nota escolhida tira a nota). */
export function Nota010({
  rotulo,
  valor,
  aoMudar,
  grande = false,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (n: number | null) => void;
  grande?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="flex w-full gap-0.5">
      {NOTAS.map((n) => {
        const ativo = valor === n;
        return (
          // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como fila de notas
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-label={String(n)}
            onClick={() => aoMudar(ativo ? null : n)}
            className={`min-w-0 flex-1 rounded-[6px] tabular-nums transition-colors ${
              grande ? 'h-12 text-base' : 'h-8 text-xs'
            } ${ativo ? 'bg-primaria font-bold text-sobre-primaria' : 'bg-superficie text-texto-suave hover:text-texto'}`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

type Alianca = { respostas: (number | null)[]; respondidoPor: QuemRespondeu };

/** O estado das notas e da aliança de um registro; `gravar` vai depois da sessão salva. */
export function useAcompanhamento(pacienteId: string, sessaoId?: string) {
  const [metas, setMetas] = useState<Meta[]>();
  const [notas, setNotas] = useState<Record<string, number | null>>({});
  const [alianca, setAlianca] = useState<Alianca | null>(null);
  const mudou = useRef({ notas: new Set<string>(), alianca: false });

  const carregar = useCallback(async () => {
    const [ms, a] = await Promise.all([
      pedir('listarMetas', { pacienteId }),
      sessaoId ? pedir('acompanhamentoDaSessao', { sessaoId }) : null,
    ]);
    setMetas(ms.filter((m) => m.status === 'ativa' || (a && m.id in a.notas)));
    setNotas(a?.notas ?? {});
    setAlianca(a?.alianca ?? null);
    mudou.current = { notas: new Set(), alianca: false };
  }, [pacienteId, sessaoId]);
  useEffect(() => {
    void carregar().catch(() => setMetas([]));
  }, [carregar]);

  return {
    metas,
    notas,
    alianca,
    mudarNota(metaId: string, n: number | null) {
      mudou.current.notas.add(metaId);
      setNotas((x) => ({ ...x, [metaId]: n }));
    },
    mudarAlianca(a: Alianca | null) {
      mudou.current.alianca = true;
      setAlianca(a);
    },
    /** Grava o que mudou, na sessão já salva. */
    async gravar(id: string) {
      const m = mudou.current;
      if (!m.notas.size && !m.alianca) return;
      const completa = alianca?.respostas.every((r) => r !== null);
      await pedir('salvarAcompanhamento', {
        sessaoId: id,
        notas: Object.fromEntries([...m.notas].map((k) => [k, notas[k] ?? null])),
        ...(m.alianca
          ? {
              alianca:
                alianca && completa
                  ? {
                      respostas: alianca.respostas as number[],
                      respondidoPor: alianca.respondidoPor,
                    }
                  : null,
            }
          : {}),
      });
      mudou.current = { notas: new Set(), alianca: false };
    },
    /** Sessão nova registrada na ficha: o formulário recomeça. */
    zerar() {
      setNotas({});
      setAlianca(null);
      mudou.current = { notas: new Set(), alianca: false };
    },
  };
}

export type EstadoAcompanhamento = ReturnType<typeof useAcompanhamento>;

export function AcompanhamentoSessao({ a }: { a: EstadoAcompanhamento }) {
  const [pacienteResponde, setPacienteResponde] = useState(false);
  if (!a.metas) return null;
  const comNota = Object.values(a.notas).filter((n) => n !== null && n !== undefined).length;
  const al = a.alianca;
  const completa = al?.respostas.every((r) => r !== null);
  const resumo = [
    a.metas.length ? `${comNota} de ${a.metas.length} metas com nota` : null,
    completa && al ? `aliança ${fmtNota(mediaAlianca(al.respostas as number[]))}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <details className="rounded-ui bg-superficie px-3 py-2 text-sm" open={comNota > 0 || !!al}>
      <summary className="cursor-pointer font-medium text-texto-suave">
        Metas e aliança{' '}
        <span className="font-normal">(opcional{resumo ? ` · ${resumo}` : ''})</span>
      </summary>
      <div className="mt-3 flex flex-col gap-4 pb-1">
        <div className="flex flex-col gap-2">
          <h4 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
            <Target size={15} aria-hidden className="text-primaria" />
            Progresso nas metas
            <Info rotulo="Sobre a nota de progresso">
              De 0 (não avançou) a 10 (alcançada), pelo que você percebeu nesta sessão. Só as metas
              em andamento aparecem. O gráfico fica na ficha, em Plano e metas.
            </Info>
          </h4>
          {a.metas.length === 0 ? (
            <p className="m-0 text-xs text-texto-suave">
              Sem metas em andamento. Elas se criam na ficha, em Plano e metas.
            </p>
          ) : (
            a.metas.map((m) => (
              <div key={m.id} className="flex flex-col gap-1">
                <span className="text-sm">{m.texto}</span>
                <Nota010
                  rotulo={`Progresso: ${m.texto}`}
                  valor={a.notas[m.id] ?? null}
                  aoMudar={(n) => a.mudarNota(m.id, n)}
                />
              </div>
            ))
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="m-0 flex items-center gap-1.5 text-sm font-semibold">
            <HeartHandshake size={15} aria-hidden className="text-primaria" />
            Aliança
            <Info rotulo="Sobre a medida de aliança">
              {NOME_INSTRUMENTO}: quatro perguntas de 0 a 10, escritas para o Psixia (não é uma
              escala publicada nem teste psicológico). Serve para acompanhar a parceria ao longo do
              tempo e conversar sobre ela. Você pode registrar o que percebeu ou passar o aparelho
              para o paciente responder.
            </Info>
          </h4>
          {!al ? (
            <div className="flex flex-wrap gap-2">
              <Botao
                type="button"
                tamanho="pequeno"
                onClick={() =>
                  a.mudarAlianca({
                    respostas: ITENS_ALIANCA.map(() => null),
                    respondidoPor: 'psicologa',
                  })
                }
              >
                Registrar eu mesma
              </Botao>
              <Botao
                type="button"
                tamanho="pequeno"
                onClick={() => {
                  a.mudarAlianca({
                    respostas: ITENS_ALIANCA.map(() => null),
                    respondidoPor: 'paciente',
                  });
                  setPacienteResponde(true);
                }}
              >
                <UserRound size={15} aria-hidden />
                Paciente responde aqui
              </Botao>
            </div>
          ) : (
            <>
              <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-texto-suave">
                {al.respondidoPor === 'paciente'
                  ? 'Respondida pelo paciente'
                  : 'Registrada por você'}
                {completa && ` · média ${fmtNota(mediaAlianca(al.respostas as number[]))}`}
                <Botao
                  type="button"
                  variante="apagar"
                  tamanho="pequeno"
                  onClick={() => a.mudarAlianca(null)}
                >
                  <Trash2 size={14} aria-hidden />
                  Tirar
                </Botao>
              </p>
              {al.respondidoPor === 'psicologa' &&
                ITENS_ALIANCA.map((item, i) => (
                  <div key={item.nome} className="flex flex-col gap-1">
                    <span className="text-sm">
                      <strong>{item.nome}.</strong> {item.pergunta}
                    </span>
                    <Nota010
                      rotulo={`Aliança: ${item.nome}`}
                      valor={al.respostas[i] ?? null}
                      aoMudar={(n) => {
                        const r = [...al.respostas];
                        r[i] = n;
                        a.mudarAlianca({ ...al, respostas: r });
                      }}
                    />
                  </div>
                ))}
              {al.respondidoPor === 'paciente' && !completa && (
                <Botao type="button" tamanho="pequeno" onClick={() => setPacienteResponde(true)}>
                  Passar de novo para o paciente
                </Botao>
              )}
            </>
          )}
        </div>
      </div>
      {pacienteResponde && al && (
        <PacienteResponde
          inicial={al.respostas}
          aoTerminar={(respostas) => {
            a.mudarAlianca({ respostas, respondidoPor: 'paciente' });
            setPacienteResponde(false);
          }}
        />
      )}
    </details>
  );
}

/**
 * Tela cheia, só com as quatro perguntas: a psicóloga entrega o aparelho e nada mais da ficha
 * aparece. "Pronto" devolve.
 */
function PacienteResponde({
  inicial,
  aoTerminar,
}: {
  inicial: (number | null)[];
  aoTerminar: (r: (number | null)[]) => void;
}) {
  const [r, setR] = useState(inicial);
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  const pronto = r.every((x) => x !== null);
  return (
    <dialog
      ref={dialogo}
      aria-label="Perguntas para o paciente"
      onCancel={(e) => {
        e.preventDefault();
        aoTerminar(r);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-fundo p-0 text-texto"
    >
      <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-1">
          <h2 className="m-0 text-xl font-bold">Como foi a sessão de hoje para você?</h2>
          <p className="m-0 text-sm text-texto-suave">
            Toque em um número de 0 a 10 em cada pergunta. Não há resposta certa: é para a sua
            psicóloga entender como vocês estão trabalhando juntas.
          </p>
        </header>
        {ITENS_ALIANCA.map((item, i) => (
          <fieldset key={item.nome} className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 text-base font-semibold">{item.pergunta}</legend>
            <Nota010
              grande
              rotulo={item.pergunta}
              valor={r[i] ?? null}
              aoMudar={(n) =>
                setR((x) => {
                  const y = [...x];
                  y[i] = n;
                  return y;
                })
              }
            />
            <div className="flex justify-between text-xs text-texto-suave">
              <span>0 · {item.zero}</span>
              <span>10 · {item.dez}</span>
            </div>
          </fieldset>
        ))}
        <Botao
          type="button"
          variante="primaria"
          disabled={!pronto}
          onClick={() => {
            dialogo.current?.close();
            aoTerminar(r);
          }}
        >
          Pronto, devolver para a psicóloga
        </Botao>
      </div>
    </dialog>
  );
}
