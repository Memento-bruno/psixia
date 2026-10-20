import { DESCRICAO_AVISOS, formatarRelatorio, type Relatorio } from '@psieasy/legacy-import';
import type { Resposta } from './worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const arquivo = $<HTMLInputElement>('arquivo');
const situacao = $('situacao');
const resultado = $('resultado');

const numero = (n: number) => n.toLocaleString('pt-BR');
const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, texto?: string, classe?: string) {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = texto;
  if (classe) e.className = classe;
  return e;
}

function mostrar(r: Relatorio, sqlite: string) {
  const c = r.conferencia;
  const veredito = $('veredito');
  veredito.className = c.ok ? 'ok' : 'falha';
  veredito.replaceChildren(
    document.createTextNode(
      c.ok ? '✅ Tudo confere: nada se perdeu na migração.' : '❌ Há diferenças na migração.',
    ),
    el(
      'small',
      c.ok
        ? 'Cada linha do banco antigo foi guardada, e os totais por paciente são os mesmos.'
        : 'Nada foi gravado. Copie o resultado abaixo e mande para o Claude no projeto.',
    ),
  );
  const resumo = $('resumo');
  resumo.replaceChildren();
  const linha = (rotulo: string, valor: string) => resumo.append(el('dt', rotulo), el('dd', valor));
  linha('Arquivo', r.arquivo.nome ?? '');
  linha('Versão do banco', r.versaoDetectada);
  linha('Pacientes', numero(r.linhasLidas.pacientes ?? 0));
  linha('Sessões', numero(r.linhasLidas.sessoes ?? 0));
  linha('Total das sessões', reais(c.totais.centavosDepois));
  linha('Tempo da migração', `${numero(r.duracaoMs)} ms (SQLite ${sqlite})`);

  const corpo = $<HTMLTableElement>('verificacoes').tBodies[0] as HTMLTableSectionElement;
  corpo.replaceChildren();
  for (const v of c.verificacoes) {
    const dinheiro = v.id === 'financeiro.total' || v.id === 'financeiro.pago';
    const fmt = dinheiro ? reais : numero;
    const tr = el('tr', undefined, v.ok ? '' : 'falha');
    tr.dataset.id = v.id;
    tr.append(
      el('td', v.descricao),
      el('td', fmt(v.antes)),
      el('td', fmt(v.depois)),
      el('td', v.ok ? '✓' : '✗', 'marca'),
    );
    corpo.append(tr);
  }
  const dif = $('diferencas');
  dif.replaceChildren();
  if (c.pacientesComDiferenca.length) {
    dif.append(el('h2', 'Pacientes com diferença (pelo código)'));
    const ul = el('ul');
    for (const p of c.pacientesComDiferenca) {
      ul.append(
        el(
          'li',
          `${p.codigo}: ${p.sessoesAntes} → ${p.sessoesDepois} sessões, ${reais(p.centavosAntes)} → ${reais(p.centavosDepois)}`,
        ),
      );
    }
    dif.append(ul);
  }
  const avisos = $('avisos');
  avisos.replaceChildren();
  const tipos = Object.entries(r.resumoAvisos).sort((a, b) => b[1] - a[1]);
  if (tipos.length === 0)
    avisos.append(el('li', 'Nada: todos os valores já estavam no formato esperado.'));
  for (const [tipo, n] of tipos)
    avisos.append(el('li', `${numero(n)} × ${DESCRICAO_AVISOS[tipo] ?? tipo}`));
  $('texto').textContent = formatarRelatorio(r);
  resultado.hidden = false;
}

arquivo.addEventListener('change', async () => {
  const f = arquivo.files?.[0];
  if (!f) return;
  resultado.hidden = true;
  situacao.textContent = `Conferindo ${f.name} (${numero(Math.round(f.size / 1024))} KB)…`;
  const bytes = await f.arrayBuffer();
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const resposta = await new Promise<Resposta>((ok) => {
    worker.onmessage = (ev: MessageEvent<Resposta>) => ok(ev.data);
    worker.onerror = (ev) => ok({ ok: false, codigo: 'erro_inesperado', mensagem: ev.message });
    worker.postMessage({ bytes, nome: f.name }, [bytes]);
  });
  worker.terminate();
  arquivo.value = '';
  if (resposta.ok) {
    situacao.textContent = '';
    mostrar(resposta.relatorio, resposta.sqlite);
  } else {
    situacao.textContent = resposta.mensagem;
    situacao.dataset.codigo = resposta.codigo;
  }
});

$('copiar').addEventListener('click', async () => {
  const texto = $('texto');
  try {
    await navigator.clipboard.writeText(texto.textContent ?? '');
    $('copiar').textContent = 'Copiado. Pode colar na conversa com o Claude.';
  } catch {
    texto.hidden = false; // sem permissão de área de transferência: mostra para copiar à mão
  }
});
