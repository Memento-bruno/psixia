// Evolução estruturada no registro da sessão (06/11): a psicóloga escolhe o modelo (Evolução CFP,
// SOAP, DAP, BIRP ou o dela), a IA do aparelho propõe cada parte a partir das anotações e da
// transcrição, e ela revisa parte por parte antes de usar. Sem IA no aparelho, as mesmas partes
// ficam para preencher à mão. Regras e textos: app/evolucao.ts.
import { Botao, CampoArea, CampoEscolha, CampoTexto, Info } from '@psixia/ui';
import { Check, ListChecks, Sparkles, Undo2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type EscolhaModelo,
  entradaEvolucao,
  instrucaoEvolucao,
  lerRespostaIA,
  MODELOS_EVOLUCAO,
  modeloEscolhido,
  montarEvolucao,
  PREFERENCIAS_PADRAO,
  type PreferenciasEvolucao,
  partesDoCampo,
} from '../app/evolucao';
import { pedir } from '../banco/cliente';
import { AndamentoLivre, SEM_IA, useIALivre } from './IA';

function usePreferenciasEvolucao() {
  const [prefs, setPrefs] = useState<PreferenciasEvolucao>();
  useEffect(() => {
    let vivo = true;
    pedir('preferenciasEvolucao', {})
      .then((p) => vivo && setPrefs(p))
      .catch(() => vivo && setPrefs(PREFERENCIAS_PADRAO));
    return () => {
      vivo = false;
    };
  }, []);
  return [prefs, setPrefs] as const;
}

function opcoesModelo(prefs: PreferenciasEvolucao) {
  return [
    ...Object.entries(MODELOS_EVOLUCAO).map(([valor, m]) => ({ valor, rotulo: m.nome })),
    ...(prefs.proprio?.secoes.length ? [{ valor: 'proprio', rotulo: prefs.proprio.nome }] : []),
  ];
}

export function EvolucaoEstruturada({
  texto,
  objetivo,
  observacoes,
  aoUsar,
}: {
  /** A evolução como está no campo (anotações e transcrição). */
  texto: string;
  objetivo?: string | undefined;
  observacoes?: string | undefined;
  aoUsar: (t: string) => void;
}) {
  const [prefs] = usePreferenciasEvolucao();
  const ia = useIALivre();
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<EscolhaModelo>();
  const [partes, setPartes] = useState<string[]>([]);
  const [daIA, setDaIA] = useState(false);
  const [antes, setAntes] = useState<string>();
  if (!prefs) return null;
  const atual = escolha ?? prefs.padrao;
  const modelo = modeloEscolhido(atual, prefs);
  const semIA = ia.situacao === 'indisponivel';

  function abrir(e: EscolhaModelo) {
    const m = modeloEscolhido(e, prefs as PreferenciasEvolucao);
    setEscolha(e);
    setPartes(partesDoCampo(texto, m) ?? m.secoes.map(() => ''));
    setDaIA(false);
    setAberto(true);
  }

  async function propor() {
    const r = await ia.rodar(
      instrucaoEvolucao(modelo),
      entradaEvolucao({ anotacoes: texto, objetivo, observacoes }),
      `Escrevendo a evolução no modelo ${modelo.nome}…`,
    );
    if (r === null) return;
    setPartes(lerRespostaIA(r, modelo));
    setDaIA(true);
  }

  if (!aberto)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Botao type="button" onClick={() => abrir(atual)}>
          <ListChecks size={16} aria-hidden />
          Evolução estruturada
        </Botao>
        {antes !== undefined && (
          <Botao
            type="button"
            variante="fantasma"
            onClick={() => {
              aoUsar(antes);
              setAntes(undefined);
            }}
          >
            <Undo2 size={16} aria-hidden />
            Desfazer evolução estruturada
          </Botao>
        )}
      </div>
    );

  const vazio = !texto.trim() && !objetivo?.trim();
  return (
    <section
      aria-label="Evolução estruturada"
      className="flex flex-col gap-3 rounded-2xl border border-primaria/30 bg-info-fundo/40 p-3"
    >
      <header className="flex items-center gap-2">
        <h3 className="m-0 flex flex-1 items-center gap-1.5 text-sm font-semibold">
          <ListChecks size={15} aria-hidden className="text-primaria" />
          Evolução estruturada
          <Info rotulo="Sobre o modelo">
            {modelo.sobre} O modelo que já vem escolhido muda em Configurações › Transcrição e IA.
          </Info>
        </h3>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="pequeno"
          icone
          aria-label="Fechar a evolução estruturada"
          onClick={() => setAberto(false)}
        >
          <X size={15} aria-hidden />
        </Botao>
      </header>
      <div className="flex flex-wrap items-end gap-2">
        <CampoEscolha
          rotulo="Modelo"
          className="min-w-44 flex-1"
          value={atual}
          onChange={(e) => abrir(e.target.value as EscolhaModelo)}
          opcoes={opcoesModelo(prefs)}
        />
        {!semIA && ia.situacao !== undefined && (
          <Botao
            type="button"
            variante="primaria"
            disabled={vazio || !!ia.pensando}
            onClick={() => void propor()}
          >
            <Sparkles size={16} aria-hidden />
            Propor com IA
          </Botao>
        )}
      </div>
      {semIA ? (
        <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
          Sem IA neste aparelho: preencha as partes à mão.
          <Info rotulo="Por que não há IA">{SEM_IA}</Info>
        </p>
      ) : (
        vazio && (
          <p className="m-0 text-xs text-texto-fraco">
            Escreva as anotações (ou transcreva a sessão) e a IA propõe cada parte.
          </p>
        )
      )}
      <AndamentoLivre pensando={ia.pensando} />
      {ia.erro && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {ia.erro}
        </p>
      )}
      {daIA && (
        <p
          className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria"
          role="status"
        >
          <Sparkles size={13} aria-hidden />
          Proposta da IA: confira e ajuste cada parte antes de usar.
        </p>
      )}
      {modelo.secoes.map((s, i) => (
        <CampoArea
          key={`${atual}-${s.titulo}`}
          rotulo={s.titulo}
          ajuda={s.dica ? `${s.dica.charAt(0).toUpperCase()}${s.dica.slice(1)}.` : undefined}
          rows={2}
          value={partes[i] ?? ''}
          onChange={(e) =>
            setPartes((p) => {
              const n = [...p];
              n[i] = e.target.value;
              return n;
            })
          }
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <Botao
          type="button"
          variante="primaria"
          disabled={!partes.some((p) => p.trim())}
          onClick={() => {
            setAntes(texto);
            aoUsar(montarEvolucao(modelo, partes));
            setAberto(false);
          }}
        >
          <Check size={16} aria-hidden />
          Usar na evolução
        </Botao>
        <Botao type="button" variante="fantasma" onClick={() => setAberto(false)}>
          Cancelar
        </Botao>
      </div>
      <p className="m-0 text-[11px] text-texto-fraco">
        Usar troca o texto do campo Evolução por este; dá para desfazer antes de salvar.
      </p>
    </section>
  );
}

/** Configurações › Transcrição e IA: o modelo de evolução que já vem escolhido e o modelo próprio. */
export function ConfigModeloEvolucao() {
  const [prefs, setPrefs] = usePreferenciasEvolucao();
  const [nome, setNome] = useState('');
  const [secoes, setSecoes] = useState('');
  const [erro, setErro] = useState<string>();
  const [salvo, setSalvo] = useState(false);
  useEffect(() => {
    if (!prefs) return;
    setNome(prefs.proprio?.nome ?? '');
    setSecoes(prefs.proprio?.secoes.join('\n') ?? '');
  }, [prefs]);
  if (!prefs) return null;
  const linhas = secoes
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  async function salvar(padrao: EscolhaModelo) {
    setErro(undefined);
    setSalvo(false);
    const novo: PreferenciasEvolucao = {
      padrao,
      proprio: linhas.length ? { nome: nome.trim() || 'Meu modelo', secoes: linhas } : null,
    };
    try {
      await pedir('salvarPreferenciasEvolucao', { preferencias: novo });
      setPrefs(novo);
      setSalvo(true);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <section
      aria-label="Modelo de evolução"
      className="flex flex-col gap-3 rounded-2xl border border-borda/60 bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-1.5 text-base font-bold">
        Modelo de evolução
        <Info rotulo="Sobre o modelo de evolução">
          No registro da sessão, “Evolução estruturada” abre com este modelo. A IA do aparelho
          propõe cada parte a partir das suas anotações e da transcrição; você revisa antes de usar.
          Sem IA, as partes ficam para preencher à mão.
        </Info>
      </h2>
      <CampoEscolha
        rotulo="Modelo que já vem escolhido"
        value={prefs.padrao}
        onChange={(e) => void salvar(e.target.value as EscolhaModelo)}
        opcoes={opcoesModelo(prefs)}
      />
      <ul className="m-0 flex flex-col gap-1 pl-5 text-sm leading-relaxed text-texto-suave">
        {Object.values(MODELOS_EVOLUCAO).map((m) => (
          <li key={m.nome}>
            <strong className="text-texto">{m.nome}:</strong>{' '}
            {m.secoes.map((s) => s.titulo).join(', ')}.
          </li>
        ))}
      </ul>
      <h3 className="m-0 text-sm font-semibold">Meu modelo</h3>
      <CampoTexto
        rotulo="Nome do modelo"
        value={nome}
        placeholder="Meu modelo"
        onChange={(e) => setNome(e.target.value)}
      />
      <CampoArea
        rotulo="Partes, uma por linha"
        ajuda="Ex.: Tema central, Intervenções, Como a pessoa saiu, Para a próxima sessão."
        rows={4}
        value={secoes}
        onChange={(e) => setSecoes(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Botao
          variante="primaria"
          disabled={!linhas.length}
          onClick={() => void salvar(prefs.padrao)}
        >
          Salvar meu modelo
        </Botao>
        {salvo && (
          <span className="text-xs text-sucesso" role="status">
            Salvo. Vale para todos os seus aparelhos.
          </span>
        )}
        {erro && (
          <span className="text-xs text-perigo" role="alert">
            {erro}
          </span>
        )}
      </div>
    </section>
  );
}
