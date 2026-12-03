# Autoatendimento – Farmácias São João

Protótipo de **totem de autoatendimento** para farmácia, feito em HTML, CSS e JavaScript puros (sem frameworks e sem build). Simula toda a jornada de compra: bipar produtos, conferir a compra, pagar e avaliar o atendimento.

> ⚠️ **Ambiente de demonstração.** Nenhum pagamento real é processado e nenhum dado bancário é solicitado. O QR Code do Pix, a maquininha e a aprovação são simulados.

## Como executar

Não precisa instalar nada. Basta abrir o `index.html` no navegador.

Para usar a câmera (leitura de código de barras) e o modo tela cheia, o navegador exige HTTPS ou `localhost`. Para testar localmente com um servidor simples:

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

## Publicar no GitHub Pages

1. Coloque o conteúdo deste projeto na raiz do repositório e faça o push.
2. Vá em **Settings → Pages**.
3. Em **Source**, escolha **Deploy from a branch**, selecione a branch `main` e a pasta `/ (root)`.
4. Salve e aguarde 1 a 2 minutos. O site ficará em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

Os caminhos são relativos e o GitHub Pages diferencia maiúsculas de minúsculas, então mantenha os nomes dos arquivos como estão.

## Estrutura do projeto

```
├── index.html          Marcação HTML (telas e modais)
├── css/
│   └── styles.css      Estilos de todos os dispositivos
├── js/
│   ├── viewport.js     Altura real da tela e encaixe do quadro do dispositivo
│   └── app.js          Lógica da aplicação (estado, etapas, pagamento, avaliação)
└── assets/
    └── favicon.svg     Ícone da aba do navegador
```

## Fluxo de uso

1. **Tela inicial:** toque em qualquer lugar para começar.
2. **Produtos:** passe os produtos no leitor, use a câmera ou escolha itens da prateleira de demonstração.
3. **Conferir:** revise os itens e, se quiser, informe o CPF na nota (Clube São João).
4. **Pagamento:**
   1. Escolha a forma de pagamento: **Pix**, **Cartão de Crédito/Débito** ou **Vale-Alimentação**. Nenhuma vem pré-selecionada, e o valor e o botão só são liberados depois da escolha.
   2. Confira o valor a pagar. É possível alterar o valor para pagar em mais de uma forma.
   3. Toque em **AVANÇAR**. Um pop-up mostra o QR Code (Pix) ou a instrução da maquininha (cartão e Vale-Alimentação).
   4. Para a apresentação, o pagamento é confirmado ao tocar na imagem do pop-up (o QR Code ou o ícone), sem botão nem texto indicando isso.
5. **Conclusão:** comprovante e avaliação do atendimento. Depois de um tempo sem toque, a compra é encerrada sozinha.

O Vale-Alimentação cobre apenas itens que não são medicamentos, e o app calcula o limite disponível na compra.

## Dispositivos e proporções

O quadro do app tem sempre o tamanho de projeto abaixo e é reduzido ou ampliado para caber na janela, mantendo a proporção. O que sobra fica como faixa escura.

| Dispositivo | Largura × altura | Orientação |
|---|---|---|
| Celular do atendente | 390 × 844 px | Retrato |
| Tablet da ilha | 1024 × 768 px | Paisagem |
| Totem de autoatendimento | 1080 × 1920 px | Retrato |

O dispositivo é escolhido automaticamente pelo tamanho da tela e pode ser trocado no painel do avaliador.

## Painel do avaliador

Acessível pelo ícone de engrenagem (⚙️) no topo. Permite, entre outras coisas:

- trocar o dispositivo (Totem, Tablet ou Celular);
- ajustar a escala da interface (85%, 100%, 115% e 140%);
- ativar o modo tela cheia;
- alternar entre modo online e offline;
- iniciar o próximo participante (reinicia a compra);
- ver e apagar as avaliações registradas;
- cadastrar produtos novos no catálogo (EAN-13, nome e preço).

Há ainda botões de acessibilidade no topo: guia de uso, leitura em voz alta e ajuda.

## Dados e armazenamento

O catálogo, a fila offline e as avaliações ficam no `localStorage` do navegador. Nada é enviado a servidores.

## Personalização

- **Tempos:** o aviso "Você ainda está aí?" aparece após 15 s sem toque, com contagem de 15 s para encerrar; a avaliação é enviada sozinha 6 s depois da nota. Esses valores estão em `js/app.js` (`IDLE_MS`, `IDLE_COUNT`, `RATING_PICK_MS`).
- **Tamanhos dos dispositivos:** variáveis `--dev-w` e `--dev-h` no bloco "Proporções por dispositivo" de `css/styles.css`.
- **Cores:** variáveis CSS no início de `css/styles.css`.
