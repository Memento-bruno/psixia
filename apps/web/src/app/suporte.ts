// Texto que a psicóloga copia e manda ao suporte quando algo dá errado. Leva só o que ajuda a achar
// o problema (versão, navegador, sincronização, contagens e espaço) e nunca nome, CPF, texto
// clínico, nome do aparelho ou e-mail: o suporte não precisa de dado de paciente para ajudar.

/** Para onde vão os pedidos de ajuda. Muda num lugar só quando houver o domínio definitivo. */
export const EMAIL_SUPORTE = 'psixia.app@gmail.com';

export type InfoSuporte = {
  versao: string;
  navegador: string;
  instalado: boolean;
  tela: string;
  pacientes: number;
  sessoes: number;
  sincronizacao: {
    ligada: boolean;
    provedor: string | null;
    ultima: string | null;
    pendentes: number;
    conflitos: number;
    aparelhos: number;
  };
  armazenamento: { persistente: boolean | null; usadoMb: number | null };
  agora: Date;
};

const simNao = (v: boolean | null) => (v === null ? 'não informado' : v ? 'sim' : 'não');

export function textoSuporte(i: InfoSuporte): string {
  const s = i.sincronizacao;
  return [
    'Informações do Psixia para o suporte (sem dados de pacientes)',
    `Versão: ${i.versao}`,
    `Data: ${i.agora.toISOString()}`,
    `Navegador: ${i.navegador}`,
    `Instalado como app: ${simNao(i.instalado)}`,
    `Tela: ${i.tela}`,
    `Pacientes: ${i.pacientes} · Sessões: ${i.sessoes}`,
    s.ligada
      ? `Sincronização: ligada (${s.provedor ?? 'nuvem não informada'}), última ${s.ultima ?? 'nunca'}, ${s.pendentes} pendente(s), ${s.conflitos} conflito(s), ${s.aparelhos} aparelho(s)`
      : 'Sincronização: desligada',
    `Armazenamento protegido: ${simNao(i.armazenamento.persistente)} · Usado: ${
      i.armazenamento.usadoMb === null ? 'não informado' : `${i.armazenamento.usadoMb} MB`
    }`,
  ].join('\n');
}

/** Endereço de e-mail já com o assunto e as informações no corpo. */
export function linkEmailSuporte(texto: string): string {
  const corpo = `Descreva aqui o que aconteceu:\n\n\n\n---\n${texto}`;
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent('Ajuda com o Psixia')}&body=${encodeURIComponent(corpo)}`;
}
