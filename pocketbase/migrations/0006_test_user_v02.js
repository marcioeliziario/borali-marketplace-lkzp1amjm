/**
 * Historical demo-user seed boundary.
 *
 * The user is provisioned only by scripts/seed-demo-pb.mjs. Keeping this
 * migration as a no-op preserves the applied migration history without
 * creating accounts in a fresh structural database.
 */
migrate(
  () => {},
  () => {},
)
