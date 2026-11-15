// A ficha do pedido de horário na página pública (ADR 0028, item 4), carregada só quando a pessoa
// toca num horário livre. Confere a ficha aqui, sela no navegador com a chave pública da agenda
// (libsodium, caixa selada: o servidor guarda sem conseguir abrir), manda e, com o WhatsApp que o
// servidor devolve, abre a conversa com a mensagem pronta (nome, dia e hora; nunca CPF ou e-mail).
//
// Nada fica guardado neste navegador. O Turnstile (contra robôs) só carrega aqui, se configurado.

import {
  conferirFicha,
  type EntradaFicha,
  type FichaPedido,
  guardaMesesValida,
  linkWhatsAppPedido,
  mensagemDoPedido,
  textoConsentimento,
} from '../../../packages/core/src/fichaPedido';
import { mascararCpf, mascararTelefone } from '../../../packages/core/src/validacao';
import { deBase64, paraBase64, prontoCaixa, selar } from '../../../packages/crypto/src/caixa';

export type DadosPagina = {
  apelido: string;
  link: string;
  duracao: number;
  nome: string;
  titulo: 'Psicóloga' | 'Psicólogo';
  crp: string;
  chaveCaixa: string;
  /** Meses de guarda do pedido que não vira atendimento (padrão 6). */
  guardaMeses?: number;
  turnstile?: string;
};

export type Escolha = { data: string; min: number; quando: string };

type Turnstile = {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  getResponse(id: string): string | undefined;
  reset(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  ...filhos: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'texto') e.textContent = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos);
  return e;
};

const hojeEmBrasilia = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function idAleatorio(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

let turnstileCarregando: Promise<void> | null = null;
function carregarTurnstile(): Promise<void> {
  turnstileCarregando ??= new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => erro(new Error('turnstile'));
    document.head.append(s);
  });
  return turnstileCarregando;
}

function campo(
  id: string,
  rotulo: string,
  attrs: Record<string, string> = {},
): { caixa: HTMLDivElement; input: HTMLInputElement; erro: HTMLParagraphElement } {
  const input = el('input', { id, name: id, ...attrs });
  const erro = el('p', { class: 'erro', id: `${id}-erro`, hidden: '' });
  input.setAttribute('aria-describedby', `${id}-erro`);
  const caixa = el('div', { class: 'campo' }, el('label', { for: id, texto: rotulo }), input, erro);
  return { caixa, input, erro };
}

/** Abre a ficha no diálogo da página para o horário escolhido. */
export async function abrirPedido(
  dialogo: HTMLDialogElement,
  dados: DadosPagina,
  escolha: Escolha,
): Promise<void> {
  const quem = dados.titulo === 'Psicólogo' ? 'o psicólogo' : 'a psicóloga';
  const envio = idAleatorio();
  dialogo.replaceChildren();
  const titulo = el('h2', { id: 'pedido-titulo', texto: 'Pedir este horário' });
  const aviso = el('p', {
    class: 'destaque',
    texto: `${escolha.quando}. Você vai pedir este horário pelo WhatsApp. Ele só fica reservado depois que ${quem} confirmar.`,
  });

  // Para quem é.
  const paraSi = el('input', { type: 'radio', name: 'para', value: 'si', id: 'para-si' });
  paraSi.checked = true;
  const paraMenor = el('input', { type: 'radio', name: 'para', value: 'menor', id: 'para-menor' });
  const para = el(
    'fieldset',
    { class: 'para' },
    el('legend', { texto: 'Para quem é o atendimento?' }),
    el('label', { for: 'para-si' }, paraSi, ' Para mim'),
    el('label', { for: 'para-menor' }, paraMenor, ' Para menor de 18 anos'),
  );

  const nome = campo('nome', 'Nome completo', { autocomplete: 'name', maxlength: '120' });
  const cpf = campo('cpf', 'CPF', { inputmode: 'numeric', autocomplete: 'off', maxlength: '14' });
  const email = campo('email', 'E-mail', {
    type: 'email',
    autocomplete: 'email',
    maxlength: '254',
  });
  const celular = campo('celular', 'Celular (WhatsApp)', {
    type: 'tel',
    inputmode: 'tel',
    autocomplete: 'tel',
    maxlength: '20',
  });
  cpf.input.addEventListener('input', () => {
    cpf.input.value = mascararCpf(cpf.input.value);
  });
  celular.input.addEventListener('input', () => {
    celular.input.value = mascararTelefone(celular.input.value);
  });
  const menorNome = campo('menorNome', 'Nome completo do menor', { maxlength: '120' });
  const menorNascimento = campo('menorNascimento', 'Nascimento do menor', { type: 'date' });
  const blocoMenor = el(
    'fieldset',
    { class: 'menor', hidden: '' },
    el('legend', { texto: 'Quem vai ser atendido' }),
    menorNome.caixa,
    menorNascimento.caixa,
  );
  const legendaPessoa = el('legend', { texto: 'Seus dados' });
  const blocoPessoa = el(
    'fieldset',
    { class: 'pessoa' },
    legendaPessoa,
    nome.caixa,
    cpf.caixa,
    email.caixa,
    celular.caixa,
  );
  const trocarPara = () => {
    const menor = paraMenor.checked;
    blocoMenor.hidden = !menor;
    legendaPessoa.textContent = menor ? 'Dados do responsável' : 'Seus dados';
    const rotulo = nome.caixa.querySelector('label');
    if (rotulo) rotulo.textContent = menor ? 'Nome completo do responsável' : 'Nome completo';
  };
  paraSi.addEventListener('change', trocarPara);
  paraMenor.addEventListener('change', trocarPara);

  // Consentimento (obrigatório) e contato futuro (opcional, separado).
  const consentimento = textoConsentimento(dados);
  const consentiu = el('input', { type: 'checkbox', id: 'consentiu', name: 'consentiu' });
  const erroConsentiu = el('p', { class: 'erro', id: 'consentiu-erro', hidden: '' });
  const contatoFuturo = el('input', { type: 'checkbox', id: 'contato', name: 'contato' });
  const consentimentos = el(
    'div',
    { class: 'consentimentos' },
    el('label', { for: 'consentiu', class: 'marcar' }, consentiu, ` ${consentimento}`),
    erroConsentiu,
    el(
      'label',
      { for: 'contato', class: 'marcar' },
      contatoFuturo,
      ` Aceito que ${quem} me avise de outros horários no futuro (opcional).`,
    ),
  );
  // Campo-isca: escondido de quem usa a página; robô preenche.
  const isca = el('input', {
    type: 'text',
    name: 'site',
    tabindex: '-1',
    autocomplete: 'off',
    class: 'isca',
    'aria-hidden': 'true',
  });
  const desafio = el('div', { class: 'desafio' });
  const status = el('p', { class: 'status', role: 'status' });
  const enviar = el('button', { type: 'submit', class: 'primario', texto: 'Pedir pelo WhatsApp' });
  const cancelar = el('button', { type: 'button', texto: 'Cancelar' });
  cancelar.addEventListener('click', () => dialogo.close());
  const form = el(
    'form',
    { novalidate: '', 'aria-labelledby': 'pedido-titulo' },
    titulo,
    aviso,
    para,
    blocoPessoa,
    blocoMenor,
    consentimentos,
    isca,
    desafio,
    status,
    el('div', { class: 'acoes' }, enviar, cancelar),
  );
  dialogo.append(form);
  if (!dialogo.open) dialogo.showModal();

  let idDesafio: string | null = null;
  if (dados.turnstile)
    carregarTurnstile()
      .then(() => {
        idDesafio =
          window.turnstile?.render(desafio, { sitekey: dados.turnstile, language: 'pt-BR' }) ??
          null;
      })
      .catch(() => {
        status.textContent = 'Não carregou a verificação contra robôs. Confira a internet.';
      });

  const erros: Record<string, HTMLParagraphElement> = {
    nome: nome.erro,
    cpf: cpf.erro,
    email: email.erro,
    celular: celular.erro,
    menorNome: menorNome.erro,
    menorNascimento: menorNascimento.erro,
    consentiu: erroConsentiu,
  };
  const entradas: Record<string, HTMLInputElement> = {
    nome: nome.input,
    cpf: cpf.input,
    email: email.input,
    celular: celular.input,
    menorNome: menorNome.input,
    menorNascimento: menorNascimento.input,
    consentiu,
  };

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void (async () => {
      for (const [k, p] of Object.entries(erros)) {
        p.hidden = true;
        p.textContent = '';
        entradas[k]?.removeAttribute('aria-invalid');
      }
      status.textContent = '';
      const entrada: EntradaFicha = {
        para: paraMenor.checked ? 'menor' : 'si',
        nome: nome.input.value,
        cpf: cpf.input.value,
        email: email.input.value,
        celular: celular.input.value,
        menorNome: menorNome.input.value,
        menorNascimento: menorNascimento.input.value,
        consentiu: consentiu.checked,
      };
      const r = conferirFicha(entrada, hojeEmBrasilia());
      if (!r.ok) {
        let primeiro: HTMLInputElement | undefined;
        for (const [k, msg] of Object.entries(r.erros)) {
          const p = erros[k];
          if (!p) continue;
          p.textContent = msg;
          p.hidden = false;
          entradas[k]?.setAttribute('aria-invalid', 'true');
          primeiro ??= entradas[k];
        }
        primeiro?.focus();
        return;
      }
      const token = idDesafio ? window.turnstile?.getResponse(idDesafio) : undefined;
      if (dados.turnstile && !token) {
        status.textContent = 'Espere a verificação contra robôs terminar e toque de novo.';
        return;
      }
      enviar.disabled = true;
      status.textContent = 'Enviando…';
      try {
        const ficha: FichaPedido = {
          v: 1,
          envio,
          em: new Date().toISOString(),
          link: dados.link,
          horario: { data: escolha.data, min: escolha.min, duracao: dados.duracao },
          para: entrada.para,
          pessoa: r.pessoa,
          menor: r.menor,
          consentimento,
          contatoFuturo: contatoFuturo.checked,
          guardaMeses: guardaMesesValida(dados.guardaMeses),
        };
        await prontoCaixa();
        const pacote = paraBase64(
          selar(deBase64(dados.chaveCaixa), new TextEncoder().encode(JSON.stringify(ficha))),
        );
        const resp = await fetch(`/api/agendas/${encodeURIComponent(dados.apelido)}/pedido`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            link: dados.link,
            envio,
            pacote,
            isca: isca.value,
            ...(token ? { turnstile: token } : {}),
          }),
        });
        const j = (await resp.json().catch(() => ({}))) as {
          whatsapp?: string | null;
          modelo?: string;
          mensagem?: string;
        };
        if (!resp.ok) {
          status.textContent =
            j.mensagem ?? 'Não deu para enviar. Tente de novo em alguns minutos.';
          enviar.disabled = false;
          if (idDesafio) window.turnstile?.reset(idDesafio);
          return;
        }
        concluir(dialogo, dados, escolha, r.pessoa.nome, j.whatsapp ?? null, j.modelo ?? '');
      } catch {
        status.textContent = 'Sem conexão. Confira a internet e toque de novo.';
        enviar.disabled = false;
      }
    })();
  });
}

function concluir(
  dialogo: HTMLDialogElement,
  dados: DadosPagina,
  escolha: Escolha,
  nome: string,
  whatsapp: string | null,
  modelo: string,
) {
  const quem = dados.titulo === 'Psicólogo' ? 'o psicólogo' : 'a psicóloga';
  dialogo.replaceChildren();
  const fechar = el('button', { type: 'button', texto: 'Fechar' });
  fechar.addEventListener('click', () => dialogo.close());
  if (!whatsapp) {
    dialogo.append(
      el('h2', { id: 'pedido-titulo', texto: 'Pedido enviado' }),
      el('p', {
        texto: `Recebemos o seu pedido para ${escolha.quando}. ${dados.nome} vai entrar em contato pelo celular que você informou. O horário só fica reservado depois que ${quem} confirmar.`,
      }),
      el('div', { class: 'acoes' }, fechar),
    );
    return;
  }
  const texto = mensagemDoPedido(modelo, nome, escolha.data, escolha.min);
  const link = linkWhatsAppPedido(whatsapp, texto);
  const abrir = el('a', {
    href: link,
    class: 'primario',
    rel: 'noopener',
    texto: 'Abrir o WhatsApp',
  });
  dialogo.append(
    el('h2', { id: 'pedido-titulo', texto: 'Falta só mandar a mensagem' }),
    el('p', {
      texto: `Sua ficha foi enviada com segurança. Agora mande a mensagem no WhatsApp para ${quem} confirmar ${escolha.quando}.`,
    }),
    el('blockquote', { texto }),
    el('div', { class: 'acoes' }, abrir, fechar),
  );
  abrir.focus();
  // Leva direto ao WhatsApp (o botão fica, se o aparelho não abrir sozinho).
  setTimeout(() => {
    if (dialogo.open) window.location.href = link;
  }, 1500);
}
