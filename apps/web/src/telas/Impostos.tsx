// Configurações › Impostos (pedido do Bruno, 10/12/2026): como a psicóloga atende, pessoa física
// (Carnê-Leão) ou empresa no Simples Nacional ou no Lucro Presumido, e o que muda a conta de cada
// um (dependentes, INSS, ISS, pró-labore, contador). As contas ficam em app/despesas.ts e as tabelas
// em @psixia/core › impostos; aqui só a escolha.
import { lerReais, type PlanoInss, valoresInss } from '@psixia/core';
import { Botao, CampoTexto } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Building2, Landmark, type LucideIcon, ScrollText, User } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { sincronizarAgenda } from '../app/agendaExterna';
import { NOME_REGIME, type Regime } from '../app/despesas';
import { avisarMudancaFiscal, useFiscal } from '../app/fiscalDoAno';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ConfigFiscal } from '../banco/despesas';
import { AvisoImpostosEmTeste, CabecalhoInterno, Carregando, CorpoTela, SECAO } from './comum';
import { classeSelect, reais } from './Despesas';
import { reais as reaisCampo } from './FormPaciente';

const OPCOES: { valor: Regime; icone: LucideIcon; explica: string }[] = [
  {
    valor: 'pf',
    icone: User,
    explica:
      'Atende com o CPF e emite recibo pelo Receita Saúde. Paga o IR todo mês pelo Carnê-Leão (DARF 0190), o INSS de autônoma e o ISS fixo da prefeitura.',
  },
  {
    valor: 'simples',
    icone: Building2,
    explica:
      'Tem CNPJ no Simples Nacional. Paga um DAS por mês (Anexo III se o pró-labore for 28% da receita ou mais; senão, Anexo V) e o INSS e o IR do pró-labore.',
  },
  {
    valor: 'presumido',
    icone: Landmark,
    explica:
      'Tem CNPJ no Lucro Presumido. Paga PIS e Cofins (a CBS, desde 2027) e ISS todo mês, IRPJ e CSLL por trimestre, e o INSS da empresa e da sócia sobre o pró-labore.',
  },
];

export function TelaImpostos() {
  const fiscal = useFiscal();
  const { pacientes } = useSessao();
  const config = fiscal.config;
  // A escolha aparece na hora; o banco grava por trás.
  const [escolhido, setEscolhido] = useState<Regime | null>(null);
  const regime = escolhido ?? config?.regime ?? 'pf';

  async function gravar(c: ConfigFiscal) {
    await pedir('salvarFiscal', { config: c });
    await fiscal.recarregar();
    avisarMudancaFiscal();
  }

  async function mudarRegime(novo: Regime) {
    if (!config || novo === regime) return;
    setEscolhido(novo);
    await gravar({ ...config, regime: novo });
    // Os lembretes copiados para o Google ou o Outlook mudam com o regime.
    void sincronizarAgenda(pacientes, 'seMudou');
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Impostos"
        info="Escolha como você atende. A prévia dos impostos, os vencimentos e o pacote do contador seguem essa escolha. Tudo é estimativa: confira com seu contador."
      />
      {!config ? (
        <Carregando />
      ) : (
        <CorpoTela>
          <AvisoImpostosEmTeste />
          <section aria-label="Como você atende" className={SECAO}>
            <h2 className="m-0 text-base font-semibold">Como você atende</h2>
            <div role="radiogroup" aria-label="Regime" className="grid gap-2 lg:grid-cols-3">
              {OPCOES.map((o) => {
                const marcado = regime === o.valor;
                return (
                  <label
                    key={o.valor}
                    className={`flex cursor-pointer gap-3 rounded-ui border p-3 ${
                      marcado ? 'border-primaria bg-info-fundo' : 'border-borda bg-superficie'
                    }`}
                  >
                    <input
                      type="radio"
                      name="regime"
                      value={o.valor}
                      checked={marcado}
                      onChange={() => void mudarRegime(o.valor)}
                      className="mt-1 size-4 shrink-0 accent-[var(--primaria)]"
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex items-center gap-1.5 text-sm font-semibold">
                        <o.icone size={16} aria-hidden className="text-primaria" />
                        {NOME_REGIME[o.valor]}
                      </span>
                      <span className="text-xs text-texto-suave">{o.explica}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="m-0 text-xs text-texto-suave">
              Psicóloga não pode ser MEI. Para comparar os jeitos com os seus números, use{' '}
              <Link
                to="/financeiro/despesas"
                search={{ aba: 'simulador' }}
                className="text-primaria"
              >
                PF ou PJ
              </Link>{' '}
              em Despesas e impostos.
            </p>
          </section>
          {config.regime === regime && <Detalhes key={regime} config={config} aoSalvar={gravar} />}
          <Fontes />
        </CorpoTela>
      )}
    </>
  );
}

function Detalhes({
  config,
  aoSalvar,
}: {
  config: ConfigFiscal;
  aoSalvar: (c: ConfigFiscal) => Promise<void>;
}) {
  const pf = config.regime === 'pf';
  const minimo = valoresInss(Number(new Date().getFullYear())).salarioMinimo;
  const [dependentes, setDependentes] = useState(String(config.dependentes));
  const [inss, setInss] = useState<PlanoInss>(config.inssPlano);
  const [iss, setIss] = useState(reaisCampo(config.issFixoAnual_centavos));
  const [proLabore, setProLabore] = useState(reaisCampo(config.proLabore_centavos));
  const [issAliquota, setIssAliquota] = useState(String(config.issAliquota));
  const [contador, setContador] = useState(reaisCampo(config.contador_centavos));
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);

  const valorOuNull = (t: string): number | null | undefined =>
    t.trim() ? (lerReais(t) ?? undefined) : null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(undefined);
    setSalvo(false);
    const dep = Number(dependentes || '0');
    if (!(Number.isInteger(dep) && dep >= 0 && dep <= 20))
      return setErro('Dependentes: um número de 0 a 20.');
    const issV = valorOuNull(iss);
    const pl = valorOuNull(proLabore);
    const ct = valorOuNull(contador);
    if (issV === undefined || pl === undefined || ct === undefined)
      return setErro('Valor inválido. Ex.: 1.621,00');
    try {
      await aoSalvar({
        ...config,
        dependentes: dep,
        inssPlano: inss,
        issFixoAnual_centavos: issV,
        proLabore_centavos: pl,
        issAliquota: Number(issAliquota),
        contador_centavos: ct,
      });
      setSalvo(true);
    } catch (x) {
      if (x instanceof ErroBanco) setErro(x.message);
      else throw x;
    }
  }

  return (
    <form
      aria-label="Detalhes do cálculo"
      onSubmit={(e) => void salvar(e)}
      noValidate
      className={SECAO}
    >
      <h2 className="m-0 text-base font-semibold">Detalhes do cálculo</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <CampoTexto
          rotulo="Dependentes no IR"
          inputMode="numeric"
          value={dependentes}
          onChange={(e) => setDependentes(e.target.value.replace(/\D/g, ''))}
          ajuda={
            pf
              ? 'Cada um deduz R$ 189,59 por mês no Carnê-Leão.'
              : 'Cada um deduz R$ 189,59 por mês no IR do pró-labore.'
          }
        />
        {pf ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="impostos-inss" className="text-sm font-medium">
                INSS de autônoma
              </label>
              <select
                id="impostos-inss"
                value={inss}
                onChange={(e) => setInss(e.target.value as PlanoInss)}
                className={classeSelect}
              >
                <option value="normal">20% do que recebe (do mínimo ao teto)</option>
                <option value="simplificado">11% do salário mínimo</option>
                <option value="nenhum">Não pago</option>
              </select>
              <span className="text-xs text-texto-suave">
                O INSS que você lança no livro-caixa (categoria INSS) é deduzido no Carnê-Leão. Este
                plano serve para a estimativa dos meses sem lançamento.
              </span>
            </div>
            <CampoTexto
              rotulo="ISS fixo por ano (R$)"
              inputMode="decimal"
              value={iss}
              onChange={(e) => setIss(e.target.value)}
              ajuda="Cada prefeitura cobra um valor fixo da autônoma. Veja no carnê do ISS; em branco, não entra."
            />
          </>
        ) : (
          <>
            <CampoTexto
              rotulo="Pró-labore por mês (R$)"
              inputMode="decimal"
              value={proLabore}
              onChange={(e) => setProLabore(e.target.value)}
              ajuda={`Em branco, um salário mínimo (${reais(minimo)}).${
                config.regime === 'simples'
                  ? ' Com pró-labore de 28% da receita ou mais (o Fator R), o DAS cai do Anexo V para o III.'
                  : ''
              }`}
            />
            {config.regime === 'presumido' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="impostos-iss" className="text-sm font-medium">
                  ISS da prefeitura
                </label>
                <select
                  id="impostos-iss"
                  value={issAliquota}
                  onChange={(e) => setIssAliquota(e.target.value)}
                  className={classeSelect}
                >
                  {[0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05].map((a) => (
                    <option key={a} value={String(a)}>
                      {(a * 100).toLocaleString('pt-BR')}% da receita
                    </option>
                  ))}
                </select>
                <span className="text-xs text-texto-suave">
                  Vai de 2% a 5%, conforme a cidade. No Simples, o ISS já vai no DAS.
                </span>
              </div>
            )}
            <CampoTexto
              rotulo="Contador por mês (R$)"
              inputMode="decimal"
              value={contador}
              onChange={(e) => setContador(e.target.value)}
              ajuda="Entra no total, para comparar com a pessoa física."
            />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" variante="primaria">
          Salvar
        </Botao>
        {salvo && (
          <span role="status" className="text-sm text-sucesso">
            Salvo.
          </span>
        )}
        {erro && (
          <span role="alert" className="text-sm text-perigo">
            {erro}
          </span>
        )}
      </div>
    </form>
  );
}

function Fontes() {
  return (
    <section aria-label="De onde vêm os números" className={SECAO}>
      <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
        <ScrollText size={16} aria-hidden className="text-primaria" />
        De onde vêm os números
      </h2>
      <ul className="m-0 flex flex-col gap-1.5 pl-5 text-sm text-texto-suave">
        <li>
          IR: tabela mensal desde maio de 2025 (Lei 15.191/2025), com a redução de 2026 (Lei
          15.270/2025): até R$ 5.000,00 recebidos no mês, o imposto zera; de R$ 5.000,01 a R$
          7.350,00, a redução diminui aos poucos. Para 2027, nenhuma mudança aprovada até agora.
        </li>
        <li>
          Carnê-Leão: livro-caixa (o que sobra passa para os meses seguintes do mesmo ano), INSS
          pago e dependentes, ou o desconto simplificado de R$ 607,20, o que for maior. DARF 0190 no
          último dia útil do mês seguinte; abaixo de R$ 10,00, soma com o próximo.
        </li>
        <li>
          INSS de 2026: salário mínimo de R$ 1.621,00 e teto de R$ 8.475,55. Os valores de 2027 saem
          no fim de dezembro e em janeiro; até lá, o Psixia usa os de 2026.
        </li>
        <li>
          Simples Nacional: Anexos III e V da LC 123/2006, com o Fator R de 28%. O DAS já inclui o
          ISS e o INSS da empresa.
        </li>
        <li>
          Lucro Presumido: 32% de lucro presumido, IRPJ de 15% (mais 10% acima de R$ 20 mil por mês)
          e CSLL de 9%; PIS e Cofins de 3,65% até dezembro de 2026. Acima de R$ 5 milhões por ano, a
          presunção sobe 10% (LC 224/2025).
        </li>
        <li>
          Reforma tributária: em 2027 a CBS entra no lugar de PIS e Cofins. O Senado fixou 10,5% em
          09/12/2026 (10,4% em 2027), mais 0,1% de IBS, com redução de 60% para a psicologia: cerca
          de 4,2% da receita, também para quem atende como pessoa física.{' '}
          <a
            href="https://www12.senado.leg.br/noticias/materias/2026/12/09/senado-fixa-em-10-5-a-aliquota-de-referencia-da-cbs-novo-tributo-para-2027"
            target="_blank"
            rel="noreferrer"
            className="text-primaria"
          >
            Senado Notícias
          </a>
          .
        </li>
        <li>
          Lucros acima de R$ 50 mil por mês da mesma empresa: 10% de IR retido (Lei 15.270/2025).
        </li>
      </ul>
    </section>
  );
}
