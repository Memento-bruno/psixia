// Modelos prontos do Psixia (grupo C, 06/11/2026): contrato terapêutico, termos de consentimento e
// carta de encaminhamento. Funcionam como o recibo e a declaração: sem mexer, sai o texto padrão
// daqui; se a psicóloga muda e salva, sai o texto dela (Configurações › Modelos de documento).
// Os textos são um ponto de partida: cada psicóloga confere e ajusta à sua prática.

export const TIPOS_PRONTOS = [
  'contrato',
  'consentimento_online',
  'consentimento_menor',
  'consentimento_transcricao',
  'encaminhamento',
] as const;
export type TipoPronto = (typeof TIPOS_PRONTOS)[number];

export const ehPronto = (t: string): t is TipoPronto =>
  (TIPOS_PRONTOS as readonly string[]).includes(t);

/** Quem assina além da psicóloga: o paciente, o responsável legal. */
export type Assinante = 'paciente' | 'responsavel';

/**
 * Campos que só existem num modelo pronto e se preenchem na hora de emitir (o responsável, o
 * contato da rede de encaminhamento, o motivo). Sem valor, saem como uma linha para escrever à mão.
 */
export const CAMPOS_EXTRAS: readonly {
  campo: string;
  rotulo: string;
  tipos: readonly TipoPronto[];
  /** Texto longo (várias linhas) na hora de emitir. */
  longo?: true;
}[] = [
  { campo: 'responsavel', rotulo: 'Nome do responsável legal', tipos: ['consentimento_menor'] },
  { campo: 'cpf_responsavel', rotulo: 'CPF do responsável', tipos: ['consentimento_menor'] },
  { campo: 'destino', rotulo: 'Para quem (nome)', tipos: ['encaminhamento'] },
  { campo: 'destino_categoria', rotulo: 'Especialidade ou serviço', tipos: ['encaminhamento'] },
  { campo: 'destino_contato', rotulo: 'Contato do destino', tipos: ['encaminhamento'] },
  { campo: 'motivo', rotulo: 'Motivo do encaminhamento', tipos: ['encaminhamento'], longo: true },
];

export const extrasDo = (tipo: string) =>
  CAMPOS_EXTRAS.filter((c) => c.tipos.some((t) => t === tipo));

/** Linha para preencher à mão quando o campo ficou vazio. */
export const LINHA_EM_BRANCO = '______________________________';

export type ModeloPronto = {
  nome: string;
  /** Uma linha sobre o modelo, na lista e na ficha. */
  sobre: string;
  titulo: string;
  texto: string;
  assinantes: readonly Assinante[];
  /** Finalidade que fica no registro do documento emitido. */
  finalidade: string;
};

export const MODELOS_PRONTOS: Record<TipoPronto, ModeloPronto> = {
  contrato: {
    nome: 'Contrato terapêutico',
    sobre: 'Honorários, faltas, sigilo, LGPD e atendimento online',
    titulo: 'Contrato de prestação de serviços psicológicos',
    finalidade: 'Combinar as regras do atendimento',
    assinantes: ['paciente'],
    texto: `De um lado, {profissional}, psicóloga(o), CRP {crp}, e, de outro, {paciente_e_cpf} combinam as condições do acompanhamento psicológico descritas abaixo.

1. Atendimento. As sessões são semanais, salvo outro combinado, com duração de 50 minutos, em dia e horário acertados entre as partes. O acompanhamento pode ser presencial ou online.

2. Honorários. O valor de cada sessão é {valor_sessao}, pago até o dia combinado. O valor pode ser revisto uma vez por ano, com aviso de 30 dias. O recibo é emitido a cada pagamento.

3. Faltas. Faltas avisadas com pelo menos 24 horas de antecedência não são cobradas e a sessão pode ser remarcada. Faltas sem aviso, ou avisadas com menos de 24 horas, são cobradas. Faltas justificadas por motivo de saúde ou emergência, com comprovação, não são cobradas.

4. Remarcação. A sessão pode ser remarcada uma vez, conforme a agenda disponível na mesma semana. Atrasos não estendem o horário da sessão.

5. Sigilo. Tudo o que é dito nas sessões é sigiloso, conforme o Código de Ética Profissional do Psicólogo. O sigilo só pode ser quebrado nas situações previstas no Código: risco à vida ou à integridade do paciente ou de outras pessoas, e determinações legais. Mesmo nesses casos, só é revelado o estritamente necessário.

6. Dados pessoais (LGPD). Os dados do paciente e os registros das sessões são guardados de forma cifrada, usados apenas para o atendimento e mantidos pelo prazo mínimo de 5 anos exigido pelo Conselho Federal de Psicologia. O paciente pode pedir acesso aos seus dados e informações sobre o tratamento deles, nos termos da Lei nº 13.709/2018.

7. Atendimento online. Nas sessões online, o paciente se compromete a estar em local reservado, com boa conexão e sem outras pessoas ouvindo. Se a conexão cair, a psicóloga tenta retomar a chamada; o tempo perdido não é cobrado à parte.

8. Gravação e transcrição. As sessões não são gravadas por nenhuma das partes. A transcrição automática do que é falado só é usada com o consentimento específico e por escrito do paciente; o áudio não é guardado, só o texto, no prontuário.

9. Encerramento. Qualquer das partes pode encerrar o acompanhamento a qualquer momento, de preferência em uma sessão de fechamento.

Por estarem de acordo, as partes assinam este contrato.`,
  },
  consentimento_online: {
    nome: 'Termo de consentimento para atendimento online',
    sobre: 'Para quem vai ser atendido por vídeo',
    titulo: 'Termo de consentimento para atendimento psicológico online',
    finalidade: 'Consentimento para atendimento online',
    assinantes: ['paciente'],
    texto: `Eu, {paciente_e_cpf}, declaro que fui informado(a) por {profissional}, psicóloga(o), CRP {crp}, sobre como funciona o atendimento psicológico online e concordo em ser atendido(a) dessa forma.

Fui informado(a) de que:
- o atendimento online segue as mesmas regras éticas e de sigilo do atendimento presencial;
- devo estar em local reservado, com boa conexão e sem outras pessoas ouvindo a sessão;
- nenhuma das partes grava a sessão;
- se a conexão cair, a sessão é retomada assim que possível, ou remarcada;
- em situação de crise ou emergência, o atendimento online pode não ser suficiente, e posso ser orientado(a) a procurar um serviço presencial;
- posso desistir do atendimento online a qualquer momento e passar ao presencial, quando houver.

Contato de emergência informado: {contato_emergencia}.`,
  },
  consentimento_menor: {
    nome: 'Consentimento do responsável para menor',
    sobre: 'Autorização para atender criança ou adolescente',
    titulo: 'Termo de consentimento do responsável legal',
    finalidade: 'Autorização do responsável para o atendimento',
    assinantes: ['responsavel'],
    texto: `Eu, {responsavel}, CPF {cpf_responsavel}, responsável legal por {paciente}, nascido(a) em {nascimento_paciente}, autorizo o acompanhamento psicológico com {profissional}, psicóloga(o), CRP {crp}, conforme o artigo 8º do Código de Ética Profissional do Psicólogo.

Fui informado(a) de que:
- o que a criança ou o adolescente diz nas sessões é sigiloso; ao responsável são passadas apenas as informações necessárias para promover medidas em seu benefício;
- o sigilo pode ser quebrado em caso de risco à vida ou à integridade da criança ou do adolescente, como prevê o Código de Ética e o Estatuto da Criança e do Adolescente;
- posso conversar com a psicóloga sobre o andamento do acompanhamento em encontros combinados;
- posso retirar esta autorização a qualquer momento.`,
  },
  consentimento_transcricao: {
    nome: 'Consentimento para transcrição da sessão',
    sobre: 'Autorização para transcrever a fala no prontuário',
    titulo: 'Termo de consentimento para transcrição das sessões',
    finalidade: 'Consentimento para transcrição',
    assinantes: ['paciente'],
    texto: `Eu, {paciente_e_cpf}, autorizo {profissional}, psicóloga(o), CRP {crp}, a usar a transcrição automática do que é falado nas sessões, para apoiar o registro do atendimento.

Fui informado(a) de que:
- a transcrição é feita no próprio aparelho da psicóloga, sem enviar o áudio para a internet;
- o áudio não é gravado nem guardado; só o texto fica no prontuário, que é sigiloso e guardado de forma cifrada;
- a psicóloga avisa no início de cada sessão quando a transcrição estiver ligada;
- posso pedir para desligar a transcrição a qualquer momento, e retirar esta autorização quando quiser, sem prejuízo do atendimento.`,
  },
  encaminhamento: {
    nome: 'Carta de encaminhamento',
    sobre: 'Para um profissional da sua rede',
    titulo: 'Encaminhamento',
    finalidade: 'Encaminhamento',
    assinantes: [],
    texto: `Ao(À) {destino}
{destino_categoria}
{destino_contato}

Encaminho {paciente}, em acompanhamento psicológico comigo, para avaliação e acompanhamento.

Motivo: {motivo}

Coloco-me à disposição para trocar informações sobre o caso, com a autorização do paciente e respeitando o sigilo profissional.`,
  },
};
