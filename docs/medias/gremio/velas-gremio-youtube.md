# YouTube — velas do Grêmio

Texto que acompanha [`velas-gremio.mp4`](velas-gremio.mp4)
(1920×1080, 60fps, 28s).

- **Título:** até 100 caracteres. Os títulos abaixo trazem a contagem medida.
- **Descrição:** até 5.000 caracteres, mas só as duas primeiras linhas aparecem
  antes do "mostrar mais" — a abertura precisa se sustentar sozinha.
- **Tags:** até 500 caracteres somados, medidos com as vírgulas e os espaços
  exatamente como estão no bloco.
- **Sem capítulos:** o YouTube exige pelo menos três, o primeiro em 00:00 e cada
  um com 10s. Um vídeo de 28s não comporta.
- **Com capa:** `velas-gremio-miniatura.png`, 1280×720, o quadro do fecho da
  própria cena — a regra que o `scripts/manim/README.md` registra para as velas.
- **Cortes verticais:** `velas-gremio-45.mp4` (1080×1350, feed do Instagram) e `velas-gremio-916.mp4` (1080×1920, Reels e YouTube Short).

> **Os números aqui saem de `scripts/manim/velas-gremio.json`, rodada 38,
> snapshot de 2027-01-01** — 15º com 44 pts, 11V 11E 16D, e a oscilação entre
> o 7º e o 18º, que é a faixa que o painel do vídeo imprime. Eles **envelhecem**: um `sync-seed-data` seguido de uma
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
> entre o 8º e o 18º e o painel diz 7º e 18º.
>
> **O saldo e o aproveitamento vêm do `computeStandings`**, a mesma função que
> monta a tabela do site, e não somados à mão a partir do JSON.
>
> **As réguas tracejadas saem do `events` do mesmo JSON**, pelo
> `eventMarks` que o Painel do site já desenha — a paralisação para a Copa do Mundo depois da 18ª rodada, e a demissão de Luís Castro depois da 27ª. Elas também
> envelhecem: um acontecimento acrescentado ao `src/data/events.ts` aparece na
> próxima reexportação, e a descrição abaixo nomeia as duas.

---

## Título

Recomendado (65 caracteres):

```
Grêmio em velas: entrou na última rodada em 18º e terminou em 15º
```

A última vela, que é a que decide o desenho — e **data o recorte**, que é a única defesa contra
alguém assistir daqui a três meses e achar que os números estão errados.

| | título | caracteres | ângulo |
|---|---|---|---|
| 2 | `A campanha do Grêmio rodada a rodada \| Brasileirão 2026 em candlestick` | 70 | genérico e buscável |
| 3 | `Grêmio: 44 pontos em 38 jogos, 11V 11E 16D e saldo -8` | 53 | o número duro |

**Os apelidos não estão em nenhum deles, e estão nas tags**: é como o torcedor
busca, e não é como o clube aparece no vídeo nem na tabela.

## Descrição

```
A campanha do Grêmio rodada a rodada, desenhada como vela: o corpo vai da posição em que o clube ABRIU a rodada até onde ele FECHOU, e o pavio cobre a melhor e a pior posição que ele ocupou enquanto a rodada era jogada. Embaixo, no mesmo eixo, os pontos acumulados — a barra é o total e a tampa clara é o que a rodada acrescentou.

Dados até 01/01/2027 (38ª rodada, campeonato encerrado):
• Grêmio — 15º, 44 pts em 38 jogos
• 11V · 11E · 16D — 42 gols pró, 50 contra, saldo -8
• 39% de aproveitamento · oscilou entre o 7º e o 18º

O Grêmio entra na 38ª rodada em 18º, dentro do Z4, e sai dela em 15º: um 1x0 em casa sobre o Mirassol vale três posições na última vela do desenho. Termina com 44 pontos, um a mais que o Botafogo, primeiro do Z4.

Foram 11 rodadas fechadas no Z4, seis delas seguidas, da 27ª à 32ª. A campanha fecha entre o 8º e o 18º, com 16 derrotas em 38 jogos e 4 rodadas de invencibilidade na maior sequência.

Duas réguas tracejadas cruzam o desenho. A primeira é o acontecimento de fora de campo que tocou os vinte clubes: a paralisação para a Copa do Mundo depois da 18ª rodada. A segunda é do próprio Grêmio: a demissão de Luís Castro depois da 27ª, onze rodadas antes do fim do desenho. As duas caem na FRONTEIRA entre duas rodadas em vez de sobre uma, porque é isso que elas separam — o que veio antes e o que veio depois. Na primeira o clube parou em 16º com 21 pts; quando a segunda aparece, tinha 28 pts em 27 jogos e vinha de fechar em 17º.

O eixo mostra a divisão inteira, 1º no topo e 20º embaixo, com as faixas do G4 e do Z4 ao fundo — é isso que permite comparar este vídeo com o de qualquer outro clube.

Nenhum número foi digitado à mão. A animação lê a mesma função que calcula as velas no Portal Brasileirão, então um valor errado aqui estaria errado no site também.

🔗 Portal Brasileirão (ao vivo): https://brasileirao.mpbarbosa.com
💻 Código aberto, incluindo a cena em Manim: https://github.com/mpbarbosa/portal_brasileirao

Feito com Manim (Python) · 1920×1080 60fps · app em React 19 + TypeScript + Express, publicado na AWS.

#Brasileirao #SerieA #Grêmio #Manim #DataViz #Futebol #Python #Candlestick
```

As duas primeiras linhas — o que aparece antes do "mostrar mais" — são a
abertura e a linha em branco seguinte, então a frase de abertura precisa
carregar o vídeo sozinha.

### Versão curta

Para Short, ou onde a descrição longa não couber.

```
A campanha do Grêmio em velas: o corpo vai da posição de abertura à de fechamento da rodada, o pavio mostra até onde o clube subiu e desceu dentro dela, e a barra de baixo são os pontos. As réguas tracejadas marcam a parada para a Copa e a saída de Luís Castro. Entrou na última rodada em 18º e terminou em 15º, fora do Z4. Dados até a 38ª: 44 pts, 11V 11E 16D, saldo -8.

Animação em Manim, dados do Portal Brasileirão: https://brasileirao.mpbarbosa.com
Código: https://github.com/mpbarbosa/portal_brasileirao

#Brasileirao #Grêmio #DataViz #Manim
```

## Tags

Medido sobre o bloco como está — separado por `, `, que é o que se cola.
316 caracteres, 22 tags.

```
brasileirão, brasileirao 2026, campeonato brasileiro, série a, serie a, grêmio, imortal, tricolor gaúcho, tricolor gaucho, gfbpa, campanha do grêmio, campanha rodada a rodada, candlestick, gráfico de velas, futebol brasileiro, visualização de dados, dataviz, manim, python, portal brasileirão, rodada 38, luís castro
```

`luís castro` entra porque o vídeo agora **marca** essa saída, e é assim que o
torcedor busca esse recorte da temporada — o critério de `velas-santos` e
`velas-cruzeiro`. O vocabulário da marca — "acontecimento", "régua" — fica de
fora: descreve o desenho e não o assunto.
