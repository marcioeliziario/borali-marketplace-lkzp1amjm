# Seeds demonstrativos opt-in

As migrações em `pocketbase/migrations/` criam apenas estrutura e regras. Elas não criam usuários, cidades, lojas ou produtos de demonstração.

Para uma instância local descartável, inicialize o superusuário e execute:

```bash
PB_URL=http://127.0.0.1:8090 \
PB_ADMIN_EMAIL=admin@local.test \
PB_ADMIN_PASSWORD='senha-local' \
node scripts/seed-demo-pb.mjs
```

O script usa exclusivamente a API local, marca registros com `is_demo`/`[DEMO]` e é idempotente por slug/EAN. Não execute contra preview, produção ou qualquer banco compartilhado.
