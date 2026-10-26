// Regra do Bruno (26/10): paciente ativo que não vem há mais de 90 dias passa sozinho para
// inativo. Roda cada vez que o app abre. Quem tem sessão marcada para frente fica ativo, e quem foi
// posto de volta em "ativo" à mão ganha outros 90 dias a contar desse dia (guardado em
// `configuracoes`, então vale também no outro aparelho).
import { type Banco, emTransacao, uuidv7, valor } from '@psieasy/db';
import { DIAS_PARA_INATIVAR } from '../app/regras';

const CHAVE_REATIVADOS = 'reativados';

/** `AAAA-MM-DD` menos `dias` dias. */
export function diasAntes(dia: string, dias: number): string {
  const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)));
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

function lerReativados(banco: Banco): Record<string, string> {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_REATIVADOS],
  );
  try {
    return v ? (JSON.parse(v) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function gravarReativados(banco: Banco, r: Record<string, string>, iso: string) {
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_REATIVADOS, JSON.stringify(r)],
  );
}

/** Voltou a ativo à mão: os 90 dias contam de `dia`. */
export function marcarReativado(banco: Banco, pacienteId: string, dia: string, agora = new Date()) {
  gravarReativados(banco, { ...lerReativados(banco), [pacienteId]: dia }, agora.toISOString());
}

/** Passa para inativo quem está ativo e sem vir há mais de 90 dias. Devolve quantos mudaram. */
export function inativarAusentes(banco: Banco, hoje: string, agora = new Date()): number {
  const limite = diasAntes(hoje, DIAS_PARA_INATIVAR);
  const reativados = lerReativados(banco);
  const candidatos = banco.all<{
    id: string;
    cadastrado_em: string | null;
    ultima: string | null;
    futuras: number;
  }>(
    `SELECT p.id, p.cadastrado_em,
            (SELECT max(s.data) FROM sessoes s
              WHERE s.paciente_id = p.id AND s.excluido_em IS NULL AND s.data <= ?) AS ultima,
            (SELECT count(*) FROM sessoes s
              WHERE s.paciente_id = p.id AND s.excluido_em IS NULL AND s.data > ?) AS futuras
       FROM pacientes p
      WHERE p.excluido_em IS NULL AND p.status = 'ativo'`,
    [hoje, hoje],
  );
  const sair = candidatos
    .filter((p) => Number(p.futuras) === 0)
    .filter((p) => {
      const atividade = [p.ultima, p.cadastrado_em, reativados[p.id]]
        .filter((d): d is string => typeof d === 'string' && d.length >= 10)
        .map((d) => d.slice(0, 10))
        .sort()
        .at(-1);
      return atividade !== undefined && atividade < limite;
    })
    .map((p) => p.id);
  if (sair.length === 0) return 0;
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of sair)
      banco.run("UPDATE pacientes SET status = 'inativo', atualizado_em = ? WHERE id = ?", [
        iso,
        id,
      ]);
  });
  return sair.length;
}
