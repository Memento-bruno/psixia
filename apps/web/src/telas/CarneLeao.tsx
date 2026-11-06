// Financeiro › Despesas e impostos: a prévia do Carnê-Leão e o simulador PF x PJ (grupo B,
// 06/11/2026). As contas ficam em app/despesas.ts e as tabelas da Receita em @psixia/core ›
// impostos. Sempre estimativa.
import {
  CODIGO_DARF_CARNE_LEAO,
  DESCONTO_SIMPLIFICADO_MENSAL,
  dataBr,
  hojeLocal,
  lerReais,
} from '@psixia/core';
import { CampoTexto, Info } from '@psixia/ui';
import { Calculator, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type InssPf, mediaUltimos12, simularPfPj } from '../app/despesas';
import { avisarMudancaFiscal, type DadosFiscais } from '../app/fiscalDoAno';
import { nomeDoMes, quandoVence } from '../app/obrigacoes';
import { useTelaMedia } from '../app/telaLarga';
import { pedir } from '../banco/cliente';
import { Caixa, classeSelect, reais, Valor } from './Despesas';
import { reais as reaisCampo } from './FormPaciente';

const porcento = (a: number) =>
  `${(a * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

const ESTIMATIVA =
  'Estimativa feita pelo Psixia com as sessões e parcelas de pacote pagas (pelo dia do pagamento; nas mais antigas, pelo dia da sessão) e o seu livro-caixa. Confira com seu contador antes de pagar: o valor oficial sai no Carnê-Leão Web, no e-CAC.';

/** O mês do DARF que vence agora: o anterior ao de hoje. */
const mesDoProximoDarf = (hoje: string) => {
  const a = Number(hoje.slice(0, 4));
  const m = Number(hoje.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
};

export function AbaCarneLeao({ fiscal }: { fiscal: DadosFiscais }) {
  const hoje = hojeLocal();
  const largo = useTelaMedia();
  const [mes, setMes] = useState(mesDoProximoDarf(hoje));
  const ano = mes.slice(0, 4);
  const meses = fiscal.carneLeao(ano);
  const m = meses.find((x) => x.mes === mes);
  const incluir = fiscal.config?.incluirConvenios ?? false;

  const mudarConvenios = async (v: boolean) => {
    if (!fiscal.config) return;
    await pedir('salvarFiscal', { config: { ...fiscal.config, incluirConvenios: v } });
    await fiscal.recarregar();
    avisarMudancaFiscal();
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <CampoTexto
          rotulo="Mês"
          type="month"
          value={mes}
          onChange={(e) => e.target.value && setMes(e.target.value)}
          className="w-44"
        />
        <label className="flex items-center gap-2 pb-3 text-sm">
          <input
            type="checkbox"
            checked={incluir}
            onChange={(e) => void mudarConvenios(e.target.checked)}
            className="size-4 accent-[var(--primaria)]"
          />
          Contar convênios e plataformas
          <Info rotulo="Sobre convênios e plataformas">
            O Carnê-Leão é sobre o que você recebe de pessoa física. Convênios e plataformas
            costumam pagar como empresa e entram de outro jeito na declaração. Se os seus pagam como
            pessoa física, marque aqui.
          </Info>
        </label>
      </div>

      {m && (
        <Caixa icone={Calculator} titulo={`Carnê-Leão de ${nomeDoMes(mes)}`} info={ESTIMATIVA}>
          {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
          <div
            role="group"
            aria-label="Prévia do mês"
            className="grid grid-cols-2 gap-3 md:grid-cols-4"
          >
            <Valor rotulo="Recebido de pacientes" valor={reais(m.receita)} />
            <Valor
              rotulo={m.simplificado ? 'Desconto simplificado' : 'Livro-caixa usado'}
              valor={reais(m.deducao)}
              detalhe={
                m.simplificado
                  ? `rendeu mais que o livro-caixa (${reais(m.livroCaixa + m.saldoAnterior)})`
                  : m.saldoAnterior
                    ? `${reais(m.livroCaixa)} do mês + ${reais(m.saldoAnterior)} de antes`
                    : undefined
              }
            />
            <Valor
              rotulo="Base de cálculo"
              valor={reais(m.base)}
              detalhe={m.base > 0 ? `faixa de ${porcento(m.imposto.aliquota)}` : 'sem imposto'}
            />
            <Valor
              rotulo={`DARF ${CODIGO_DARF_CARNE_LEAO} estimado`}
              valor={reais(m.darf)}
              forte
              detalhe={`vence ${dataBr(m.vencimento)}${m.vencimento >= hoje ? ` (${quandoVence(hoje, m.vencimento)})` : ''}`}
            />
          </div>
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-texto-suave">Imposto pela tabela</dt>
            <dd className="m-0 text-right tabular-nums">{reais(m.imposto.pelaTabela)}</dd>
            {m.imposto.tabela.reducao && (
              <>
                <dt className="flex items-center gap-1.5 text-texto-suave">
                  Redução de 2026
                  <Info rotulo="Sobre a redução de 2026">
                    Lei 15.270/2025: quem recebe até R$ 5.000,00 no mês tem o imposto reduzido em
                    até R$ 312,89; de R$ 5.000,01 a R$ 7.350,00, a redução diminui aos poucos. O
                    Psixia calcula sobre o total recebido no mês (antes do livro-caixa), o que dá o
                    valor mais alto.
                  </Info>
                </dt>
                <dd className="m-0 text-right tabular-nums">− {reais(m.imposto.reducao)}</dd>
              </>
            )}
            {m.acumulado > 0 && (
              <>
                <dt className="text-texto-suave">De meses anteriores (abaixo de R$ 10,00)</dt>
                <dd className="m-0 text-right tabular-nums">+ {reais(m.acumulado)}</dd>
              </>
            )}
            {m.saldoSeguinte > 0 && (
              <>
                <dt className="text-texto-suave">Livro-caixa que passa para o mês seguinte</dt>
                <dd className="m-0 text-right tabular-nums">{reais(m.saldoSeguinte)}</dd>
              </>
            )}
          </dl>
          {m.darf === 0 && m.imposto.imposto + m.acumulado > 0 && (
            <p className="m-0 text-xs text-texto-suave">
              Abaixo de R$ 10,00 o DARF não é pago: o valor soma com o do mês seguinte.
            </p>
          )}
          <p className="m-0 text-xs text-texto-suave">
            {m.imposto.tabela.fonte} No mês, vale o que for maior: o livro-caixa ou o desconto
            simplificado de {reais(DESCONTO_SIMPLIFICADO_MENSAL)}.
          </p>
        </Caixa>
      )}

      <Caixa icone={Calculator} titulo={`Mês a mês em ${ano}`} info={ESTIMATIVA}>
        {largo ? (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-texto-suave">
                <th className="py-1 font-medium">Mês</th>
                <th className="py-1 text-right font-medium">Recebido</th>
                <th className="py-1 text-right font-medium">Dedução</th>
                <th className="py-1 text-right font-medium">Base</th>
                <th className="py-1 text-right font-medium">DARF</th>
                <th className="py-1 text-right font-medium">Vencimento</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((x) => (
                <tr
                  key={x.mes}
                  className={`border-t border-borda-suave ${x.mes === mes ? 'bg-info-fundo' : ''}`}
                >
                  <td className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setMes(x.mes)}
                      className="cursor-pointer bg-transparent p-0 text-left text-primaria first-letter:uppercase"
                    >
                      {nomeDoMes(x.mes).split(' de ')[0]}
                    </button>
                  </td>
                  <td className="py-1.5 text-right">{reais(x.receita)}</td>
                  <td className="py-1.5 text-right">{reais(x.deducao)}</td>
                  <td className="py-1.5 text-right">{reais(x.base)}</td>
                  <td className="py-1.5 text-right font-semibold">{reais(x.darf)}</td>
                  <td className="py-1.5 text-right">{dataBr(x.vencimento)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {meses.map((x) => (
              <li key={x.mes} className="border-t border-borda-suave first:border-t-0">
                <button
                  type="button"
                  onClick={() => setMes(x.mes)}
                  className={`flex w-full items-center gap-2 bg-transparent px-1 py-2 text-left ${x.mes === mes ? 'bg-info-fundo' : ''}`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold first-letter:uppercase">
                      {nomeDoMes(x.mes).split(' de ')[0]}
                    </span>
                    <span className="text-xs text-texto-suave tabular-nums">
                      recebido {reais(x.receita)} · base {reais(x.base)}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{reais(x.darf)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Caixa>
    </>
  );
}

// ─── Simulador PF x PJ ───────────────────────────────────────────────────────────────────────

export function AbaSimulador({ fiscal }: { fiscal: DadosFiscais }) {
  const hoje = hojeLocal();
  const mesAtual = hoje.slice(0, 7);
  const [receita, setReceita] = useState(() =>
    reaisCampo(mediaUltimos12(fiscal.receitas, mesAtual) || 800_000),
  );
  const [despesas, setDespesas] = useState(() =>
    reaisCampo(mediaUltimos12(fiscal.livroCaixa, mesAtual)),
  );
  const [contador, setContador] = useState('300,00');
  const [inss, setInss] = useState<InssPf>('normal');
  const r = lerReais(receita) ?? 0;
  const cenarios = useMemo(
    () =>
      simularPfPj({
        receita: r,
        despesas: lerReais(despesas) ?? 0,
        inssPf: inss,
        contadorPj: lerReais(contador) ?? 0,
        mes: mesAtual,
      }),
    [r, despesas, inss, contador, mesAtual],
  );
  const melhor = Math.min(...cenarios.filter((c) => !c.aviso).map((c) => c.total));

  return (
    <>
      <Caixa
        icone={Scale}
        titulo="Pessoa física ou empresa?"
        info="Uma comparação simples, por mês, para conversar com o contador. Como empresa, a psicóloga vai para o Simples Nacional: no Anexo III, se o pró-labore for pelo menos 28% da receita (o Fator R); senão, no Anexo V. Psicóloga não pode ser MEI. Não entram: ISS fixo da prefeitura, abertura da empresa, ajuste anual e dependentes."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <CampoTexto
            rotulo="Recebido por mês (R$)"
            inputMode="decimal"
            value={receita}
            onChange={(e) => setReceita(e.target.value)}
            ajuda="Começa com a média dos últimos 12 meses."
          />
          <CampoTexto
            rotulo="Livro-caixa por mês (R$)"
            inputMode="decimal"
            value={despesas}
            onChange={(e) => setDespesas(e.target.value)}
            ajuda="O dedutível médio dos últimos 12 meses. Só conta como pessoa física."
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="simulador-inss" className="text-sm font-medium">
              INSS como autônoma
            </label>
            <select
              id="simulador-inss"
              value={inss}
              onChange={(e) => setInss(e.target.value as InssPf)}
              className={classeSelect}
            >
              <option value="normal">20% do que recebe (até o teto)</option>
              <option value="simplificado">11% do salário mínimo</option>
              <option value="nenhum">Não pago</option>
            </select>
          </div>
          <CampoTexto
            rotulo="Contador da empresa por mês (R$)"
            inputMode="decimal"
            value={contador}
            onChange={(e) => setContador(e.target.value)}
          />
        </div>
      </Caixa>
      <ul aria-label="Cenários" className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-3">
        {cenarios.map((c) => (
          <li
            key={c.id}
            aria-label={c.nome}
            className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-4 ${
              c.total === melhor && !c.aviso && r > 0
                ? 'border-sucesso bg-sucesso-fundo'
                : 'border-borda bg-superficie-elevada'
            }`}
          >
            <h3 className="m-0 text-sm font-semibold">{c.nome}</h3>
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
              {c.linhas.map((l) => (
                <div key={l.rotulo} className="contents">
                  <dt className="text-texto-suave">{l.rotulo}</dt>
                  <dd className="m-0 text-right tabular-nums">{reais(l.valor)}</dd>
                </div>
              ))}
              <dt className="border-t border-borda-suave pt-1 font-semibold">Total por mês</dt>
              <dd className="m-0 border-t border-borda-suave pt-1 text-right font-semibold tabular-nums">
                {reais(c.total)}
              </dd>
            </dl>
            <p className="m-0 text-xs text-texto-suave">
              {r > 0 ? `${porcento(c.total / r)} do que recebe` : ''}
              {c.total === melhor && !c.aviso && r > 0 ? ' · o menor dos três' : ''}
            </p>
            {c.aviso && <p className="m-0 text-xs text-perigo">{c.aviso}</p>}
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-texto-suave">
        Estimativa com as tabelas de 2026. Confira com seu contador antes de decidir.
      </p>
    </>
  );
}
