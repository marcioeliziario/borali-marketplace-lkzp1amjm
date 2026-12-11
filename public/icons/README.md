# Ícones do PWA Borali

## Limitação da plataforma
Esta plataforma não tem shell/`node` no ambiente de build (o `vite.config.ts` é
protegido e não aceita plugins customizados) e o `package.json` é protegido
(não dá para adicionar `sharp`/`svg2png` nem um `prebuild`). Por isso:

- `icon-512.svg` e `icon-maskable.svg` são os ícones **primários e únicos** no
  manifest (`"type": "image/svg+xml"`), aceitos pelo Chrome/Edge/Samsung
  Internet (Android/Chromium). O sw.js também os trata como assets estáticos
  cache-first.
- `scripts/generate-pwa-icons.mjs` (encoder PNG próprio, sem dependências)
  continua no repositório para gerar os PNGs (192/512, maskable 192/512)
  **localmente**, numa máquina com Node: `node scripts/generate-pwa-icons.mjs`.
  Os PNGs gerados são opcionais — se existirem em `public/icons/`, podem ser
  adicionados de volta ao manifest; sem eles, o manifesto aponta só para os SVG.

## Como gerar os PNGs (local, opcional)
```bash
node scripts/generate-pwa-icons.mjs
```
Saída: `public/icons/icon-{192,512}.png` e
`public/icons/icon-maskable-{192,512}.png` (traçado a 78% na versão maskable
para respeitar a zona segura; fundo full-bleed azul Borali). Depois, adicione
as entradas `"image/png"` correspondentes em `public/manifest.json`.

## Paleta usada (a mesma do projeto — nada inventado)
- Azul Borali `#1754AE` (gradiente até `#0E3B7D`)
- Acento vermelho `#E63239`
- Fundo do app `#F5F7FA`

## Pendência registrada no relatório
Capturar os ícones oficiais em PNG (fotos reais da marca) quando houver asset
de design, e screenshots do manifesto (`screenshots` no manifest.json).
