// Relatório de conferência em texto simples (linha de comando e "copiar resultado" da página).
// Só contagens, totais e códigos de paciente.
import type { Relatorio } from './importar';

const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** O que cada aviso quer dizer, para quem lê o relatório. */
export const DESCRICAO_AVISOS: Record<string, string> = {
  nascimento_padrao_01_01_2000: 'Nascimento 01/01/2000 (valor padrão do app antigo): conferir',
  valor_em_texto: 'Valor gravado como texto (ex.: "150,00"), convertido',
  valor_ilegivel: 'Valor que não deu para ler (fica vazio; original guardado)',
  hora_fora_do_padrao: 'Hora fora do padrão "08h" (ex.: "09H", "8h30"), convertida',
  hora_intervalo: 'Hora como intervalo (ex.: "07h-08h"), virou início + duração',
  hora_intervalo_invalido: 'Intervalo de hora com fim antes do início',
  hora_invalida: 'Hora que não deu para ler (fica vazia; original guardado)',
  data_invalida: 'Data que não existe ou fora do formato (fica vazia; original guardado)',
  cpf_invalido: 'CPF com dígitos verificadores errados (importado assim mesmo)',
  cpf_repetido: 'CPF igual ao de outro paciente',
  celular_nao_normalizado: 'Celular sem formato reconhecível para o WhatsApp',
  status_desconhecido: 'Situação do paciente desconhecida (virou "ativo")',
  paciente_sem_cadastro: 'Sessão ou ficha de um código de paciente que não existe',
  codigo_fora_do_padrao: 'Código de paciente fora do formato P000123',
  codigo_ja_existe: 'Código de paciente que já existia no app novo (ganhou um código novo)',
  cpf_ja_cadastrado: 'CPF igual ao de um paciente que já estava no app novo',
  data_ano_com_2_digitos: 'Data com o ano em 2 dígitos (ex.: "05/03/24"), convertida',
  nome_vazio: 'Paciente sem nome',
  presenca_invalida: 'Presença com valor diferente de 0 ou 1',
  paga_invalida: 'Pagamento com valor diferente de 0 ou 1',
  booleano_invalido: 'Sim/não com valor diferente de 0 ou 1',
  duracao_invalida: 'Duração de evento que não deu para ler',
  config_json_ilegivel: 'config.json ilegível',
};

export function formatarRelatorio(r: Relatorio): string {
  const c = r.conferencia;
  const l: string[] = [];
  l.push(
    c.ok
      ? '✅ CONFERÊNCIA OK: nada se perdeu.'
      : '❌ CONFERÊNCIA COM DIFERENÇAS (detalhes abaixo).',
  );
  l.push('');
  l.push(`Arquivo: ${r.arquivo.nome ?? '(sem nome)'}  ·  SHA-256 ${r.arquivo.hash.slice(0, 16)}…`);
  l.push(`Versão detectada: ${r.versaoDetectada}  ·  tempo: ${r.duracaoMs} ms`);
  const faltando = Object.entries(r.inspecao.colunasFaltando);
  const extras = Object.entries(r.inspecao.colunasExtras);
  if (r.inspecao.tabelasFaltando.length)
    l.push(`Tabelas ausentes: ${r.inspecao.tabelasFaltando.join(', ')}`);
  if (r.inspecao.tabelasExtras.length)
    l.push(`Tabelas a mais (guardadas): ${r.inspecao.tabelasExtras.join(', ')}`);
  for (const [t, cs] of faltando) l.push(`Colunas ausentes em ${t}: ${cs?.join(', ')}`);
  for (const [t, cs] of extras) l.push(`Colunas a mais em ${t} (guardadas): ${cs?.join(', ')}`);
  l.push('');
  l.push('Verificações (antes → depois):');
  for (const v of c.verificacoes) {
    const fmt = v.id.startsWith('financeiro.t') || v.id === 'financeiro.pago' ? reais : String;
    l.push(`  ${v.ok ? '✓' : '✗'} ${v.descricao}: ${fmt(v.antes)} → ${fmt(v.depois)}`);
  }
  if (c.pacientesComDiferenca.length) {
    l.push('');
    l.push('Pacientes com diferença (código: sessões antes→depois, valor antes→depois):');
    for (const p of c.pacientesComDiferenca) {
      l.push(
        `  ${p.codigo}: ${p.sessoesAntes}→${p.sessoesDepois}, ${reais(p.centavosAntes)}→${reais(p.centavosDepois)}`,
      );
    }
  }
  const avisos = Object.entries(r.resumoAvisos).sort((a, b) => b[1] - a[1]);
  if (avisos.length) {
    l.push('');
    l.push('Valores que precisaram de interpretação (quantidade):');
    for (const [tipo, n] of avisos) l.push(`  ${n} × ${DESCRICAO_AVISOS[tipo] ?? tipo}`);
  }
  if (r.codigosNovos?.length) {
    l.push('');
    l.push(
      `Códigos que já eram de pacientes do app novo (código no arquivo → código novo): ${r.codigosNovos
        .map((c) => `${c.antigo} → ${c.novo}`)
        .join(', ')}`,
    );
  }
  if (r.cpfsJaCadastrados?.length) {
    l.push('');
    l.push(
      `CPF igual ao de quem já estava no app novo (importado = já estava): ${r.cpfsJaCadastrados
        .map((c) => `${c.codigo} = ${c.existente}`)
        .join(', ')}`,
    );
  }
  if (r.pacientesSemCadastro.length) {
    l.push('');
    l.push(
      `Códigos sem cadastro (sessões guardadas assim mesmo): ${r.pacientesSemCadastro.join(', ')}`,
    );
  }
  if (Object.keys(r.inspecao.sequencias).length) {
    l.push('');
    l.push(
      `Maior id já usado (sqlite_sequence): ${Object.entries(r.inspecao.sequencias)
        .map(([t, n]) => `${t} = ${n}`)
        .join(', ')}`,
    );
  }
  return l.join('\n');
}
