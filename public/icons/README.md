# Ícones do PWA Borali

## Limitação da plataforma
Esta plataforma não tem ferramenta de conversão de imagem (raster → PNG) e o
`package.json` é protegido (não dá para adicionar `sharp`/`svg2png` nem um
`prebuild`). Por isso:

- `icon-512.svg` e `icon-maskable.svg` são os ícones PRIMÁRIOS (SVG vetorial,
  aceitos pelo Chrome/Android no manifest — `"type": "image/svg+xml"`).
- `icon-192.png`, `icon-512.png`, `icon-maskable-192.png` e
  `icon-maskable-512.png` são OTIMIZAÇÃO para launchers que exigem PNG: são
  gerados por `node scripts/generate-pwa-icons.mjs` (encoder PNG próprio, sem
  dependências) **quando esse comando é executado manualmente ou por um passo
  externo de build**. Sem eles, o manifesto ainda aponta para os SVG.

## Como gerar os PNGs
```bash
node scripts/generate-pwa-icons.mjs
```
Saída: `public/icons/icon-{192,512}.png` e
`public/icons/icon-maskable-{192,512}.png` (traçado a 78% na versão maskable
para respeitar a zona segura; fundo full-bleed azul Borali).

## Paleta usada (a mesma do projeto — nada inventado)
- Azul Borali `#1754AE` (gradiente até `#0E3B7D`)
- Acento vermelho `#E63239`
- Fundo do app `#F5F7FA`

## Pendência registrada no relatório
Capturar os ícones oficiais em PNG (fotos reais da marca) quando houver asset
de design, e screenshots do manifesto (`screenshots` no manifest.json).
