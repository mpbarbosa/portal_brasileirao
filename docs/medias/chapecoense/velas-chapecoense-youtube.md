# YouTube — velas da Chapecoense

Texto que acompanha [`velas-chapecoense.mp4`](velas-chapecoense.mp4)
(1920×1080, 60fps, 28s).

- **Título:** até 100 caracteres. Os títulos abaixo trazem a contagem medida.
- **Descrição:** até 5.000 caracteres, mas só as duas primeiras linhas aparecem
  antes do "mostrar mais" — a abertura precisa se sustentar sozinha.
- **Tags:** até 500 caracteres somados, medidos com as vírgulas e os espaços
  exatamente como estão no bloco.
- **Sem capítulos:** o YouTube exige pelo menos três, o primeiro em 00:00 e cada
  um com 10s. Um vídeo de 28s não comporta.
- **Com capa:** `velas-chapecoense-miniatura.png`, 1280×720, o quadro do fecho da
  própria cena — a regra que o `scripts/manim/README.md` registra para as velas.

> **Os números aqui saem de `scripts/manim/velas-chapecoense.json`, rodada 38,
> snapshot de 2027-01-01** — 20º com 25 pts, 5V 10E 23D, e a oscilação entre
> o 1º e o 20º, que é a faixa que o painel do vídeo imprime. Eles **envelhecem**: um `sync-seed-data` seguido de uma
> reexportação move o vídeo, e este arquivo não é regerado por nada. Reconferir
> antes de publicar, contra o JSON e não contra esta página.
>
> Os mesmos números estão **no quadro do fecho do próprio mp4**, no painel de
> resumo, que é de onde a capa sai — então uma divergência entre este texto e a
> imagem que o acompanha é visível a olho nu.
>
> **A oscilação do painel é INTRA-rodada e não a faixa de fechamento**, e as
> duas diferem para 15 dos 20 clubes. O painel conta as posições ocupadas
> enquanto a rodada era jogada — o pavio —, então ele é sempre igual ou mais
> largo que o intervalo entre o melhor e o pior FECHAMENTO. Este clube fecha
> entre o 2º e o 20º e o painel diz 1º e 20º.
>
> **O saldo e o aproveitamento vêm do `computeStandings`**, a mesma função que
> monta a tabela do site, e não somados à mão a partir do JSON.
>
> **As réguas tracejadas saem do `events` do mesmo JSON**, pelo
> `eventMarks` que o Painel do site já desenha — a demissão de Gilmar Dal Pozzo depois da 9ª rodada; a demissão de Fábio Matias depois da 17ª rodada; a paralisação para a Copa do Mundo depois da 18ª rodada. Elas também
> envelhecem: um acontecimento acrescentado ao `src/data/events.ts` aparece na
> próxima reexportação, e a descrição abaixo nomeia as três.

---

## Título

Recomendado (67 caracteres):

```
Chapecoense: 22 jogos sem vencer e 23 derrotas, a campanha em velas
```

Os números duros, os dois maiores da divisão — e **data o recorte**, que é a única defesa contra
alguém assistir daqui a três meses e achar que os números estão errados.

| | título | caracteres | ângulo |
|---|---|---|---|
| 2 | `A campanha da Chapecoense rodada a rodada \| Brasileirão 2026 em candlestick` | 75 | genérico e buscável |
| 3 | `Chapecoense: 25 pontos em 38 jogos, 5V 10E 23D e saldo -37` | 58 | o número duro |

**Os apelidos não estão em nenhum deles, e estão nas tags**: é como o torcedor
busca, e não é como o clube aparece no vídeo nem na tabela.

## Descrição

```
A campanha da Chapecoense rodada a rodada, desenhada como vela: o corpo vai da posição em que o clube ABRIU a rodada até onde ele FECHOU, e o pavio cobre a melhor e a pior posição que ele ocupou enquanto a rodada era jogada. Embaixo, no mesmo eixo, os pontos acumulados — a barra é o total e a tampa clara é o que a rodada acrescentou.

Dados até 01/01/2027 (38ª rodada, campeonato encerrado):
• Chapecoense — 20º, 25 pts em 38 jogos
• 5V · 10E · 23D — 37 gols pró, 74 contra, saldo -37
• 22% de aproveitamento · oscilou entre o 1º e o 20º

A maior queda da temporada, conferida contra os vinte clubes: a Chapecoense fecha a 1ª rodada em 2º e a 38ª em 20º — 18 posições. A ressalva honesta é que esse 2º está nas duas primeiras rodadas, onde quase todos ainda estão empatados. Descontadas elas, a campanha ainda fecha entre o 8º e o 20º.

O que não precisa de ressalva são as 23 derrotas em 38 jogos, o maior número da Série A — o segundo é o do Clube do Remo, com 20 —, e os 22 jogos seguidos sem vencer, da 2ª à 23ª rodada, também a maior sequência da divisão. O clube fecha em 20º da 12ª rodada até o fim, 27 seguidas.

E o desenho termina melhor do que passou: nas duas últimas rodadas, um 3x0 em casa sobre o Palmeiras, vice-campeão, e um 0x0 fora com o Flamengo, campeão.

As réguas tracejadas que cruzam o desenho são acontecimentos de fora de campo, e cada uma cai na FRONTEIRA entre duas rodadas em vez de sobre uma: a demissão de Gilmar Dal Pozzo depois da 9ª rodada, a demissão de Fábio Matias depois da 17ª rodada, e a paralisação para a Copa do Mundo depois da 18ª rodada. Quando a primeira aparece, o clube vinha de fechar a 9ª em 18º com 7 pts.

O eixo mostra a divisão inteira, 1º no topo e 20º embaixo, com as faixas do G4 e do Z4 ao fundo — é isso que permite comparar este vídeo com o de qualquer outro clube.

Nenhum número foi digitado à mão. A animação lê a mesma função que calcula as velas no Portal Brasileirão, então um valor errado aqui estaria errado no site também.

🔗 Portal Brasileirão (ao vivo): https://brasileirao.mpbarbosa.com
💻 Código aberto, incluindo a cena em Manim: https://github.com/mpbarbosa/portal_brasileirao

Feito com Manim (Python) · 1920×1080 60fps · app em React 19 + TypeScript + Express, publicado na AWS.

#Brasileirao #SerieA #Chapecoense #Manim #DataViz #Futebol #Python #Candlestick
```

As duas primeiras linhas — o que aparece antes do "mostrar mais" — são a
abertura e a linha em branco seguinte, então a frase de abertura precisa
carregar o vídeo sozinha.

### Versão curta

Para Short, ou onde a descrição longa não couber.

```
A campanha da Chapecoense em velas: o corpo vai da posição de abertura à de fechamento da rodada, o pavio mostra até onde o clube subiu e desceu dentro dela, e a barra de baixo são os pontos. As réguas tracejadas marcam as saídas de Gilmar Dal Pozzo e Fábio Matias, e a parada para a Copa. Fechou a 1ª rodada em 2º e as últimas 27 em 20º. Dados até a 38ª: 25 pts, 5V 10E 23D, saldo -37.

Animação em Manim, dados do Portal Brasileirão: https://brasileirao.mpbarbosa.com
Código: https://github.com/mpbarbosa/portal_brasileirao

#Brasileirao #Chapecoense #DataViz #Manim
```

## Tags

Medido sobre o bloco como está — separado por `, `, que é o que se cola.
334 caracteres, 23 tags.

```
brasileirão, brasileirao 2026, campeonato brasileiro, série a, serie a, chapecoense, chape, verdão do oeste, verdao do oeste, acf, campanha da chapecoense, campanha rodada a rodada, candlestick, gráfico de velas, futebol brasileiro, visualização de dados, dataviz, manim, python, portal brasileirão, rodada 38, dal pozzo, fábio matias
```

`dal pozzo` e `fábio matias` entram porque o vídeo agora **marca** essa saída, e é assim que o torcedor
busca esse recorte da temporada. O vocabulário da marca — "acontecimento",
"régua" — fica de fora: descreve o desenho e não o assunto.
