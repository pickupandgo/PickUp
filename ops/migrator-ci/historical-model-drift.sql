-- Observation only: NEVER execute this SQL.
-- Exact pre-existing 34-migration/base-model difference, verified independently in CI.
-- Preserved as a strict contract; not a repair or production migration.

ALTER TABLE "kyc_applications" DROP CONSTRAINT "kyc_applications_driver_id_fkey";

ALTER TABLE "kyc_applications" DROP CONSTRAINT "kyc_applications_reviewed_by_user_id_fkey";

ALTER TABLE "kyc_documents" DROP CONSTRAINT "kyc_documents_application_id_fkey";

ALTER TABLE "kyc_documents" DROP CONSTRAINT "kyc_documents_reviewed_by_user_id_fkey";

ALTER TABLE "kyc_events" DROP CONSTRAINT "kyc_events_application_id_fkey";

ALTER TABLE "vehicle_change_requests" DROP CONSTRAINT "vehicle_change_requests_current_vehicle_id_fkey";

ALTER TABLE "vehicle_change_requests" DROP CONSTRAINT "vehicle_change_requests_driver_id_fkey";

ALTER TABLE "vehicle_change_requests" DROP CONSTRAINT "vehicle_change_requests_replacement_vehicle_id_fkey";

ALTER TABLE "vehicle_documents" DROP CONSTRAINT "vehicle_documents_reviewed_by_user_id_fkey";

ALTER TABLE "vehicle_documents" DROP CONSTRAINT "vehicle_documents_vehicle_id_fkey";

ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_driver_id_fkey";

ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_reviewed_by_user_id_fkey";

DROP INDEX "uq_kyc_one_open_per_driver";

ALTER TABLE "chat_messages" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "device_tokens" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "notification_preferences" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "uq_kyc_one_open_per_driver" ON "kyc_applications"("driver_id") WHERE ((status)::text = ANY ((ARRAY['PENDING'::kyc_application_status, 'IN_REVIEW'::kyc_application_status, 'PROVIDER_UNAVAILABLE'::kyc_application_status])::text[]));

ALTER TABLE "kyc_applications" ADD CONSTRAINT "kyc_applications_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "kyc_applications"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "kyc_events" ADD CONSTRAINT "kyc_events_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "kyc_applications"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "vehicle_documents" ADD CONSTRAINT "vehicle_documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "vehicle_change_requests" ADD CONSTRAINT "vehicle_change_requests_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "vehicle_change_requests" ADD CONSTRAINT "vehicle_change_requests_current_vehicle_id_fkey" FOREIGN KEY ("current_vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "vehicle_change_requests" ADD CONSTRAINT "vehicle_change_requests_replacement_vehicle_id_fkey" FOREIGN KEY ("replacement_vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER INDEX "kyc_applications_provider_reference_key" RENAME TO "uq_kyc_provider_reference";

ALTER INDEX "kyc_documents_storage_key_key" RENAME TO "uq_kyc_documents_storage_key";

ALTER INDEX "kyc_events_provider_event_id_key" RENAME TO "uq_kyc_events_provider_event";
