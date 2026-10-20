// Os dois formulários do app antigo, exatamente como aparecem na tela (plano §6.1), viram os modelos
// "padrão PsiEasy". Cada pergunta guarda em `chave_legado` o nome da coluna antiga.
import type { schema } from '@psieasy/db';

export interface CampoPadrao {
  chave: string;
  rotulo: string;
  tipo: (typeof schema.TIPOS_CAMPO)[number];
  alerta?: string;
  sensivel?: boolean;
  destacarNoResumo?: boolean;
  /** Mostrar só quando o campo com esta chave for "sim". */
  mostrarSe?: string;
}

export interface ModeloPadrao {
  /** Chave estável do modelo padrão (guardada em `configuracoes` para reaproveitar o modelo). */
  chave: 'anamnese' | 'historico';
  nome: string;
  secoes: { titulo: string; campos: CampoPadrao[] }[];
}

const longo = (chave: string, rotulo: string, extra: Partial<CampoPadrao> = {}): CampoPadrao => ({
  chave,
  rotulo,
  tipo: 'texto_longo',
  ...extra,
});
const simNao = (chave: string, rotulo: string, extra: Partial<CampoPadrao> = {}): CampoPadrao => ({
  chave,
  rotulo,
  tipo: 'sim_nao',
  ...extra,
});

export const ANAMNESE_PADRAO: ModeloPadrao = {
  chave: 'anamnese',
  nome: 'Anamnese (padrão PsiEasy)',
  secoes: [
    {
      titulo: 'Plano Terapêutico',
      campos: [
        longo('plano_terapia', 'Plano para as sessões de terapia', { destacarNoResumo: true }),
      ],
    },
    {
      titulo: 'História de Vida',
      campos: [
        longo('mora_com_quem', 'Mora com quem?'),
        longo('contexto_e_relacoes_familiares_origem', 'Contexto e relações familiares de origem'),
        longo('infancia_e_adolescencia', 'Infância e adolescência'),
        longo('trajetoria_academica', 'Trajetória acadêmica'),
        longo('trajetoria_profissional', 'Trajetória profissional'),
        longo(
          'contexto_e_relacoes_familiares_constituida',
          'Contexto e relações familiares constituída',
        ),
        longo('eventos_marcantes', 'Eventos marcantes'),
        longo('relacoes_interpessoais', 'Relações interpessoais'),
        longo('animais_estimacao', 'Animais de estimação'),
        longo('estilo_vida', 'Estilo de vida (sono, lazer, espiritualidade e etc.)'),
        longo('anotacoes_extras', 'Anotações Extras ou outros aspectos significativos'),
      ],
    },
    {
      titulo: 'Avaliação Clínica',
      campos: [
        longo('avaliacao_queixas', 'Queixas'),
        longo(
          'avaliacao_desenvolvimento',
          'História do desenvolvimento e funcionamento psicológico',
        ),
        longo('avaliacao_funcionamento_atual', 'Funcionamento atual'),
        longo('avaliacao_recursos', 'Recursos pessoais e fatores de proteção'),
        longo('avaliacao_condicoes', 'Condições contribuintes ao surgimento das dificuldades'),
        longo('avaliacao_experiencias', 'Experiências desencadeantes'),
        longo('avaliacao_dinamicas', 'Dinâmicas que sustentam o sofrimento'),
        longo('avaliacao_dimensoes', 'Dimensões relacionais, existenciais e socioculturais'),
        longo(
          'avaliacao_alianca',
          'Aliança terapêutica e considerações sobre a relação psicoterapêutica',
        ),
        longo('avaliacao_diagnostico', 'Diagnóstico e/ou Hipóteses Diagnósticas'),
        longo('avaliacao_objetivos', 'Objetivos Terapêuticos'),
      ],
    },
  ],
};

export const HISTORICO_PADRAO: ModeloPadrao = {
  chave: 'historico',
  nome: 'Histórico médico e psicológico (padrão PsiEasy)',
  secoes: [
    {
      titulo: 'Histórico Médico',
      campos: [
        simNao('toma_medicacao', 'Toma medicação', { alerta: '💊' }),
        simNao('uso_substancias_bool', 'Faz uso de substâncias'),
        simNao('deficiente', 'Pessoa com deficiência', { alerta: '♿' }),
        simNao('doencas_cronicas', 'Tem doenças crônicas', { alerta: '❤️‍🩹' }),
        longo('acompanhamento_medico', 'Acompanhamento Médico'),
        longo('medicamentos', 'Medicamentos'),
        longo('uso_substancias', 'Quais substâncias psicoativas', {
          mostrarSe: 'uso_substancias_bool',
        }),
        longo('condicoes_clinicas', 'Condições Clínicas e Doenças Crônicas'),
        longo('sintomas', 'Sintomas'),
      ],
    },
    {
      titulo: 'História Psicológica',
      campos: [
        simNao('consultou_psicologo', 'Já se consultou com psicólogo?'),
        simNao('possui_rede_apoio', 'Possui rede de apoio?'),
        longo('acompanhamento_psicologico', 'Acompanhamento Psicológico'),
        longo('rede_apoio_descricao', 'Quem é a rede de apoio?'),
        longo('comportamentos_risco', 'Comportamentos de risco/autolesivos', { sensivel: true }),
      ],
    },
  ],
};

export const MODELOS_PADRAO = [ANAMNESE_PADRAO, HISTORICO_PADRAO] as const;
