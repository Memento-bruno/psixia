// O prontuário inteiro do paciente para o próprio paciente (Res. CFP 01/2009: o paciente
// tem acesso ao prontuário) ou para a transferência a outra psicóloga: identificação, demanda
// (anamnese e plano), evoluções, questionários, documentos emitidos e encerramento. A pasta
// restrita (testes psicológicos) só entra se a psicóloga escolher. O PDF é montado na tela, no
// molde do relatório (documentos/relatorio.typ).
import { dataBr, formatarCpf } from '@psixia/core';
import type { Banco } from '@psixia/db';
import { guardaDoPaciente, listarAnexos } from './conformidade';
import { obterPaciente } from './pacientes';
import { listarDocumentosEmitidos } from './profissional';
import { listarAplicacoes } from './questionarios';
import { conteudoRelatorio } from './relatorio';

export type FinalidadeExportacao = 'paciente' | 'transferencia';

export type OpcoesExportacao = {
  finalidade: FinalidadeExportacao;
  /** Resultados de testes e anexos da pasta restrita (fora por padrão). */
  incluirRestrita: boolean;
  /** Campos da anamnese marcados como sensíveis (fora por padrão, como no relatório). */
  incluirSensiveis: boolean;
};

export type Secao = { titulo: string; itens: { pergunta: string; resposta: string }[] };

export type ConteudoProntuario = {
  paciente: { nome: string; codigo: string; nascimento: string | null };
  sobre: string;
  secoes: Secao[];
  /** Quantos itens da pasta restrita ficaram de fora (para a tela avisar). */
  restritosOmitidos: number;
};

const NOME_STATUS = { ativo: 'Em atendimento', inativo: 'Inativo', alta: 'Alta' } as const;
const NOME_PRESENCA = {
  presente: 'Presente',
  falta: 'Faltou',
  falta_justificada: 'Falta justificada',
} as const;
const NOME_SEXO: Record<string, string> = { M: 'Masculino', F: 'Feminino' };

const linhas = (...l: (string | null | undefined | false)[]) =>
  l.filter((x): x is string => !!x && x.trim() !== '').join('\n');

export function conteudoProntuario(
  banco: Banco,
  pacienteId: string,
  opcoes: OpcoesExportacao,
  hoje: string,
): ConteudoProntuario {
  const p = obterPaciente(banco, pacienteId);
  if (!p) throw new Error('Paciente não encontrado.');
  const secoes: Secao[] = [];

  // 1. Identificação.
  const ident: [string, string | null][] = [
    ['Nome', p.nome],
    ['Código no prontuário', p.codigo],
    ['Nascimento', p.nascimento && p.nascimento_confirmado ? dataBr(p.nascimento) : null],
    ['Sexo', p.sexo ? (NOME_SEXO[p.sexo] ?? p.sexo) : null],
    ['CPF', p.cpf ? formatarCpf(p.cpf) : null],
    ['Escolaridade', p.escolaridade],
    ['Profissão', p.profissao],
    ['Naturalidade', p.naturalidade],
    ['Celular', p.celular],
    ['E-mail', p.email],
    [
      'Contato de emergência',
      [p.contato_nome, p.contato_telefone].filter(Boolean).join(' · ') || null,
    ],
    ['Cadastrado em', p.cadastrado_em ? dataBr(p.cadastrado_em.slice(0, 10)) : null],
  ];
  secoes.push({
    titulo: 'Identificação',
    itens: ident.flatMap(([pergunta, r]) => (r ? [{ pergunta, resposta: r }] : [])),
  });

  // 2. Demanda: a anamnese (respondida) e o plano terapêutico.
  const demanda: Secao['itens'] = [];
  try {
    const a = conteudoRelatorio(banco, pacienteId, 'anamnese', {
      soRespondidas: true,
      incluirSensiveis: opcoes.incluirSensiveis,
    });
    for (const s of a.secoes) for (const i of s.itens) demanda.push(i);
  } catch {
    // Anamnese ainda não preenchida: a seção fica só com o plano, se houver.
  }
  if (p.planoTerapeutico && !demanda.some((i) => i.resposta === p.planoTerapeutico))
    demanda.push({ pergunta: 'Plano terapêutico', resposta: p.planoTerapeutico });
  secoes.push({
    titulo: 'Demanda e avaliação inicial',
    itens: demanda.length ? demanda : [{ pergunta: 'Anamnese', resposta: 'Não preenchida.' }],
  });

  // 3. Evoluções: as sessões que já aconteceram, da primeira para a última.
  const passadas = p.sessoes
    .filter((s): s is typeof s & { data: string } => s.data !== null && s.data <= hoje)
    .sort((a, b) => `${a.data}${a.hora_inicio ?? ''}`.localeCompare(`${b.data}${b.hora_inicio}`));
  secoes.push({
    titulo: 'Evolução das sessões',
    itens: passadas.length
      ? passadas.map((s) => ({
          pergunta: [
            dataBr(s.data),
            s.hora_inicio,
            s.presenca ? NOME_PRESENCA[s.presenca] : null,
            s.online ? 'online' : null,
          ]
            .filter(Boolean)
            .join(' · '),
          resposta:
            linhas(
              s.objetivo && `Objetivo: ${s.objetivo}`,
              s.evolucao,
              s.observacoes && `Observações: ${s.observacoes}`,
            ) || 'Sem registro escrito.',
        }))
      : [{ pergunta: 'Sessões', resposta: 'Nenhuma sessão registrada.' }],
  });

  // 4. Questionários aplicados (só o resultado).
  const aplicacoes = listarAplicacoes(banco, pacienteId);
  if (aplicacoes.length) {
    secoes.push({
      titulo: 'Questionários aplicados',
      itens: [...aplicacoes].reverse().map((a) => ({
        pergunta: `${a.sigla || a.nome} · ${dataBr(a.aplicadoEm)}`,
        resposta: linhas(
          a.pontuacao !== null
            ? `Resultado: ${a.pontuacao.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${a.faixa ? ` (${a.faixa})` : ''}`
            : 'Sem resultado calculado.',
          a.observacoes,
        ),
      })),
    });
  }

  // 5. Documentos emitidos.
  const docs = listarDocumentosEmitidos(banco, pacienteId);
  secoes.push({
    titulo: 'Documentos emitidos',
    itens: docs.length
      ? [...docs].reverse().map((d) => ({
          pergunta: [
            d.titulo,
            d.numero ? `nº ${d.numero}` : null,
            d.emitido_em ? dataBr(d.emitido_em.slice(0, 10)) : null,
          ]
            .filter(Boolean)
            .join(' · '),
          resposta: d.detalhe || '—',
        }))
      : [{ pergunta: 'Documentos', resposta: 'Nenhum documento emitido.' }],
  });

  // 6. Pasta restrita (só quando escolhida).
  const anexos = listarAnexos(banco, pacienteId);
  if (opcoes.incluirRestrita && anexos.length) {
    secoes.push({
      titulo: 'Pasta restrita: testes e anexos',
      itens: anexos.map((a) => ({
        pergunta: [a.titulo, a.data ? dataBr(a.data) : null].filter(Boolean).join(' · '),
        resposta: linhas(a.observacoes, a.nomeArquivo && `Arquivo anexo: ${a.nomeArquivo}`) || '—',
      })),
    });
  }

  // 7. Encerramento e encaminhamento.
  const g = guardaDoPaciente(banco, pacienteId, hoje);
  const ultima = passadas.at(-1);
  const primeira = passadas[0];
  const encaminhamentos = docs.filter((d) => /encaminh/i.test(d.titulo));
  secoes.push({
    titulo: 'Encerramento e encaminhamento',
    itens: [
      { pergunta: 'Situação', resposta: NOME_STATUS[p.status] },
      ...(primeira && ultima
        ? [
            {
              pergunta: 'Período de atendimento',
              resposta: `De ${dataBr(primeira.data)} a ${dataBr(ultima.data)} (${passadas.length} ${passadas.length === 1 ? 'sessão' : 'sessões'})`,
            },
          ]
        : []),
      ...(encaminhamentos.length
        ? [
            {
              pergunta: 'Encaminhamentos',
              resposta: encaminhamentos
                .map((d) =>
                  [d.titulo, d.emitido_em ? dataBr(d.emitido_em.slice(0, 10)) : null]
                    .filter(Boolean)
                    .join(' · '),
                )
                .join('\n'),
            },
          ]
        : []),
      ...(g.guardaAte
        ? [
            {
              pergunta: 'Guarda do prontuário',
              resposta: `Este prontuário fica guardado pela psicóloga ao menos até ${dataBr(g.guardaAte)} (5 anos desde o último registro, Res. CFP 01/2009).`,
            },
          ]
        : []),
    ],
  });

  const finalidade =
    opcoes.finalidade === 'paciente'
      ? 'Cópia entregue ao paciente'
      : 'Cópia para transferência a outra psicóloga';
  return {
    paciente: {
      nome: p.nome,
      codigo: p.codigo,
      nascimento: p.nascimento && p.nascimento_confirmado ? p.nascimento : null,
    },
    sobre: `${finalidade} · gerado em ${dataBr(hoje)}`,
    secoes,
    restritosOmitidos: opcoes.incluirRestrita ? 0 : anexos.length,
  };
}
