/**
 * PWA do Borali — sem ferramenta de conversão de imagem na plataforma:
 *
 * 1. Os ícones 192/512 e maskable 192/512 ficam em public/icons/ como SVG
 *    (icon-512.svg / icon-maskable.svg), que Chrome/Edge/Samsung Internet
 *    aceitam no manifest. Os PNG referenciados no manifest são gerados em
 *    build se um passo externo rodar `node scripts/generate-pwa-icons.mjs`
 *    (encoder PNG próprio, sem dependências) — quando ausentes, os SVG
 *    cobrem instalação em Android e o fallback do manifest.
 * 2. public/icons/README.md documenta essa limitação.
 * 3. A fotografia de Óbidos (src/assets/image-4dbe4.png) NÃO é tocada.
 */
export {}
