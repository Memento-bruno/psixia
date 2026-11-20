// Configurações › Rede de encaminhamento (grupo C, 06/11/2026): os profissionais e serviços para
// onde a psicóloga encaminha (psiquiatra, CAPS…). A carta de encaminhamento, na ficha do paciente,
// já sai com o nome, a especialidade e o contato de quem ela escolher aqui.
import { Botao, CampoArea, CampoEscolha, CampoTexto, estiloBotao } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { Archive, ChevronRight, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ContatoRede, DadosContatoRede } from '../banco/rede';
import { CATEGORIAS_REDE, type CategoriaRede } from '../documentos/rede';
import { CabecalhoInterno, Carregando, CorpoTela, LISTA_CARTAO, SECAO, Vazio } from './comum';

export function TelaRede() {
  const [contatos, setContatos] = useState<ContatoRede[]>();
  useEffect(() => {
    pedir('listarRede', {}).then(setContatos);
  }, []);
  if (!contatos) return <Carregando />;
  const linha =
    'flex min-h-11 items-center gap-3 border-b border-borda px-4 py-3 text-texto no-underline hover:bg-superficie';
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Rede de encaminhamento"
        info="Psiquiatras, CAPS e outros profissionais para onde você encaminha. Na ficha do paciente, a carta de encaminhamento já sai com o nome e o contato de quem você escolher. Aqui não fica nada de paciente."
        acao={
          <Link
            to="/configuracoes/rede/$id"
            params={{ id: 'novo' }}
            className={estiloBotao({ variante: 'primaria' })}
          >
            <UserPlus size={16} aria-hidden />
            Novo contato
          </Link>
        }
      />
      <CorpoTela>
        {contatos.length === 0 ? (
          <Vazio>
            Nenhum contato ainda. Cadastre os profissionais e serviços para onde você costuma
            encaminhar.
          </Vazio>
        ) : (
          <ul aria-label="Contatos da rede" className={LISTA_CARTAO}>
            {contatos.map((c) => (
              <li key={c.id}>
                <Link to="/configuracoes/rede/$id" params={{ id: c.id }} className={linha}>
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <span className="text-sm font-semibold">{c.nome}</span>
                    <span className="truncate text-xs text-texto-suave">
                      {[CATEGORIAS_REDE[c.categoria], c.servico, c.telefone]
                        .filter(Boolean)
                        .join(' · ')}
                      {c.arquivado ? ' · arquivado' : ''}
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden className="shrink-0 text-texto-fraco" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CorpoTela>
    </>
  );
}

const VAZIO: DadosContatoRede = {
  nome: '',
  categoria: 'psiquiatra',
  registro: null,
  servico: null,
  telefone: null,
  email: null,
  endereco: null,
  observacoes: null,
};

export function TelaEditarContatoRede({ id }: { id: string }) {
  const navegar = useNavigate();
  const novo = id === 'novo';
  const [contato, setContato] = useState<ContatoRede | null>();
  const [d, setD] = useState<DadosContatoRede>(VAZIO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    if (novo) {
      setContato(null);
      return;
    }
    pedir('obterContatoRede', { id }).then((c) => {
      setContato(c);
      if (c) {
        const { id: _, arquivado: __, ...dados } = c;
        setD(dados);
      }
    });
  }, [id, novo]);

  if (contato === undefined) return <Carregando />;
  const mudar = (campo: keyof DadosContatoRede) => (valor: string) =>
    setD((atual) => ({ ...atual, [campo]: valor }));
  const texto = (campo: keyof DadosContatoRede) => ({
    value: d[campo] ?? '',
    onChange: (e: { target: { value: string } }) => mudar(campo)(e.target.value),
    ...(erros[campo] ? { erro: erros[campo] } : {}),
  });

  async function salvar() {
    setGravando(true);
    setErros({});
    try {
      await pedir('salvarContatoRede', { dados: d, ...(novo ? {} : { id }) });
      await navegar({ to: '/configuracoes/rede' });
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'invalido') setErros(e.campos);
      else throw e;
    } finally {
      setGravando(false);
    }
  }

  async function arquivar() {
    if (!contato) return;
    await pedir('arquivarContatoRede', { id, arquivar: !contato.arquivado });
    await navegar({ to: '/configuracoes/rede' });
  }

  async function excluir() {
    if (!window.confirm(`Excluir ${contato?.nome ?? 'este contato'} da rede?`)) return;
    await pedir('excluirContatoRede', { id });
    await navegar({ to: '/configuracoes/rede' });
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Rede de encaminhamento', link: { to: '/configuracoes/rede' } }}
        titulo={novo ? 'Novo contato' : (contato?.nome ?? 'Contato')}
      />
      <CorpoTela colunas>
        <div className={SECAO}>
          <CampoTexto
            rotulo="Nome"
            placeholder="Ex.: Dra. Ana Exemplo, CAPS II Centro"
            {...texto('nome')}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoEscolha
              rotulo="Categoria"
              value={d.categoria}
              onChange={(e) => mudar('categoria')(e.target.value as CategoriaRede)}
              opcoes={Object.entries(CATEGORIAS_REDE).map(([valor, rotulo]) => ({ valor, rotulo }))}
              {...(erros.categoria ? { erro: erros.categoria } : {})}
            />
            <CampoTexto
              rotulo="Registro profissional"
              placeholder="Ex.: CRM 000000"
              {...texto('registro')}
            />
          </div>
          <CampoTexto
            rotulo="Clínica, serviço ou instituição"
            ajuda="Sai na carta de encaminhamento, junto da especialidade."
            {...texto('servico')}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoTexto rotulo="Telefone" inputMode="tel" {...texto('telefone')} />
            <CampoTexto rotulo="E-mail" type="email" inputMode="email" {...texto('email')} />
          </div>
          <CampoTexto rotulo="Endereço" {...texto('endereco')} />
          <CampoArea
            rotulo="Observações"
            ajuda="Só para você: atende convênio, dias de atendimento, como agendar. Não sai na carta."
            {...texto('observacoes')}
          />
          <div className="flex flex-wrap gap-2">
            <Botao variante="primaria" onClick={() => void salvar()} disabled={gravando}>
              Salvar contato
            </Botao>
            {contato && (
              <>
                <Botao variante="fantasma" onClick={() => void arquivar()}>
                  <Archive size={16} aria-hidden />
                  {contato.arquivado ? 'Desarquivar' : 'Arquivar'}
                </Botao>
                <Botao variante="apagar" onClick={() => void excluir()}>
                  <Trash2 size={16} aria-hidden />
                  Excluir
                </Botao>
              </>
            )}
          </div>
        </div>
      </CorpoTela>
    </>
  );
}
