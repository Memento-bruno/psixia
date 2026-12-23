// Financeiro › Despesas e impostos: a prévia do Carnê-Leão (pessoa física), os impostos da empresa
// (CNPJ) e o simulador PF x PJ (grupo B, 06/11/2026; revisto em 10/12/2026). As contas ficam em
// app/despesas.ts e as tabelas da Receita em @psixia/core › impostos. Sempre estimativa.
import {
  CODIGO_DARF_CARNE_LEAO,
  cbsIbsDoMes,
  DESCONTO_SIMPLIFICADO_MENSAL,
  dataBr,
  hojeLocal,
  inssAutonoma,
  lerReais,
  valoresInss,
  vigenciaReforma,
} from '@psixia/core';
import { CampoTexto, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Building2, Calculator, Landmark, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type InssPf,
  mediaUltimos12,
  NOME_REGIME,
  simularPfPj,
  textoFatorR,
} from '../app/despesas';
import { avisarMudancaFiscal, type DadosFiscais } from '../app/fiscalDoAno';
import { nomeDoMes, quandoVence } from '../app/obrigacoes';
import { useTelaMedia } from '../app/telaLarga';
import { pedir } from '../banco/cliente';
import { AvisoImpostosEmTeste } from './comum';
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

/** O regime escolhido, com o atalho para mudar em Configurações › Impostos. */
function Regime({ fiscal }: { fiscal: DadosFiscais }) {
  const regime = fiscal.config?.regime ?? 'pf';
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-2 text-sm">
      <span className="text-texto-suave">Você atende como:</span>
      <span className="font-semibold">{NOME_REGIME[regime]}</span>
      <Link to="/configuracoes/impostos" className="text-primaria">
        Mudar
      </Link>
    </p>
  );
}

export function AbaCarneLeao({ fiscal }: { fiscal: DadosFiscais }) {
  if (fiscal.config && fiscal.config.regime !== 'pf') return <AbaEmpresa fiscal={fiscal} />;
  return <AbaPessoaFisica fiscal={fiscal} />;
}

function AbaPessoaFisica({ fiscal }: { fiscal: DadosFiscais }) {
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
      <AvisoImpostosEmTeste />
      <Regime fiscal={fiscal} />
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
              rotulo={m.simplificado ? 'Desconto simplificado' : 'Deduções'}
              valor={reais(m.deducao)}
              detalhe={
                m.simplificado
                  ? `rendeu mais que livro-caixa, INSS e dependentes (${reais(
                      Math.min(m.livroCaixa + m.saldoAnterior, m.receita) +
                        m.previdencia +
                        m.dependentes,
                    )})`
                  : [
                      m.livroCaixaUsado ? `livro-caixa ${reais(m.livroCaixaUsado)}` : '',
                      m.previdencia ? `INSS ${reais(m.previdencia)}` : '',
                      m.dependentes ? `dependentes ${reais(m.dependentes)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' + ') || undefined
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
            {m.saldoAnterior > 0 && !m.simplificado && (
              <>
                <dt className="text-texto-suave">Livro-caixa de meses anteriores</dt>
                <dd className="m-0 text-right tabular-nums">{reais(m.saldoAnterior)}</dd>
              </>
            )}
            <dt className="text-texto-suave">Imposto pela tabela</dt>
            <dd className="m-0 text-right tabular-nums">{reais(m.imposto.pelaTabela)}</dd>
            {m.imposto.tabela.reducao && (
              <>
                <dt className="flex items-center gap-1.5 text-texto-suave">
                  Redução da Lei 15.270
                  <Info rotulo="Sobre a redução da Lei 15.270">
                    Desde janeiro de 2026: quem recebe até R$ 5.000,00 no mês tem o imposto reduzido
                    em até R$ 312,89 (zera); de R$ 5.000,01 a R$ 7.350,00, a redução diminui aos
                    poucos; acima disso, nenhuma. A faixa sai do total recebido no mês (antes das
                    deduções), e a redução nunca passa do imposto.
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
            {m.imposto.tabela.fonte} No mês, vale o que for maior: livro-caixa + INSS pago +
            dependentes, ou o desconto simplificado de {reais(DESCONTO_SIMPLIFICADO_MENSAL)}. O
            livro-caixa que passa do que recebeu vai para os meses seguintes do mesmo ano; o INSS
            (lance na categoria INSS) e os dependentes, não.
          </p>
        </Caixa>
      )}
      {m && (
        <OutrosTributosPf
          fiscal={fiscal}
          mes={mes}
          receita={m.receita}
          previdencia={m.previdencia}
        />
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

/** INSS, ISS e (desde 2027) CBS e IBS de quem atende como pessoa física: fora do Carnê-Leão. */
function OutrosTributosPf({
  fiscal,
  mes,
  receita,
  previdencia,
}: {
  fiscal: DadosFiscais;
  mes: string;
  receita: number;
  previdencia: number;
}) {
  const config = fiscal.config;
  const ano = Number(mes.slice(0, 4));
  const inssEstimado = inssAutonoma(receita, config?.inssPlano ?? 'normal', ano);
  const issAno = config?.issFixoAnual_centavos ?? 0;
  const ref = cbsIbsDoMes(receita, mes);
  const vig = vigenciaReforma(mes);
  const v = valoresInss(ano);
  return (
    <Caixa
      icone={Landmark}
      titulo="Outros tributos do mês"
      info="Fora do Carnê-Leão, quem atende como pessoa física também paga o INSS de autônoma (GPS ou DCTFWeb, dia 15), o ISS fixo da prefeitura e, desde 2027, a CBS e o IBS da reforma tributária. Ajuste o plano do INSS, o ISS e os dependentes em Configurações › Impostos."
    >
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="text-texto-suave">
          INSS de autônoma{' '}
          {previdencia
            ? '(lançado no livro-caixa)'
            : config?.inssPlano === 'nenhum'
              ? '(você marcou que não paga)'
              : '(estimativa, nada lançado)'}
        </dt>
        <dd className="m-0 text-right tabular-nums">{reais(previdencia || inssEstimado)}</dd>
        <dt className="text-texto-suave">ISS fixo da prefeitura (1/12 do ano)</dt>
        <dd className="m-0 text-right tabular-nums">
          {issAno ? reais(Math.round(issAno / 12)) : 'não informado'}
        </dd>
        <dt className="text-texto-suave">
          CBS e IBS {ref.cobrado ? `(${porcento(ref.aliquota)} da receita)` : '(a partir de 2027)'}
        </dt>
        <dd className="m-0 text-right tabular-nums">{reais(ref.cbs + ref.ibs)}</dd>
      </dl>
      <p className="m-0 text-xs text-texto-suave">
        {v.provisorio
          ? `Os valores do INSS de ${ano} ainda não saíram: o Psixia usa os de ${v.ano} (salário mínimo de ${reais(v.salarioMinimo)} e teto de ${reais(v.teto)}).`
          : v.fonte}{' '}
        {vig?.fonte}
      </p>
    </Caixa>
  );
}

/** Com CNPJ: os impostos da empresa no mês, no lugar do Carnê-Leão. */
function AbaEmpresa({ fiscal }: { fiscal: DadosFiscais }) {
  const hoje = hojeLocal();
  const largo = useTelaMedia();
  const [mes, setMes] = useState(mesDoProximoDarf(hoje));
  const x = fiscal.empresa(mes);
  const ano = mes.slice(0, 4);
  const meses = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) =>
        fiscal.empresa(`${ano}-${String(i + 1).padStart(2, '0')}`),
      ),
    [fiscal, ano],
  );
  if (!x) return null;
  const regime = fiscal.config?.regime ?? 'simples';
  return (
    <>
      <Regime fiscal={fiscal} />
      <CampoTexto
        rotulo="Mês"
        type="month"
        value={mes}
        onChange={(e) => e.target.value && setMes(e.target.value)}
        className="w-44"
      />
      <Caixa
        icone={Building2}
        titulo={`Impostos da empresa em ${nomeDoMes(mes)}`}
        info={`Estimativa feita pelo Psixia com tudo o que recebeu no mês (sessões e parcelas de pacote, de pessoa física, convênios e plataformas) e o pró-labore de Configurações › Impostos. ${
          regime === 'simples'
            ? 'O anexo do Simples sai do Fator R: o pró-labore dos 12 meses dividido pela receita dos 12 meses.'
            : 'IRPJ e CSLL são pagos por trimestre: aqui aparece a parte do mês, para reservar.'
        } Confira com seu contador antes de pagar.`}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário */}
        <div
          role="group"
          aria-label="Resumo da empresa"
          className="grid grid-cols-2 gap-3 md:grid-cols-4"
        >
          <Valor rotulo="Receita do mês" valor={reais(x.receita)} />
          {x.simples ? (
            <Valor
              rotulo={`Anexo ${x.simples.anexo}`}
              valor={x.simples.aliquota === null ? '–' : porcento(x.simples.aliquota)}
              detalhe={`Fator R ${textoFatorR(x.simples.fatorR)} · 12 meses: ${reais(x.simples.rbt12)}`}
            />
          ) : (
            <Valor rotulo="Lucro Presumido" valor="32%" detalhe="presunção sobre a receita" />
          )}
          <Valor rotulo="Pró-labore" valor={reais(x.proLabore)} />
          <Valor
            rotulo="Total estimado"
            valor={reais(x.total)}
            forte
            detalhe={x.receita > 0 ? `${porcento(x.total / x.receita)} da receita` : undefined}
          />
        </div>
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          {x.linhas.map((l) => (
            <div key={l.rotulo} className="contents">
              <dt className="text-texto-suave">
                {l.rotulo}
                {l.detalhe ? <span className="text-xs"> · {l.detalhe}</span> : null}
              </dt>
              <dd className="m-0 text-right tabular-nums">{reais(l.valor)}</dd>
            </div>
          ))}
        </dl>
        {x.aviso && <p className="m-0 text-xs text-perigo">{x.aviso}</p>}
        {x.simples && x.simples.anexo === 'V' && (
          <p className="m-0 text-xs text-texto-suave">
            Com pró-labore de {reais(Math.ceil((x.simples.rbt12 / 12) * 0.28))} ou mais por mês (28%
            da receita), a empresa iria para o Anexo III. Compare em PF ou PJ.
          </p>
        )}
      </Caixa>
      <Caixa icone={Calculator} titulo={`Mês a mês em ${ano}`}>
        {largo ? (
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-texto-suave">
                <th className="py-1 font-medium">Mês</th>
                <th className="py-1 text-right font-medium">Receita</th>
                <th className="py-1 text-right font-medium">Impostos</th>
                <th className="py-1 text-right font-medium">% da receita</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((y) =>
                y ? (
                  <tr
                    key={y.mes}
                    className={`border-t border-borda-suave ${y.mes === mes ? 'bg-info-fundo' : ''}`}
                  >
                    <td className="py-1.5">
                      <button
                        type="button"
                        onClick={() => setMes(y.mes)}
                        className="cursor-pointer bg-transparent p-0 text-left text-primaria first-letter:uppercase"
                      >
                        {nomeDoMes(y.mes).split(' de ')[0]}
                      </button>
                    </td>
                    <td className="py-1.5 text-right">{reais(y.receita)}</td>
                    <td className="py-1.5 text-right font-semibold">{reais(y.total)}</td>
                    <td className="py-1.5 text-right">
                      {y.receita > 0 ? porcento(y.total / y.receita) : '–'}
                    </td>
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {meses.map((y) =>
              y ? (
                <li key={y.mes} className="border-t border-borda-suave first:border-t-0">
                  <button
                    type="button"
                    onClick={() => setMes(y.mes)}
                    className={`flex w-full items-center gap-2 bg-transparent px-1 py-2 text-left ${y.mes === mes ? 'bg-info-fundo' : ''}`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold first-letter:uppercase">
                        {nomeDoMes(y.mes).split(' de ')[0]}
                      </span>
                      <span className="text-xs text-texto-suave tabular-nums">
                        receita {reais(y.receita)}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{reais(y.total)}</span>
                  </button>
                </li>
              ) : null,
            )}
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
  const config = fiscal.config;
  const anoAtual = Number(mesAtual.slice(0, 4));
  const [receita, setReceita] = useState(() =>
    reaisCampo(mediaUltimos12(fiscal.receitasTodas, mesAtual) || 800_000),
  );
  const [despesas, setDespesas] = useState(() =>
    reaisCampo(mediaUltimos12(fiscal.livroCaixa, mesAtual)),
  );
  const [contador, setContador] = useState(() => reaisCampo(config?.contador_centavos ?? 30_000));
  const [inss, setInss] = useState<InssPf>(config?.inssPlano ?? 'normal');
  const [issPf, setIssPf] = useState(() => reaisCampo(config?.issFixoAnual_centavos ?? null));
  const [issAliquota, setIssAliquota] = useState(String(config?.issAliquota ?? 0.05));
  // Em dezembro, já dá para olhar o ano que vem (a CBS começa em 2027).
  const [ano, setAno] = useState(String(Math.max(anoAtual, 2026)));
  const r = lerReais(receita) ?? 0;
  const mesSimulado = ano === String(anoAtual) ? mesAtual : `${ano}-01`;
  const cenarios = useMemo(
    () =>
      simularPfPj({
        receita: r,
        despesas: lerReais(despesas) ?? 0,
        inssPf: inss,
        contadorPj: lerReais(contador) ?? 0,
        mes: mesSimulado,
        issPfAnual: lerReais(issPf) ?? 0,
        issAliquota: Number(issAliquota),
        dependentes: config?.dependentes ?? 0,
      }),
    [r, despesas, inss, contador, mesSimulado, issPf, issAliquota, config?.dependentes],
  );
  const melhor = Math.min(...cenarios.filter((c) => !c.aviso).map((c) => c.total));

  return (
    <>
      <Caixa
        icone={Scale}
        titulo="Pessoa física ou empresa?"
        info="Uma comparação simples, por mês, para conversar com o contador. Como empresa, a psicóloga vai para o Simples Nacional (Anexo III, se o pró-labore for pelo menos 28% da receita, o Fator R; senão, Anexo V) ou para o Lucro Presumido. Psicóloga não pode ser MEI. Não entram: abertura da empresa, o ajuste anual do IR e os créditos de CBS e IBS."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
              <option value="normal">20% do que recebe (do mínimo ao teto)</option>
              <option value="simplificado">11% do salário mínimo</option>
              <option value="nenhum">Não pago</option>
            </select>
          </div>
          <CampoTexto
            rotulo="ISS fixo de autônoma por ano (R$)"
            inputMode="decimal"
            value={issPf}
            onChange={(e) => setIssPf(e.target.value)}
            ajuda="O da sua prefeitura. Em branco, não entra."
          />
          <CampoTexto
            rotulo="Contador da empresa por mês (R$)"
            inputMode="decimal"
            value={contador}
            onChange={(e) => setContador(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="simulador-iss" className="text-sm font-medium">
              ISS no Lucro Presumido
            </label>
            <select
              id="simulador-iss"
              value={issAliquota}
              onChange={(e) => setIssAliquota(e.target.value)}
              className={classeSelect}
            >
              {[0.02, 0.03, 0.04, 0.05].map((a) => (
                <option key={a} value={String(a)}>
                  {(a * 100).toLocaleString('pt-BR')}%
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="simulador-ano" className="text-sm font-medium">
              Regras de
            </label>
            <select
              id="simulador-ano"
              value={ano}
              onChange={(e) => setAno(e.target.value)}
              className={classeSelect}
            >
              {[...new Set([Math.max(anoAtual, 2026), Math.max(anoAtual, 2026) + 1])].map((a) => (
                <option key={a} value={String(a)}>
                  {a}
                  {a >= 2027 ? ' (com a CBS)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Caixa>
      <ul
        aria-label="Cenários"
        className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-4"
      >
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
              {c.total === melhor && !c.aviso && r > 0 ? ' · o menor de todos' : ''}
            </p>
            {c.aviso && <p className="m-0 text-xs text-perigo">{c.aviso}</p>}
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-texto-suave">
        Estimativa com as regras de {ano}
        {Number(ano) >= 2027
          ? ': CBS de 10,4% e IBS de 0,1%, com redução de 60% para a psicologia, para a pessoa física e o Lucro Presumido (no Simples, a CBS vai dentro do DAS). O salário mínimo e o teto do INSS de 2027 ainda não saíram: usa os de 2026'
          : ''}
        . Confira com seu contador antes de decidir.
      </p>
    </>
  );
}
