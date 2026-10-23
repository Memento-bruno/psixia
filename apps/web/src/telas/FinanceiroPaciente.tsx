// Financeiro do paciente, como a tabela do app antigo (§6.8): valor, presença e pagamento editados na
// própria linha, e o que se faz com várias sessões de uma vez (pagar, recibo, declaração, lixeira).
// Diferente do antigo, cada mudança grava na hora e o recibo sai do que está gravado.
import {
  formatarReais,
  lerReais,
  linkWhatsApp,
  mensagemCobranca,
  type Presenca,
  resumoFinanceiro,
  situacaoFinanceira,
} from '@psieasy/core';
import { Botao, FaixaDeNumeros, Segmentado } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { FileText, MessageCircle, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { SessaoCompleta } from '../banco/sessoes';
import { emitirDocumento, entregar, FaltaProfissional } from '../documentos/emitir';
import type { TipoDocumento } from '../documentos/textos';
import { dataComDia, EtiquetaSituacao } from './comum';

type Filtro = 'todas' | 'a_receber' | 'pagas';

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));

export function FinanceiroPaciente({
  ficha,
  recarregar,
}: {
  ficha: FichaPaciente;
  recarregar: () => Promise<void>;
}) {
  const app = useSessao();
  const resumo = resumoFinanceiro(ficha.sessoes);
  const [filtro, setFiltro] = useState<Filtro>(resumo.aReceberCentavos > 0 ? 'a_receber' : 'todas');
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  const [documento, setDocumento] = useState<
    | { gerando: TipoDocumento }
    | { numero: string; arquivo: File }
    | { erro: string; semProfissional: boolean }
  >();
  const mensagem = mensagemCobranca(ficha.nome, ficha.sessoes);

  const visiveis = ficha.sessoes.filter((s) => {
    const sit = situacaoFinanceira(s);
    return filtro === 'todas' || (filtro === 'pagas' ? sit === 'recebido' : sit === 'a_receber');
  });
  const selecionadas = ficha.sessoes.filter((s) => marcadas.has(s.id));
  const total = selecionadas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
  const todasMarcadas = visiveis.length > 0 && visiveis.every((s) => marcadas.has(s.id));

  async function gravar(acao: () => Promise<unknown>) {
    setGravando(true);
    try {
      await acao();
      await Promise.all([recarregar(), app.recarregar()]);
    } finally {
      setGravando(false);
    }
  }

  const alternar = (id: string) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function emitir(tipo: TipoDocumento) {
    setDocumento({ gerando: tipo });
    try {
      setDocumento(await emitirDocumento(tipo, ficha, selecionadas));
    } catch (e) {
      setDocumento({
        erro: (e as Error).message,
        semProfissional: e instanceof FaltaProfissional,
      });
    }
  }

  async function lixeira() {
    const n = selecionadas.length;
    if (!window.confirm(`Mandar ${n} ${n === 1 ? 'sessão' : 'sessões'} para a lixeira?`)) return;
    await gravar(() => pedir('arquivarSessoes', { ids: [...marcadas] }));
    setMarcadas(new Set());
  }

  const podeRecibo = selecionadas.length > 0 && selecionadas.every((s) => s.paga === true);
  const podeDeclaracao =
    selecionadas.length > 0 && selecionadas.every((s) => s.presenca === 'presente');

  return (
    <>
      <FaixaDeNumeros
        itens={[
          { rotulo: 'Recebido', valor: formatarReais(resumo.recebidoCentavos) },
          {
            rotulo: 'A receber',
            valor: formatarReais(resumo.aReceberCentavos),
            tom: resumo.aReceberCentavos ? 'perigo' : 'normal',
          },
          {
            rotulo: 'Presença',
            valor: resumo.presenca === null ? '–' : `${Math.round(resumo.presenca * 100)}%`,
          },
        ]}
      />
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
        <div className="w-full sm:w-80">
          <Segmentado<Filtro>
            rotulo="Mostrar"
            valor={filtro}
            aoMudar={(f) => {
              setFiltro(f);
              setMarcadas(new Set());
            }}
            opcoes={[
              { valor: 'a_receber', rotulo: 'A receber', contagem: resumo.sessoesAReceber },
              { valor: 'pagas', rotulo: 'Pagas' },
              { valor: 'todas', rotulo: 'Todas' },
            ]}
          />
        </div>
        {ficha.celular_e164 && mensagem && (
          <a
            href={linkWhatsApp(ficha.celular_e164, mensagem)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium text-texto no-underline hover:bg-borda"
          >
            <MessageCircle size={16} aria-hidden />
            Cobrar no WhatsApp
          </a>
        )}
      </div>
      {!ficha.celular_e164 && mensagem && (
        <p className="m-0 px-4 pt-2 text-xs text-texto-suave">
          Cadastre o celular para mandar a cobrança pelo WhatsApp.
        </p>
      )}

      {visiveis.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">
          {filtro === 'a_receber' ? 'Nada a receber.' : 'Nenhuma sessão.'}
        </p>
      ) : (
        <div className="overflow-x-auto px-4 pt-3 pb-4">
          <table className="w-full border-collapse text-sm" aria-label="Sessões do financeiro">
            <thead>
              <tr className="border-b border-borda text-left text-xs text-texto-suave">
                <th className="w-8 py-2 font-normal">
                  <input
                    type="checkbox"
                    aria-label="Marcar todas"
                    className="size-4 accent-primaria"
                    checked={todasMarcadas}
                    onChange={() =>
                      setMarcadas(todasMarcadas ? new Set() : new Set(visiveis.map((s) => s.id)))
                    }
                  />
                </th>
                <th className="py-2 font-normal">Data</th>
                <th className="w-28 py-2 font-normal">Valor</th>
                <th className="py-2 font-normal">Presença</th>
                <th className="hidden py-2 font-normal sm:table-cell">Pagamento</th>
                <th className="hidden py-2 font-normal md:table-cell">Situação</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((s) => (
                <LinhaFinanceiro
                  key={`${s.id}:${s.valor_centavos}`}
                  sessao={s}
                  pacienteId={ficha.id}
                  marcada={marcadas.has(s.id)}
                  alternar={() => alternar(s.id)}
                  gravar={gravar}
                  bloqueado={gravando}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(selecionadas.length > 0 || documento) && (
        <div className="sticky bottom-20 z-10 border-t border-borda bg-superficie-elevada px-4 py-3 shadow-ui md:bottom-0">
          {selecionadas.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-semibold tabular-nums">
                {selecionadas.length} {selecionadas.length === 1 ? 'sessão' : 'sessões'} ·{' '}
                {formatarReais(total)}
              </span>
              <Botao
                variante="primaria"
                disabled={gravando}
                onClick={() =>
                  void gravar(() => pedir('marcarPagas', { ids: [...marcadas], paga: true }))
                }
              >
                Marcar pagas
              </Botao>
              <Botao
                disabled={gravando}
                onClick={() =>
                  void gravar(() => pedir('marcarPagas', { ids: [...marcadas], paga: false }))
                }
              >
                Não pagas
              </Botao>
              <Botao
                disabled={!podeRecibo || (documento !== undefined && 'gerando' in documento)}
                onClick={() => void emitir('recibo')}
                title={podeRecibo ? undefined : 'Recibo só de sessões pagas'}
              >
                <FileText size={16} aria-hidden />
                Recibo
              </Botao>
              <Botao
                disabled={!podeDeclaracao || (documento !== undefined && 'gerando' in documento)}
                onClick={() => void emitir('declaracao')}
                title={
                  podeDeclaracao ? undefined : 'Declaração só de sessões com o paciente presente'
                }
              >
                <FileText size={16} aria-hidden />
                Declaração
              </Botao>
              <Botao variante="perigo" disabled={gravando} onClick={() => void lixeira()}>
                <Trash2 size={16} aria-hidden />
                <span className="sr-only md:not-sr-only">Lixeira</span>
              </Botao>
            </div>
          )}
          {documento && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" role="status">
              {'gerando' in documento && (
                <span className="text-texto-suave">
                  Gerando o PDF… na primeira vez leva alguns segundos.
                </span>
              )}
              {'numero' in documento && (
                <>
                  <span>Documento nº {documento.numero} pronto.</span>
                  <Botao variante="primaria" onClick={() => void entregar(documento.arquivo)}>
                    Abrir o PDF
                  </Botao>
                  <button
                    type="button"
                    className="text-xs text-texto-suave"
                    onClick={() => setDocumento(undefined)}
                  >
                    Fechar
                  </button>
                </>
              )}
              {'erro' in documento && (
                <span className="text-perigo" role="alert">
                  {documento.erro}{' '}
                  {documento.semProfissional && (
                    <Link to="/configuracoes/profissional" className="text-primaria">
                      Preencher agora
                    </Link>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function LinhaFinanceiro({
  sessao: s,
  pacienteId,
  marcada,
  alternar,
  gravar,
  bloqueado,
}: {
  sessao: SessaoCompleta;
  pacienteId: string;
  marcada: boolean;
  alternar: () => void;
  gravar: (acao: () => Promise<unknown>) => Promise<void>;
  bloqueado: boolean;
}) {
  const [valor, setValor] = useState(reais(s.valor_centavos));
  const [erroValor, setErroValor] = useState(false);
  const data = s.data ? dataComDia(s.data) : 'Sem data';

  function salvarValor() {
    const texto = valor.trim();
    const centavos = texto ? lerReais(texto) : null;
    if (texto && centavos === null) {
      setErroValor(true);
      return;
    }
    setErroValor(false);
    if (centavos === s.valor_centavos) return;
    void gravar(() => pedir('definirValor', { ids: [s.id], centavos }));
  }

  const pagamento = (
    <button
      type="button"
      disabled={bloqueado}
      aria-label={`Pagamento de ${data}: ${s.paga ? 'paga' : 'não paga'}. Trocar`}
      onClick={() => void gravar(() => pedir('marcarPagas', { ids: [s.id], paga: !s.paga }))}
      className={`h-8 rounded-ui px-2.5 text-xs font-semibold whitespace-nowrap ${
        s.paga ? 'bg-sucesso-fundo text-sucesso' : 'bg-superficie text-texto-suave'
      }`}
    >
      {s.paga ? 'Paga' : 'Não paga'}
    </button>
  );

  return (
    <tr className={`border-b border-borda-suave ${marcada ? 'bg-superficie' : ''}`}>
      <td className="py-1.5">
        <input
          type="checkbox"
          className="size-4 accent-primaria"
          aria-label={`Marcar ${data}`}
          checked={marcada}
          onChange={alternar}
        />
      </td>
      <td className="py-1.5 whitespace-nowrap tabular-nums">
        <Link
          to="/pacientes/$id/sessoes/$sessao"
          params={{ id: pacienteId, sessao: s.id }}
          className="text-texto no-underline hover:underline"
        >
          {data}
        </Link>
        {s.hora_inicio && (
          <span className="hidden text-texto-suave sm:inline"> · {s.hora_inicio}</span>
        )}
        <div className="pt-1 sm:hidden">{pagamento}</div>
      </td>
      <td className="py-1.5 pr-2">
        <input
          inputMode="decimal"
          aria-label={`Valor de ${data}`}
          aria-invalid={erroValor || undefined}
          value={valor}
          placeholder="0,00"
          onChange={(e) => setValor(e.target.value)}
          onBlur={salvarValor}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className={`h-8 w-24 rounded-ui border bg-superficie px-2 text-right tabular-nums outline-none focus:border-primaria ${
            erroValor ? 'border-perigo' : 'border-transparent'
          }`}
        />
      </td>
      <td className="py-1.5 pr-2">
        <select
          aria-label={`Presença de ${data}`}
          disabled={bloqueado}
          value={s.presenca ?? ''}
          onChange={(e) =>
            void gravar(() =>
              pedir('marcarPresenca', {
                ids: [s.id],
                presenca: (e.target.value || null) as Presenca | null,
              }),
            )
          }
          className="h-8 rounded-ui border border-transparent bg-superficie px-1.5 text-sm"
        >
          <option value="">A marcar</option>
          <option value="presente">Presente</option>
          <option value="falta">Faltou</option>
          <option value="falta_justificada">Justificada</option>
        </select>
      </td>
      <td className="hidden py-1.5 pr-2 sm:table-cell">{pagamento}</td>
      <td className="hidden py-1.5 md:table-cell">
        <EtiquetaSituacao situacao={situacaoFinanceira(s)} />
      </td>
    </tr>
  );
}
