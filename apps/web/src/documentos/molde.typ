// Molde do recibo e da declaração (Typst). Mantém o desenho da versão antiga: A4, borda
// arredondada, logo no canto, título, texto corrido, assinatura, nome, CRP e local e data.
// Os dados chegam por sys.inputs.dados (JSON), nunca colados no código do molde.

#let d = json(bytes(sys.inputs.dados))
#let cor = rgb(d.at("cor", default: "#2549b8"))
#let tem-logo = sys.inputs.at("logo", default: "") != ""
#let tem-assinatura = sys.inputs.at("assinatura", default: "") != ""

#set document(title: d.titulo, author: d.profissional.nome)
#set page(
  paper: "a4",
  margin: (x: 2.8cm, top: 2.6cm, bottom: 2.6cm),
  background: place(
    top + left,
    dx: 2cm,
    dy: 2cm,
    rect(width: 100% - 4cm, height: 100% - 4cm, radius: 20pt, stroke: 1.2pt + cor),
  ),
  // Documento de mais de uma folha (contrato, termos): rubrica e "página X de Y" no pé de cada uma;
  // a última leva as assinaturas (Res. CFP 06/2019, art. 5º, § 8º).
  footer: context {
    let total = counter(page).final().first()
    let atual = counter(page).get().first()
    if total > 1 {
      set text(size: 8.5pt, fill: rgb("#555a66"))
      if atual < total [Rubrica: #box(width: 3.2cm, line(length: 100%, stroke: 0.5pt))]
      h(1fr)
      [página #atual de #total]
    }
  },
)
#set text(font: "Inter", size: 12pt, lang: "pt", region: "BR")
#set par(justify: true, leading: 0.8em)

#if tem-logo {
  place(top + left, dx: -0.3cm, dy: -0.3cm, image(sys.inputs.logo, height: 60pt))
}

#v(1.6cm)
#align(center, par(justify: false, text(size: 16pt, weight: "bold", fill: cor, hyphenate: false, upper(d.titulo))))
#v(1.6cm)

// Linha em branco no texto = parágrafo novo; quebra simples = linha nova (modelos da psicóloga).
#for (i, paragrafo) in d.texto.split("\n\n").enumerate() {
  if i > 0 { parbreak() }
  paragrafo.split("\n").join(linebreak())
}

#v(1.2cm)
#align(right, d.localData)

// Pix (grupo fiscal, 06/11): o QR estático (sem valor) e a chave, para os próximos pagamentos.
#if d.at("pix", default: none) != none and sys.inputs.at("pix", default: "") != "" {
  v(0.6cm)
  grid(
    columns: (2.8cm, 1fr),
    column-gutter: 0.5cm,
    align: horizon,
    image(sys.inputs.pix, width: 2.8cm),
    text(size: 10pt)[*Pague pelo Pix* \ Chave: #d.pix.chave \ #text(fill: rgb("#555a66"))[Aponte a câmera do app do banco para o código.]],
  )
}

#let assinantes = d.at("assinantes", default: ())
#let da-psicologa = [
  #if tem-assinatura {
    image(sys.inputs.assinatura, width: 160pt, height: 60pt, fit: "contain")
    v(-0.4em)
  } else {
    v(60pt)
  }
  #line(length: 7cm, stroke: 0.8pt)
  #set text(size: 11pt)
  #d.profissional.nome \
  CRP #d.profissional.crp
  #if d.profissional.cpf != none [ \ CPF #d.profissional.cpf ]
  #if d.profissional.at("cnpj", default: none) != none [ \ CNPJ #d.profissional.cnpj ]
]

#v(1fr)
#if assinantes.len() == 0 {
  align(center, da-psicologa)
} else {
  // Contrato e termos: a psicóloga e quem mais assina, lado a lado, sem quebrar de folha.
  block(breakable: false, grid(
    columns: (1fr,) * (assinantes.len() + 1),
    column-gutter: 0.6cm,
    align: center + top,
    da-psicologa,
    ..assinantes.map(a => [
      #v(60pt)
      #if tem-assinatura { v(-0.4em) }
      #line(length: 6.4cm, stroke: 0.8pt)
      #set text(size: 11pt)
      #if a.nome != "" [#a.nome \ ]
      #a.papel
    ]),
  ))
}
#v(1.2cm)
#if d.profissional.at("contato", default: none) != none {
  place(bottom + center, dy: 1.2cm, text(size: 9pt, fill: rgb("#555a66"), d.profissional.contato))
}
