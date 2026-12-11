# Roadmap oficial — Borali Marketplace

Atualização: 11/12/2026. Referência de QA informada pelo Skip: v0.0.80 (93560f4). Base GitHub da revisão: 93560f43e03fcfddbcfaca7ce115671dcdbb0b75.

## Direção do produto

Marketplace multicidade, piloto em Óbidos/PA. Mensalidade por estabelecimento, sem comissão, split ou repasse de vendas. Pagamentos inicialmente diretos ao lojista (Pix, dinheiro ou cartão na entrega, conforme configuração). Gestão Comercial Inteligente e Gestão Rural Inteligente são produtos independentes, com contratação individual e pacote comercial opcional; não integrar bancos agora. Preservar identidade visual e capa de Óbidos.

## Estado e evidências

- Fundação, catálogo por loja, carrinho, pedidos e estoque: código existente; checkout comercial bloqueado até homologação.
- Onboarding de lojistas: interface demonstrativa, sem persistência real confirmada.
- Notificações locais e PWA: implementação relatada; testes funcionais em dispositivos e suíte de notificações pendentes.
- Acabamento visual e filtros is_demo/[DEMO]: QA estático aprovado segundo relatório v0.0.72; navegação real pendente.
- EAN: campo manual identificado no ProductFormModal; leitura por câmera e consulta central não confirmadas.
- Banco preview/produção compartilhado: bloqueio para migrações e testes de escrita. Inventário informado: 2 lojas, 14 produtos demonstrativos, 0 pedidos.
- Nenhuma funcionalidade deve ser considerada homologada apenas por build verde.

## Etapas e critérios de aceite

Ordem proposta, sem datas prometidas. A estabilização e homologação do núcleo comercial têm precedência sobre lançamento.

| Etapa | Escopo                                                                               | Aceite                                                                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Isolamento, acabamento, checkout, onboarding real, configurações, notificações e PWA | Backup/restore, ambiente descartável, testes de permissões, pedidos/estoque/idempotência, navegação e dispositivos; checkout permanece bloqueado até aprovação             |
| 1     | Catálogo central e taxonomia                                                         | Identidade de produto, marca, unidade, EAN/GTIN; oferta por loja com preço/estoque próprios; migração 4A corrigida e testada isoladamente; sem duplicidades indevidas      |
| 2     | Cadastro por código de barras                                                        | Câmera com consentimento, alternativa manual, consulta ao catálogo central, preenchimento de dados existentes, cadastro quando ausente; sem serviços pagos não autorizados |
| 3     | Busca global                                                                         | Busca por cidade, filtros, comparação de produtos equivalentes, preços e disponibilidade reais                                                                             |
| 4     | Ofertas da cidade                                                                    | Promoções vigentes, condições e disponibilidade respeitadas                                                                                                                |
| 5     | Favoritos                                                                            | Produtos e lojas persistidos por cliente, acesso individual                                                                                                                |
| 6     | Lista de compras inteligente                                                         | Listas reutilizáveis, cobertura e itens faltantes, subtotal/entrega/total, transferência para carrinho de uma loja; não comparar cesta incompleta como completa            |
| 7     | Comprar novamente                                                                    | Revalidar preço, estoque, disponibilidade e loja; informar mudanças antes de confirmar                                                                                     |
| 8     | Avaliações verificadas                                                               | Somente pedidos concluídos do próprio cliente, uma avaliação por pedido, moderação                                                                                         |
| 9     | Agendamento                                                                          | Entrega/retirada por horários e capacidade da loja; evitar conflitos e duplicidade                                                                                         |
| 10    | IA consultiva Skip                                                                   | Viabilidade e custos a confirmar; leitura autorizada, preços e totais reais, sem alterações de registros; busca convencional independente                                  |
| 11    | Piloto comercial Óbidos                                                              | Lojas reais, onboarding, suporte, mensalidades e pedidos homologados; autorização explícita para publicação                                                                |
| 12    | Expansão                                                                             | Outras cidades; serviços, entregas avançadas e integrações opcionais avaliados separadamente                                                                               |

As sete funcionalidades de cliente das etapas 3–9 foram aprovadas pelo usuário. Catálogo central e leitura de EAN são a fundação proposta para facilitar a vitrine. IA nativa condicionada à viabilidade.

## Limites e governança

- Borali não é ERP: gestão financeira empresarial, fornecedores, equipe avançada, inteligência comercial, estoque avançado, comandas e campanhas avançadas pertencem à Gestão Comercial/Rural conforme aplicabilidade.
- Não duplicar sistemas nem exigir contratação conjunta.
- Não executar migrações ou testes de escrita no banco compartilhado, excluir dados ou publicar sem autorização.
- Não criar interfaces simuladas para aparentar conclusão; demos ocultas na vitrine pública.
- Auditar código existente antes de implementar. Usar branches e revisão, lint/typecheck/build e testes funcionais aplicáveis. Registrar versão, commit, evidências e bloqueios por rodada.
- IA respeita permissões, não inventa preços/disponibilidade e não executa operações financeiras.
- Integrações WhatsApp, MJ Digital Pay e AI Lab são possibilidades futuras, não dependências obrigatórias do piloto.
