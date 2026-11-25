import { describe, expect, it } from 'vitest';
import {
  codigoIframe,
  codigoScript,
  EMBED_PADRAO,
  enderecoDoQuadro,
  parametrosEmbed,
} from './embutirAgenda';

describe('incorporar a agenda', () => {
  it('sem mudanças, o código é o curto de sempre', () => {
    expect(parametrosEmbed(EMBED_PADRAO)).toEqual([]);
    expect(codigoScript('ana-souza', EMBED_PADRAO)).toMatch(
      /^<div data-psixia-agenda="ana-souza"><\/div>\n<script async src="https:\/\/[^"]+\/_\/embutir\.js"><\/script>$/,
    );
    expect(enderecoDoQuadro('ana-souza', EMBED_PADRAO)).not.toContain('?');
  });

  it('só vão os parâmetros que mudaram, nos dois códigos', () => {
    const o = {
      ...EMBED_PADRAO,
      tema: 'escuro' as const,
      cor: 'AA3377',
      raio: 4,
      fonte: 'serifa' as const,
      login: false,
    };
    expect(parametrosEmbed(o)).toEqual([
      ['tema', 'escuro'],
      ['cor', 'aa3377'],
      ['raio', '4'],
      ['fonte', 'serifa'],
      ['login', '0'],
    ]);
    expect(codigoScript('ana-souza/abcd1234', o)).toContain(
      'data-psixia-agenda="ana-souza/abcd1234" data-tema="escuro" data-cor="aa3377" data-raio="4" data-fonte="serifa" data-login="0">',
    );
    expect(codigoIframe('ana-souza', o)).toContain(
      '?tema=escuro&cor=aa3377&raio=4&fonte=serifa&login=0"',
    );
  });

  it('cor inválida e raio fora da faixa não saem', () => {
    expect(parametrosEmbed({ ...EMBED_PADRAO, cor: 'zzz' })).toEqual([]);
    expect(parametrosEmbed({ ...EMBED_PADRAO, raio: 99 })).toEqual([['raio', '32']]);
  });
});
