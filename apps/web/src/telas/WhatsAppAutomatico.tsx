// WhatsApp automático pela API oficial da Meta (pedido do Bruno, 31/10): opcional e pago à Meta,
// ao lado da fila grátis. Aqui ficam a conta da Meta, o modelo de cada campanha e o envio com o
// custo estimado na tela antes de confirmar.
import { hojeLocal } from '@psixia/core';
import { Botao, CampoTexto, Etiqueta, Info } from '@psixia/ui';
import { Copy, Send, Zap } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { type Alvo, type Campanha, preencher } from '../app/campanhas';
import {
  type ConfigWhatsApp,
  categoriaMeta,
  custoEstimado,
  type ModeloMeta,
  PRECO_MARKETING_PADRAO,
  PRECO_UTILIDADE_PADRAO,
  reais,
  textoParaMeta,
  valoresDasLacunas,
} from '../app/whatsappApi';
import { ErroBanco, pedir } from '../banco/cliente';
import { enviarModeloWhatsApp } from '../nuvem/whatsapp';

/** Ligar, trocar ou desligar a conta da Meta. */
export function PainelWhatsAppApi({
  config,
  aoMudar,
  aoFechar,
}: {
  config: ConfigWhatsApp | null;
  aoMudar: () => Promise<void>;
  aoFechar: () => void;
}) {
  const [c, setC] = useState<ConfigWhatsApp>(
    config ?? {
      numeroId: '',
      token: '',
      precoMarketing: PRECO_MARKETING_PADRAO,
      precoUtilidade: PRECO_UTILIDADE_PADRAO,
    },
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const preco = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      await pedir('salvarWhatsAppApi', { config: c });
      await aoMudar();
      aoFechar();
    } catch (erro) {
      if (erro instanceof ErroBanco && erro.codigo === 'invalido') setErros(erro.campos);
      else throw erro;
    }
  }

  return (
    <form
      onSubmit={(e) => void salvar(e)}
      aria-label="WhatsApp automático"
      className="flex flex-col gap-3 rounded-2xl border border-primaria bg-superficie-elevada p-4"
    >
      <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
        <Zap size={16} aria-hidden className="text-primaria" />
        WhatsApp automático (API da Meta)
      </h2>
      <p className="m-0 text-sm">
        Opcional. As mensagens saem sozinhas, sem você confirmar uma por uma, pela API oficial do
        WhatsApp. <strong>A Meta cobra por mensagem, no seu cartão</strong>; o Psixia não cobra
        nada. Quem não ligar continua com a fila grátis.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-primaria">Como ligar (passo a passo)</summary>
        <ol className="mt-2 flex flex-col gap-1 pl-5">
          <li>
            Em business.facebook.com, crie a conta do consultório e um app do tipo "Empresa" com o
            produto WhatsApp.
          </li>
          <li>
            Cadastre um número só para isso (não pode ser um número que já usa o WhatsApp no
            celular) e adicione uma forma de pagamento.
          </li>
          <li>
            Em "Configuração da API", copie a <em>Identificação do número de telefone</em>.
          </li>
          <li>
            Em Configurações do negócio › Usuários do sistema, crie um usuário, dê acesso ao app e
            gere um token <em>permanente</em> com as permissões whatsapp_business_messaging e
            whatsapp_business_management.
          </li>
          <li>
            Em cada campanha, toque em Editar mensagem, copie o texto para a Meta e cadastre um
            modelo com ele em WhatsApp Manager › Modelos de mensagem. Depois de aprovado, escreva o
            nome do modelo na campanha.
          </li>
        </ol>
      </details>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <CampoTexto
          rotulo="Identificação do número de telefone"
          inputMode="numeric"
          value={c.numeroId}
          onChange={(e) => setC({ ...c, numeroId: e.target.value })}
          {...(erros.numeroId ? { erro: erros.numeroId } : {})}
        />
        <CampoTexto
          rotulo="Token de acesso permanente"
          type="password"
          autoComplete="off"
          value={c.token}
          onChange={(e) => setC({ ...c, token: e.target.value })}
          ajuda="Fica guardado cifrado, só nos seus aparelhos e na sua nuvem."
          {...(erros.token ? { erro: erros.token } : {})}
        />
        <CampoTexto
          rotulo="Preço por mensagem de marketing (R$)"
          inputMode="decimal"
          defaultValue={(c.precoMarketing / 100).toFixed(2).replace('.', ',')}
          onChange={(e) => setC({ ...c, precoMarketing: preco(e.target.value) })}
          ajuda="Valor aproximado da Meta no Brasil. Confira a tabela atual e ajuste."
          {...(erros.precoMarketing ? { erro: erros.precoMarketing } : {})}
        />
        <CampoTexto
          rotulo="Preço por lembrete de sessão (R$)"
          inputMode="decimal"
          defaultValue={(c.precoUtilidade / 100).toFixed(2).replace('.', ',')}
          onChange={(e) => setC({ ...c, precoUtilidade: preco(e.target.value) })}
          ajuda="Mensagem de utilidade: mais barata que marketing."
          {...(erros.precoUtilidade ? { erro: erros.precoUtilidade } : {})}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {config && (
          <Botao
            variante="perigo"
            onClick={() =>
              void pedir('salvarWhatsAppApi', { config: null }).then(aoMudar).then(aoFechar)
            }
          >
            Desligar
          </Botao>
        )}
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao type="submit" variante="primaria">
          {config ? 'Salvar' : 'Ligar'}
        </Botao>
      </div>
    </form>
  );
}

/** No editor da campanha: o texto para cadastrar na Meta e o nome do modelo aprovado. */
export function CampoModeloMeta({
  texto,
  utilidade,
  modelo,
  aoMudar,
  erro,
}: {
  texto: string;
  utilidade: boolean;
  modelo: ModeloMeta | undefined;
  aoMudar: (m: ModeloMeta | undefined) => void;
  erro?: string;
}) {
  const { corpo, variaveis } = textoParaMeta(texto);
  const [copiado, setCopiado] = useState(false);
  return (
    <fieldset className="m-0 flex flex-col gap-2 rounded-ui border border-borda p-3">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold">
        WhatsApp automático
        <Info rotulo="Como cadastrar o modelo na Meta">
          A Meta só envia textos aprovados antes por ela. Cadastre este texto como modelo (categoria{' '}
          {utilidade ? 'Utilidade' : 'Marketing'}, idioma Português (BR)) e, depois de aprovado,
          escreva o nome do modelo aqui.
        </Info>
      </legend>
      {variaveis.length > 0 && (
        <p className="m-0 text-xs text-texto-suave">
          {`As lacunas: ${variaveis.map((v, i) => `{{${i + 1}}} = ${v}`).join(', ')}.`}
        </p>
      )}
      <pre className="m-0 rounded-ui bg-superficie px-3 py-2 text-xs whitespace-pre-wrap">
        {corpo}
      </pre>
      <Botao
        className="self-start"
        onClick={() =>
          void navigator.clipboard?.writeText(corpo).then(
            () => setCopiado(true),
            () => setCopiado(false),
          )
        }
      >
        <Copy size={15} aria-hidden />
        {copiado ? 'Copiado' : 'Copiar texto para a Meta'}
      </Botao>
      <CampoTexto
        rotulo="Nome do modelo aprovado na Meta"
        placeholder="ex.: retomar_terapia"
        value={modelo?.nome ?? ''}
        onChange={(e) =>
          aoMudar(
            e.target.value
              ? { nome: e.target.value.toLowerCase(), idioma: modelo?.idioma ?? 'pt_BR' }
              : undefined,
          )
        }
        ajuda="Se mudar a mensagem, cadastre o modelo de novo na Meta: ela envia o texto que aprovou."
        {...(erro ? { erro } : {})}
      />
    </fieldset>
  );
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Pequena pausa entre envios: a Meta barra rajadas em números novos. */
const PAUSA_MS = 400;
const MAX_POR_ENVIO = 250;

type Situacao = 'enviando' | 'enviado' | { erro: string };

/** Envio automático: confere a lista e o custo, confirma uma vez e as mensagens saem sozinhas. */
export function EnvioWhatsAppApi({
  alvos,
  campanha,
  config,
  profissional,
  aoRegistrar,
  aoFechar,
}: {
  alvos: Alvo[];
  campanha: Campanha & { modeloMeta: ModeloMeta };
  config: ConfigWhatsApp;
  profissional: string;
  aoRegistrar: () => Promise<void>;
  aoFechar: () => void;
}) {
  const [fixos] = useState(() => alvos.slice(0, MAX_POR_ENVIO));
  const [marcados, setMarcados] = useState(() => new Set(fixos.map((a) => a.id)));
  const [situacao, setSituacao] = useState<Record<string, Situacao>>({});
  const [ciente, setCiente] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string>();
  const escolhidos = fixos.filter((a) => marcados.has(a.id) && situacao[a.id] !== 'enviado');
  const enviados = fixos.filter((a) => situacao[a.id] === 'enviado').length;
  const custo = custoEstimado(escolhidos.length, config, campanha.publico);
  const { variaveis } = textoParaMeta(campanha.texto);
  const utilidade = categoriaMeta(campanha.publico) === 'utilidade';

  async function enviar() {
    setErro(undefined);
    setEnviando(true);
    try {
      for (const [i, alvo] of escolhidos.entries()) {
        if (i > 0) await espera(PAUSA_MS);
        setSituacao((s) => ({ ...s, [alvo.id]: 'enviando' }));
        try {
          await enviarModeloWhatsApp(
            config,
            alvo.celular ?? '',
            campanha.modeloMeta,
            valoresDasLacunas(variaveis, alvo.nome, profissional, alvo.sessao, alvo.vars),
          );
          setSituacao((s) => ({ ...s, [alvo.id]: 'enviado' }));
          await pedir('registrarContatos', {
            contatos: [
              { paciente: alvo.id, campanha: campanha.id, canal: 'whatsapp', em: hojeLocal() },
            ],
          });
        } catch (e) {
          const motivo = (e as Error).message;
          setSituacao((s) => ({ ...s, [alvo.id]: { erro: motivo } }));
          // Token, modelo, pagamento ou internet: os próximos falhariam igual.
          if (!/não tem WhatsApp|segurou a mensagem|participa de um teste/.test(motivo)) {
            setErro(motivo);
            break;
          }
        }
      }
    } finally {
      setEnviando(false);
      await aoRegistrar();
    }
  }

  return (
    <section
      aria-label="WhatsApp automático"
      className="flex flex-col gap-3 rounded-ui border border-primaria p-3"
    >
      <h3 className="m-0 flex items-center gap-2 text-sm font-semibold">
        <Zap size={15} aria-hidden className="text-primaria" />
        WhatsApp automático
        <Info rotulo="Como funciona o envio automático">
          Sai pelo número do consultório na Meta, com o modelo "{campanha.modeloMeta.nome}" e o nome
          de cada paciente. Você confirma uma vez e todas saem sozinhas.
        </Info>
      </h3>
      {alvos.length > MAX_POR_ENVIO && (
        <p className="m-0 text-xs text-texto-suave">
          Vão os primeiros {MAX_POR_ENVIO}; os outros ficam para o próximo envio.
        </p>
      )}
      <ul
        aria-label="Quem vai receber pelo WhatsApp"
        className="m-0 flex max-h-72 list-none flex-col overflow-y-auto p-0"
      >
        {fixos.map((a) => {
          const s = situacao[a.id];
          return (
            <li key={a.id} className="flex items-center gap-2 border-t border-borda-suave py-1.5">
              <input
                type="checkbox"
                aria-label={`Enviar para ${a.nome}`}
                checked={marcados.has(a.id)}
                disabled={enviando || s === 'enviado'}
                onChange={(e) =>
                  setMarcados((m) => {
                    const n = new Set(m);
                    if (e.target.checked) n.add(a.id);
                    else n.delete(a.id);
                    return n;
                  })
                }
                className="size-4 accent-[var(--primaria)]"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{a.nome}</span>
                <span className="truncate text-xs text-texto-suave">
                  {preencher('{nome}', a.nome, profissional)} · {a.celular}
                </span>
              </span>
              {s === 'enviando' && <Etiqueta tom="info">Enviando</Etiqueta>}
              {s === 'enviado' && <Etiqueta tom="sucesso">Enviado</Etiqueta>}
              {typeof s === 'object' && (
                <Etiqueta tom="perigo" titulo={s.erro}>
                  Não foi
                </Etiqueta>
              )}
            </li>
          );
        })}
      </ul>
      <p
        data-testid="custo-whatsapp"
        className="m-0 rounded-ui bg-aviso-fundo p-2 text-sm text-texto"
      >
        Custo estimado: <strong className="tabular-nums">{escolhidos.length}</strong>{' '}
        {escolhidos.length === 1 ? 'mensagem' : 'mensagens'} ×{' '}
        {reais(utilidade ? config.precoUtilidade : config.precoMarketing)} (
        {utilidade ? 'utilidade' : 'marketing'}) ={' '}
        <strong className="tabular-nums">cerca de {reais(custo)}</strong>, cobrados pela Meta no seu
        cartão.
      </p>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={ciente}
          disabled={enviando}
          onChange={(e) => setCiente(e.target.checked)}
          className="mt-0.5 size-4 accent-[var(--primaria)]"
        />
        Entendo que a Meta vai cobrar por estas mensagens.
      </label>
      {erro && (
        <p role="alert" className="m-0 rounded-ui bg-perigo-fundo p-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {enviados > 0 && (
          <span className="mr-auto text-sm text-texto-suave tabular-nums">
            {enviados} de {fixos.length} enviadas
          </span>
        )}
        <Botao onClick={aoFechar} disabled={enviando}>
          {enviados ? 'Fechar' : 'Cancelar'}
        </Botao>
        <Botao
          variante="primaria"
          onClick={() => void enviar()}
          disabled={enviando || !ciente || escolhidos.length === 0}
        >
          <Send size={16} aria-hidden />
          {enviando
            ? 'Enviando…'
            : `Enviar ${escolhidos.length} ${escolhidos.length === 1 ? 'mensagem' : 'mensagens'}`}
        </Botao>
      </div>
    </section>
  );
}
