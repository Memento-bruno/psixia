// Configurações › Identidade da clínica (Fase 5): a cor da clínica, tirada do logo ou escolhida, vale no
// app inteiro (claro e escuro) e nos documentos. O app antigo só tinha claro/escuro (mapa §10).
import {
  COR_PADRAO,
  corPredominante,
  hojeLocal,
  type PaletaClinica,
  paletaClinica,
} from '@psixia/core';
import { aplicarCorClinica, Botao, Info } from '@psixia/ui';
import { Check, FileText, Pipette, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { carregarModulo } from '../app/carregarModulo';
import { pedir } from '../banco/cliente';
import type { Imagem } from '../banco/profissional';
import { corDocumento, entregar } from '../documentos/emitir';
import { recibo } from '../documentos/textos';
import { CabecalhoInterno, Carregando, CorpoTela, SECAO } from './comum';
import { EscolherImagem } from './Profissional';

// Cada sugestão já passa na conta de contraste sobre os fundos da paleta nova (22/12): Verde,
// Lilás e Terracota ficaram um tom mais escuros, para o app não avisar "clara demais" numa cor
// que ele mesmo sugeriu.
const SUGESTOES: { nome: string; cor: string }[] = [
  { nome: 'Cores do Psixia', cor: COR_PADRAO },
  { nome: 'Midnight Navy', cor: '#002941' },
  { nome: 'Azul-petróleo', cor: '#0e6b7c' },
  { nome: 'Verde-água', cor: '#0f766e' },
  { nome: 'Verde', cor: '#2b7a2f' },
  { nome: 'Roxo', cor: '#6d28d9' },
  { nome: 'Lilás', cor: '#8e4bc1' },
  { nome: 'Rosa', cor: '#be185d' },
  { nome: 'Vinho', cor: '#8f1d3a' },
  { nome: 'Terracota', cor: '#bf400c' },
  { nome: 'Grafite', cor: '#374151' },
];

/** A cor que mais marca o logo, lida num quadradinho de 64 px (rápido mesmo no celular). */
async function corDoLogo(logo: Imagem): Promise<string | null> {
  const bitmap = await createImageBitmap(new Blob([logo.bytes as BlobPart], { type: logo.mime }));
  const lado = 64;
  const canvas = new OffscreenCanvas(lado, lado);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, lado, lado);
  bitmap.close();
  return corPredominante(ctx.getImageData(0, 0, lado, lado).data);
}

/** Um pedacinho do app pintado com a paleta, para ver antes como fica no claro e no escuro. */
function Amostra({ paleta, tema }: { paleta: PaletaClinica; tema: 'claro' | 'escuro' }) {
  const t = paleta[tema];
  const fundo = tema === 'claro' ? '#ffffff' : '#121a21';
  const superficie = tema === 'claro' ? '#e6eef3' : '#1a2630';
  const texto = tema === 'claro' ? '#0b0b0b' : '#f3f6f8';
  const suave = tema === 'claro' ? '#33434d' : '#b4c0c8';
  return (
    <div
      className="flex min-w-0 flex-1 flex-col gap-2 rounded-ui border border-borda p-3"
      style={{ background: fundo, color: texto }}
    >
      <span className="text-xs" style={{ color: suave }}>
        Tema {tema}
      </span>
      <span className="text-sm font-semibold" style={{ color: t.primaria }}>
        Pacientes
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex h-8 items-center rounded-ui px-3 text-xs font-semibold"
          style={{ background: t.primaria, color: t.sobrePrimaria }}
        >
          Nova sessão
        </span>
        <span
          className="inline-flex h-8 items-center rounded-ui px-3 text-xs"
          style={{ background: superficie, color: texto }}
        >
          Cancelar
        </span>
      </div>
      <svg viewBox="0 0 80 24" className="h-6 w-20" aria-hidden>
        {[8, 14, 10, 18, 22, 16].map((h, i) => (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: barras fixas de exemplo
            key={i}
            x={i * 13}
            y={24 - h}
            width={9}
            height={h}
            rx={2}
            fill={t.primaria}
          />
        ))}
      </svg>
    </div>
  );
}

export function TelaIdentidade() {
  const [cor, setCor] = useState<string | null>();
  const [logo, setLogo] = useState<Imagem | null>();
  const [doLogo, setDoLogo] = useState<string | null>();
  const [aviso, setAviso] = useState<string>();
  const [gerando, setGerando] = useState(false);

  useEffect(() => {
    pedir('obterIdentidade', {}).then((i) => setCor(i.cor));
    pedir('obterImagens', {}).then((imgs) => setLogo(imgs.logo ?? null));
  }, []);

  useEffect(() => {
    if (!logo) return setDoLogo(null);
    corDoLogo(logo).then(setDoLogo, () => setDoLogo(null));
  }, [logo]);

  if (cor === undefined) return <Carregando />;
  const escolhida = cor ?? COR_PADRAO;
  const paleta = paletaClinica(escolhida);

  async function escolher(nova: string | null) {
    setAviso(undefined);
    const normal = nova && nova.toLowerCase() !== COR_PADRAO ? nova.toLowerCase() : null;
    await pedir('salvarIdentidade', { cor: normal });
    setCor(normal);
    aplicarCorClinica(normal ? paletaClinica(normal) : null);
  }

  async function verRecibo() {
    setGerando(true);
    setAviso(undefined);
    try {
      const pro = await pedir('obterProfissional', {});
      const hoje = hojeLocal();
      const dados = {
        ...recibo(
          {
            nome: pro?.nome || 'Seu nome',
            crp: pro?.crp || '00/000000',
            cpf: pro?.cpf ?? null,
            cidade: pro?.cidade ?? null,
            uf: pro?.uf ?? null,
            cnpj: pro?.cnpj ?? null,
            telefone: pro?.telefone ?? null,
            email: pro?.email ?? null,
            logradouro: pro?.logradouro ?? null,
            numero: pro?.numero ?? null,
            cep: pro?.cep ?? null,
          },
          { nome: 'Paciente de Exemplo', cpf: null },
          [{ data: hoje, hora_inicio: '14:00', duracao_min: 50, valor_centavos: 15000 }],
          hoje,
        ),
        titulo: 'Recibo (exemplo)',
        ...(await corDocumento()),
      };
      const [{ gerarPdf }, imagens] = await Promise.all([
        carregarModulo(() => import('../documentos/pdf')),
        pedir('obterImagens', {}),
      ]);
      const pdf = await gerarPdf(dados, imagens);
      await entregar(
        new File([pdf as BlobPart], 'Recibo de exemplo.pdf', { type: 'application/pdf' }),
      );
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setGerando(false);
    }
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Identidade da clínica"
        info="Logo e cor saem nos documentos e no app. O recibo de exemplo usa um paciente inventado e não fica registrado. Documentos já emitidos continuam com a cor de quando foram feitos."
      />
      <CorpoTela colunas>
        <section className={SECAO}>
          <EscolherImagem tipo="logo" rotulo="Logo" aoMudar={setLogo} />
        </section>

        <section className={SECAO}>
          <div className="flex items-center gap-1.5">
            <h2 className="m-0 text-sm font-semibold">Cor da clínica</h2>
            <Info rotulo="Sobre a cor da clínica">
              Vale nos botões, nos gráficos e nos documentos, no computador e no celular.
            </Info>
          </div>
          {doLogo && (
            <Botao className="w-fit" onClick={() => void escolher(doLogo)}>
              <Pipette size={16} aria-hidden />
              Usar a cor do logo
              <span
                aria-hidden
                className="size-4 rounded-full border border-borda"
                style={{ background: doLogo }}
              />
            </Botao>
          )}
          <div role="radiogroup" aria-label="Cores sugeridas" className="flex flex-wrap gap-2">
            {SUGESTOES.map((s) => {
              const marcada = escolhida === s.cor;
              return (
                // biome-ignore lint/a11y/useSemanticElements: amostra de cor clicável, com estado marcado
                <button
                  key={s.cor}
                  type="button"
                  role="radio"
                  aria-checked={marcada}
                  aria-label={s.nome}
                  title={s.nome}
                  onClick={() => void escolher(s.cor)}
                  className="flex size-11 items-center justify-center rounded-full border-2"
                  style={{
                    background: s.cor,
                    borderColor: marcada ? 'var(--texto)' : 'transparent',
                  }}
                >
                  {marcada && <Check size={18} color="#ffffff" aria-hidden />}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-3 text-sm font-medium">
            Outra cor
            <input
              type="color"
              value={escolhida}
              onChange={(e) => void escolher(e.target.value)}
              className="h-10 w-16 cursor-pointer rounded-ui border border-borda bg-superficie"
            />
            <span className="font-mono text-xs text-texto-suave">{escolhida}</span>
          </label>
          {paleta && (
            <>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Amostra paleta={paleta} tema="claro" />
                <Amostra paleta={paleta} tema="escuro" />
              </div>
              {paleta.ajustada && (
                <p className="m-0 text-xs text-texto-suave" role="status">
                  Essa cor é clara demais para ler em cima do branco, então o app usa um tom um
                  pouco mais escuro dela ({paleta.claro.primaria}). No modo escuro usa um tom mais
                  claro.
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao onClick={() => void verRecibo()} disabled={gerando}>
              <FileText size={16} aria-hidden />
              {gerando ? 'Gerando…' : 'Ver um recibo de exemplo'}
            </Botao>
            {cor && (
              <Botao variante="fantasma" onClick={() => void escolher(null)}>
                <RotateCcw size={16} aria-hidden />
                Voltar à cor do Psixia
              </Botao>
            )}
          </div>
          {aviso && (
            <p className="m-0 text-sm text-perigo" role="alert">
              {aviso}
            </p>
          )}
        </section>
      </CorpoTela>
    </>
  );
}
