# YouTube — velas do Atlético-MG

Texto que acompanha [`velas-atletico-mg.mp4`](velas-atletico-mg.mp4)
(1920×1080, 60fps, 28s).

- **Título:** até 100 caracteres. Os títulos abaixo trazem a contagem medida.
- **Descrição:** até 5.000 caracteres, mas só as duas primeiras linhas aparecem
  antes do "mostrar mais" — a abertura precisa se sustentar sozinha.
- **Tags:** até 500 caracteres somados, medidos com as vírgulas e os espaços
  exatamente como estão no bloco.
- **Sem capítulos:** o YouTube exige pelo menos três, o primeiro em 00:00 e cada
  um com 10s. Um vídeo de 28s não comporta.
- **Com capa:** `velas-atletico-mg-miniatura.png`, 1280×720, o quadro do fecho da
  própria cena — a regra que o `scripts/manim/README.md` registra para as velas.
- **Cortes verticais:** `velas-atletico-mg-45.mp4` (1080×1350, feed do Instagram) e `velas-atletico-mg-916.mp4` (1080×1920, Reels e YouTube Short).

> **Os números aqui saem de `scripts/manim/velas-atletico-mg.json`, rodada 38,
> snapshot de 2027-01-01** — 10º com 52 pts, 14V 10E 14D, e a oscilação entre
> o 4º e o 17º, que é a faixa que o painel do vídeo imprime. Eles **envelhecem**: um `sync-seed-data` seguido de uma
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
> entre o 6º e o 17º e o painel diz 4º e 17º.
>
> **O saldo e o aproveitamento vêm do `computeStandings`**, a mesma função que
> monta a tabela do site, e não somados à mão a partir do JSON.
>
> **As réguas tracejadas saem do `events` do mesmo JSON**, pelo
> `eventMarks` que o Painel do site já desenha — a demissão de Jorge Sampaoli depois da 3ª rodada; a paralisação para a Copa do Mundo depois da 18ª rodada. Elas também
> envelhecem: um acontecimento acrescentado ao `src/data/events.ts` aparece na
> próxima reexportação, e a descrição abaixo nomeia as duas.

---

## Título

Recomendado (76 caracteres):

```
Atlético-MG em velas: 7 jogos sem vencer e o 10º lugar no fim do Brasileirão
```

O fecho da campanha, que é onde o desenho muda de direção — e **data o recorte**, que é a única defesa contra
alguém assistir daqui a três meses e achar que os números estão errados.

| | título | caracteres | ângulo |
|---|---|---|---|
| 2 | `A campanha do Atlético-MG rodada a rodada \| Brasileirão 2026 em candlestick` | 75 | genérico e buscável |
| 3 | `Atlético-MG: 52 pontos em 38 jogos, 14V 10E 14D e saldo +1` | 58 | o número duro |

**Os apelidos não estão em nenhum deles, e estão nas tags**: é como o torcedor
busca, e não é como o clube aparece no vídeo nem na tabela.

## Descrição

```
A campanha do Atlético-MG rodada a rodada, desenhada como vela: o corpo vai da posição em que o clube ABRIU a rodada até onde ele FECHOU, e o pavio cobre a melhor e a pior posição que ele ocupou enquanto a rodada era jogada. Embaixo, no mesmo eixo, os pontos acumulados — a barra é o total e a tampa clara é o que a rodada acrescentou.

Dados até 01/01/2027 (38ª rodada, campeonato encerrado):
• Atlético-MG — 10º, 52 pts em 38 jogos
• 14V · 10E · 14D — 46 gols pró, 45 contra, saldo +1
• 46% de aproveitamento · oscilou entre o 4º e o 17º

O Atlético-MG atravessa a temporada fechando rodadas entre o 6º e o 17º, sem fechar nenhuma no G4 e tocando o Z4 uma vez só, no 17º da 4ª rodada. É a campanha do meio, e o desenho a mostra como uma faixa larga. O painel diz 4º e 17º porque conta o que aconteceu dentro das rodadas.

A maior invencibilidade é de 8 rodadas, e o fim é o contrário dela: 6º na 31ª, o clube não vence nenhum dos sete últimos jogos e termina em 10º. São 14 derrotas em 38 jogos.

As réguas tracejadas que cruzam o desenho são acontecimentos de fora de campo, e cada uma cai na FRONTEIRA entre duas rodadas em vez de sobre uma: a demissão de Jorge Sampaoli depois da 3ª rodada, e a paralisação para a Copa do Mundo depois da 18ª rodada. Quando a primeira aparece, o clube vinha de fechar a 3ª em 15º com 2 pts.

O eixo mostra a divisão inteira, 1º no topo e 20º embaixo, com as faixas do G4 e do Z4 ao fundo — é isso que permite comparar este vídeo com o de qualquer outro clube.

Nenhum número foi digitado à mão. A animação lê a mesma função que calcula as velas no Portal Brasileirão, então um valor errado aqui estaria errado no site também.

🔗 Portal Brasileirão (ao vivo): https://brasileirao.mpbarbosa.com
💻 Código aberto, incluindo a cena em Manim: https://github.com/mpbarbosa/portal_brasileirao

Feito com Manim (Python) · 1920×1080 60fps · app em React 19 + TypeScript + Express, publicado na AWS.

#Brasileirao #SerieA #AtléticoMG #Manim #DataViz #Futebol #Python #Candlestick
```

As duas primeiras linhas — o que aparece antes do "mostrar mais" — são a
abertura e a linha em branco seguinte, então a frase de abertura precisa
carregar o vídeo sozinha.

### Versão curta

Para Short, ou onde a descrição longa não couber.

```
A campanha do Atlético-MG em velas: o corpo vai da posição de abertura à de fechamento da rodada, o pavio mostra até onde o clube subiu e desceu dentro dela, e a barra de baixo são os pontos. As réguas tracejadas marcam a saída de Jorge Sampaoli e a parada para a Copa. Em 6º na 31ª rodada, não venceu mais e terminou em 10º. Dados até a 38ª: 52 pts, 14V 10E 14D, saldo +1.

Animação em Manim, dados do Portal Brasileirão: https://brasileirao.mpbarbosa.com
Código: https://github.com/mpbarbosa/portal_brasileirao

#Brasileirao #AtléticoMG #DataViz #Manim
```

## Tags

Medido sobre o bloco como está — separado por `, `, que é o que se cola.
320 caracteres, 22 tags.

```
brasileirão, brasileirao 2026, campeonato brasileiro, série a, serie a, atlético-mg, galo, atlético mineiro, atletico mineiro, cam, campanha do atlético-mg, campanha rodada a rodada, candlestick, gráfico de velas, futebol brasileiro, visualização de dados, dataviz, manim, python, portal brasileirão, rodada 38, sampaoli
```

`sampaoli` entra porque o vídeo agora **marca** essa saída, e é assim que o torcedor
busca esse recorte da temporada. O vocabulário da marca — "acontecimento",
"régua" — fica de fora: descreve o desenho e não o assunto.
