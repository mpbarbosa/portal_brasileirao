# YouTube — velas do Athletico-PR

Texto que acompanha [`velas-athletico-pr.mp4`](velas-athletico-pr.mp4)
(1920×1080, 60fps, 28s).

- **Título:** até 100 caracteres. Os títulos abaixo trazem a contagem medida.
- **Descrição:** até 5.000 caracteres, mas só as duas primeiras linhas aparecem
  antes do "mostrar mais" — a abertura precisa se sustentar sozinha.
- **Tags:** até 500 caracteres somados, medidos com as vírgulas e os espaços
  exatamente como estão no bloco.
- **Sem capítulos:** o YouTube exige pelo menos três, o primeiro em 00:00 e cada
  um com 10s. Um vídeo de 28s não comporta.
- **Com capa:** `velas-athletico-pr-miniatura.png`, 1280×720, o quadro do fecho da
  própria cena — a regra que o `scripts/manim/README.md` registra para as velas.
- **Cortes verticais:** `velas-athletico-pr-45.mp4` (1080×1350, feed do Instagram) e `velas-athletico-pr-916.mp4` (1080×1920, Reels e YouTube Short).

> **Os números aqui saem de `scripts/manim/velas-athletico-pr.json`, rodada 38,
> snapshot de 2027-01-01** — 6º com 58 pts, 16V 10E 12D, e a oscilação entre
> o 2º e o 13º, que é a faixa que o painel do vídeo imprime. Eles **envelhecem**: um `sync-seed-data` seguido de uma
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
> entre o 3º e o 12º e o painel diz 2º e 13º.
>
> **O saldo e o aproveitamento vêm do `computeStandings`**, a mesma função que
> monta a tabela do site, e não somados à mão a partir do JSON.
>
> **A régua tracejada sai do `events` do mesmo JSON**, pelo
> `eventMarks` que o Painel do site já desenha — a paralisação para a Copa do Mundo depois da 18ª rodada. Ela também
> envelhece: um acontecimento acrescentado ao `src/data/events.ts` aparece na
> próxima reexportação, e a descrição abaixo a nomeia.

---

## Título

Recomendado (75 caracteres):

```
Athletico-PR em velas: do 3º na 31ª rodada ao 6º no fim do Brasileirão 2026
```

A queda do fim, que é o que a tabela final esconde — e **data o recorte**, que é a única defesa contra
alguém assistir daqui a três meses e achar que os números estão errados.

| | título | caracteres | ângulo |
|---|---|---|---|
| 2 | `A campanha do Athletico-PR rodada a rodada \| Brasileirão 2026 em candlestick` | 76 | genérico e buscável |
| 3 | `Athletico-PR: 58 pontos em 38 jogos, 16V 10E 12D e saldo +6` | 59 | o número duro |

**Os apelidos não estão em nenhum deles, e estão nas tags**: é como o torcedor
busca, e não é como o clube aparece no vídeo nem na tabela.

## Descrição

```
A campanha do Athletico-PR rodada a rodada, desenhada como vela: o corpo vai da posição em que o clube ABRIU a rodada até onde ele FECHOU, e o pavio cobre a melhor e a pior posição que ele ocupou enquanto a rodada era jogada. Embaixo, no mesmo eixo, os pontos acumulados — a barra é o total e a tampa clara é o que a rodada acrescentou.

Dados até 01/01/2027 (38ª rodada, campeonato encerrado):
• Athletico-PR — 6º, 58 pts em 38 jogos
• 16V · 10E · 12D — 57 gols pró, 51 contra, saldo +6
• 51% de aproveitamento · oscilou entre o 2º e o 13º

O Athletico-PR nunca liderou e nunca entrou no Z4: fechou todas as rodadas entre o 3º e o 12º, e 18 das 38 no G4. O painel do vídeo diz 2º e 13º porque conta também as posições ocupadas DENTRO das rodadas — é o pavio, e a diferença entre os dois números é exatamente o que esta cena existe para mostrar.

São 10 rodadas sem perder na maior série, do mesmo tamanho da do Bahia e atrás das 14 de Flamengo e Palmeiras. O fim desfaz parte do caminho: o clube ainda fecha a 31ª em 3º, vence um dos sete jogos seguintes e termina em 6º.

A régua tracejada que cruza o desenho é o acontecimento de fora de campo que tocou os vinte clubes: a paralisação para a Copa do Mundo depois da 18ª rodada. Ela cai na FRONTEIRA entre duas rodadas em vez de sobre uma, porque é isso que ela separa — o que veio antes dela e o que veio depois. Aqui o clube parou em 4º com 30 pts.

O eixo mostra a divisão inteira, 1º no topo e 20º embaixo, com as faixas do G4 e do Z4 ao fundo — é isso que permite comparar este vídeo com o de qualquer outro clube.

Nenhum número foi digitado à mão. A animação lê a mesma função que calcula as velas no Portal Brasileirão, então um valor errado aqui estaria errado no site também.

🔗 Portal Brasileirão (ao vivo): https://brasileirao.mpbarbosa.com
💻 Código aberto, incluindo a cena em Manim: https://github.com/mpbarbosa/portal_brasileirao

Feito com Manim (Python) · 1920×1080 60fps · app em React 19 + TypeScript + Express, publicado na AWS.

#Brasileirao #SerieA #AthleticoPR #Manim #DataViz #Futebol #Python #Candlestick
```

As duas primeiras linhas — o que aparece antes do "mostrar mais" — são a
abertura e a linha em branco seguinte, então a frase de abertura precisa
carregar o vídeo sozinha.

### Versão curta

Para Short, ou onde a descrição longa não couber.

```
A campanha do Athletico-PR em velas: o corpo vai da posição de abertura à de fechamento da rodada, o pavio mostra até onde o clube subiu e desceu dentro dela, e a barra de baixo são os pontos. A régua tracejada marca a parada para a Copa. Ainda em 3º na 31ª rodada, terminou em 6º. Dados até a 38ª: 58 pts, 16V 10E 12D, saldo +6.

Animação em Manim, dados do Portal Brasileirão: https://brasileirao.mpbarbosa.com
Código: https://github.com/mpbarbosa/portal_brasileirao

#Brasileirao #AthleticoPR #DataViz #Manim
```

## Tags

Medido sobre o bloco como está — separado por `, `, que é o que se cola.
310 caracteres, 21 tags.

```
brasileirão, brasileirao 2026, campeonato brasileiro, série a, serie a, athletico-pr, furacão, furacao, cap, athletico paranaense, campanha do athletico-pr, campanha rodada a rodada, candlestick, gráfico de velas, futebol brasileiro, visualização de dados, dataviz, manim, python, portal brasileirão, rodada 38
```

Nenhuma tag nova: o único acontecimento que o vídeo marca é a paralisação
para a Copa, que não nomeia ninguém — e uma tag aqui nomeia a PESSOA que o
desenho passou a marcar, que foi o critério do `velas-cruzeiro`. O vocabulário
da marca — "acontecimento", "régua" — descreve o desenho e não o assunto.
