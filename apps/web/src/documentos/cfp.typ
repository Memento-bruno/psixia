// Molde dos documentos da Resolução CFP nº 06/2019 (declaração, atestado, relatórios, laudo,
// parecer). Título no alto, identificação, seções (numeradas nos relatórios, laudo e parecer),
// validade no último parágrafo, local e data e assinatura. Em toda folha: "página X de Y" e, da
// primeira à penúltima, o espaço da rubrica (art. 5º, § 8º); a última leva a assinatura. Os dados
// chegam por sys.inputs.dados (JSON), nunca colados no código; o texto entra como texto.

#let d = json(bytes(sys.inputs.dados))
#let cor = rgb(d.at("cor", default: "#2549b8"))
#let suave = rgb("#555a66")
#let borda = rgb("#d5d9e2")
#let tem-logo = sys.inputs.at("logo", default: "") != ""
#let tem-assinatura = sys.inputs.at("assinatura", default: "") != ""

#set document(title: d.titulo + " · " + d.atendido, author: d.profissional.nome)
#set page(
  paper: "a4",
  margin: (x: 2.5cm, top: 2.3cm, bottom: 2.8cm),
  footer: context {
    let total = counter(page).final().first()
    let atual = counter(page).get().first()
    set text(size: 8.5pt, fill: suave)
    grid(
      columns: (1fr, auto, auto),
      column-gutter: 0.8cm,
      align: (left + bottom, center + bottom, right + bottom),
      [#d.titulo · #d.atendido],
      if atual < total [Rubrica: #box(width: 3.4cm, line(length: 100%, stroke: 0.5pt))],
      [página #atual de #total],
    )
    if d.profissional.at("contato", default: none) != none {
      align(center, text(size: 7.5pt, d.profissional.contato))
    }
  },
)
#set text(font: "Inter", size: 11pt, lang: "pt", region: "BR")
#set par(justify: true, leading: 0.75em, spacing: 1.1em)

// Texto vindo do banco: cada parágrafo (linha em branco) vira parágrafo; quebra simples, linha.
#let paragrafos(t) = {
  for (i, p) in t.split("\n\n").enumerate() {
    if i > 0 { parbreak() }
    p.split("\n").map(l => [#l]).join(linebreak())
  }
}

#if tem-logo {
  place(top + left, dx: -0.2cm, dy: -0.6cm, image(sys.inputs.logo, height: 46pt))
}
#v(0.9cm)
#align(center, text(size: 15pt, weight: "bold", fill: cor, hyphenate: false, upper(d.titulo)))
#v(0.7cm)

#let titulo-secao(n, t) = block(above: 0.9cm, below: 0.35cm, {
  text(size: 11.5pt, weight: "bold", fill: cor, if d.numerado [#n. #t] else [#t])
  v(-0.25cm)
  line(length: 100%, stroke: 0.5pt + borda)
})

// Identificação: rótulo e valor, um por linha.
#if d.numerado { titulo-secao(1, "Identificação") }
#grid(
  columns: (auto, 1fr),
  column-gutter: 0.5cm,
  row-gutter: 0.55em,
  ..d.identificacao.map(i => (text(weight: "bold", i.rotulo + ":"), paragrafos(i.valor))).flatten(),
)

#for (i, s) in d.secoes.enumerate() {
  if d.numerado {
    titulo-secao(i + 2, s.titulo)
  } else {
    v(0.5cm)
  }
  // Atestado: um só parágrafo, sem quebras (art. 10, § 5º).
  if d.corrido { s.texto.split("\n").join(" ") } else { paragrafos(s.texto) }
}

#v(0.6cm)
#d.validade
#if d.nota != none {
  par(text(size: 9.5pt, fill: suave, d.nota))
}

#let assinatura-psicologa = [
  #if tem-assinatura {
    image(sys.inputs.assinatura, width: 140pt, height: 52pt, fit: "contain")
    v(-0.4em)
  } else {
    v(48pt)
  }
  #line(length: 6.5cm, stroke: 0.8pt)
  #set text(size: 10pt)
  #d.profissional.nome \
  Psicóloga(o) · CRP #d.profissional.crp
]

#v(0.9cm)
#block(width: 100%, breakable: false, {
  align(right, d.localData)
  v(0.6cm)
  let autores = d.autores
  if autores.len() == 0 {
    align(center, assinatura-psicologa)
  } else {
    grid(
      columns: (1fr, 1fr),
      column-gutter: 0.6cm,
      row-gutter: 0.8cm,
      align: center + top,
      assinatura-psicologa,
      ..autores.map(a => [
        #if tem-assinatura { v(52pt); v(-0.4em) } else { v(48pt) }
        #line(length: 6.5cm, stroke: 0.8pt)
        #set text(size: 10pt)
        #a.nome \
        #a.categoria#if a.registro != "" [ · #a.registro]
      ]),
    )
  }
})
