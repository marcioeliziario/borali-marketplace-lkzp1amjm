/**
 * Historical demo seed boundary.
 *
 * Demonstration rows are intentionally not part of structural migrations.
 * Use scripts/seed-demo-pb.mjs explicitly when a local preview needs them.
 * This no-op keeps the migration number for databases that already recorded it.
 */
migrate(
  () => {},
  () => {},
)
