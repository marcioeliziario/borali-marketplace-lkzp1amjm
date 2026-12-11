/**
 * PWA do Borali — sem ferramenta de conversão de imagem na plataforma:
 *
 * 1. Os ícones 512 e maskable ficam em public/icons/ como SVG
 *    (icon-512.svg / icon-maskable.svg), que Chrome/Edge/Samsung Internet
 *    aceitam no manifest — são os ícones PRIMÁRIOS e únicos referenciados
 *    pelo manifest.json.
 * 2. `node scripts/generate-pwa-icons.mjs` (encoder PNG próprio, sem
 *    dependências) gera os PNGs 192/512 + maskable numa máquina local, para
 *    launchers que exigem PNG; o ambiente de build da plataforma não tem
 *    shell/node, então os PNGs não são gerados automaticamente nem
 *    referenciados no manifest por padrão.
 * 3. public/icons/README.md documenta essa limitação e o passo local opcional.
 * 4. A fotografia de Óbidos (src/assets/image-768c5.png, usada pelo
 *    CityBanner) NÃO é tocada.
 */
export {}
