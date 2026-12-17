-- CI fixture contract, not an automatically deployable migration.
-- Source-model delta from approved application revision 527d4fe18eea7db9cc0342e18395e2b9fde71efc.
-- Live catalog matching is pending an authorized non-root operator.
BEGIN;
DO $guard$
BEGIN
  IF current_database() NOT IN ('multipleride_test', 'mr_joint_backend_e2e', 'multipleride_legacy_upgrade_test') THEN
    RAISE EXCEPTION 'Runtime model fixture is restricted to named disposable CI databases';
  END IF;
  IF current_database() = 'multipleride_legacy_upgrade_test' THEN
    -- This suite applies the same historical SQL directly and never fabricates Prisma history.
    IF to_regclass('public._prisma_migrations') IS NOT NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') <> 43 THEN
      RAISE EXCEPTION 'Expected the exact 43-table raw-SQL legacy fixture without Prisma history';
    END IF;
  ELSE
    IF (SELECT count(*) FROM public._prisma_migrations
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) <> 34 THEN
      RAISE EXCEPTION 'Expected the unchanged 34-migration history before model fixture';
    END IF;
    IF (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') <> 44 THEN
      RAISE EXCEPTION 'Expected the historical 44-table migration contract';
    END IF;
  END IF;
END
$guard$;
-- BEGIN SOURCE MODEL DELTA
-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "partner_deleted_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "partner_deletion_cases" (
    "driver_id" UUID NOT NULL,
    "inbox_reference" VARCHAR(100) NOT NULL,
    "verified_by_user_id" UUID NOT NULL,
    "verified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_review_reference" VARCHAR(100),
    "purge_after" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "partner_deletion_cases_pkey" PRIMARY KEY ("driver_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partner_deletion_cases_inbox_reference_key" ON "partner_deletion_cases"("inbox_reference");

-- AddForeignKey
ALTER TABLE "partner_deletion_cases" ADD CONSTRAINT "partner_deletion_cases_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "partner_deletion_cases" ADD CONSTRAINT "partner_deletion_cases_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- END SOURCE MODEL DELTA
DO $guard$
BEGIN
  IF current_database() = 'multipleride_legacy_upgrade_test' THEN
    IF to_regclass('public._prisma_migrations') IS NOT NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') <> 44 THEN
      RAISE EXCEPTION 'Legacy model fixture must add exactly one table and no migration history';
    END IF;
  ELSE
    IF (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') <> 45 THEN
      RAISE EXCEPTION 'Expected exactly one explicit runtime-contract table';
    END IF;
    IF (SELECT count(*) FROM public._prisma_migrations
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) <> 34 THEN
      RAISE EXCEPTION 'Runtime fixture must not rewrite migration history';
    END IF;
  END IF;
END
$guard$;
COMMIT;
