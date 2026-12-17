# AWS Backend rollout with cash payments

## Configuration and startup

Use the environment templates under `ops/aws/env/`. The initial and final AWS templates explicitly set the customer surcharge to zero and disable Razorpay, RazorpayX, their provider integrations, and related schedules. Keep the environment file and secret mounts outside source control. Use the same Firebase project, issuer, audience, identity mappings, document requirements, policy versions and checklists already approved for production. Configure the proxy hop count from the actual Nginx topology. Run the container as its default non-root user with a read-only root and a writable `/tmp`.

For PostgreSQL, use the privately reachable RDS hostname and a restricted runtime account for `mr_backend_prod`. Mount the Mumbai RDS CA bundle read-only and set the node-postgres URL query to `sslmode=verify-full&sslrootcert=/path/in/container/to/ap-south-1-bundle.pem`. Keep the runtime pool at 5 initially. The database owner applies migrations and the existing least-privilege and function-hardening scripts. The migrator uses its separate TLS parameters and credential. [Amazon RDS PostgreSQL TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html) · [RDS CA bundles](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html) · [Database setup](DATABASE_SETUP.md)

1. Review the candidate image digest and the engineering report. Check which percentage rule each vehicle category resolves to during the launch window, including any scheduled override and the fallback. Confirm that a production pricing version is in effect. Review outstanding online orders and QR obligations before opening traffic. Keep each ambiguous obligation on hold for authorized reconciliation. Confirm a supported, audited funding process for driver commission balances, including who may use wallet adjustments and when. Confirm the legacy identity inventory and app behavior listed below.
2. Stage the image in the existing Compose service using the initial environment template. Keep the intentional maintenance response in place. Verify `/health/live`, database-backed `/health/ready`, restart behavior, and certificate rejection on invalid trust or host configuration in an isolated validation environment. Check sanitized startup logs for `razorpayMode=disabled` and pool maximum 5.
3. Run the approved smoke path with synthetic or explicitly authorized staging identities. Validate Firebase customer and driver identity and dual profiles, Engine internal authentication and the booking/stop contract, cash payment and completion, and history. Exercise the Engine outbox replay and driver wallet debit. Follow the [local and production database setup](DATABASE_SETUP.md) for the expected permissions split.
4. Apply the final template only after isolated startup. Enable Firebase token/FCM operations against the approved project, S3 private document storage, GuardDuty event delivery and manual KYC with the existing policies, plus Google Routes with its separately managed credential. Validate each integration on the approved staging surface first. Confirm Firebase notification delivery, upload and scan version binding, quarantine/clean handling, review and driver eligibility, and route calls before opening traffic. [GuardDuty and S3](AWS_GUARDDUTY_S3.md) · [Chat and push notifications](CHAT_AND_PUSH_NOTIFICATIONS.md)
5. Keep the previous image digest and its approved configuration ready for review. The previous Backend requires Razorpay credentials and may apply the old customer surcharge, so rolling back to it on AWS is not a cash-only recovery. Prefer the maintenance response and a corrected no-provider build while preserving bookings, wallets and settlement obligations. Keep Render available through the authorized release process.

## Cash and commission

New bookings use the frozen quote for customer charges and pin the versioned driver commission rule resolved at confirmation. Category rules override the global rule. The commission base for quote-backed bookings is the frozen pre-tax fare, which includes any surcharge already frozen on the quote. The AWS zero-surcharge setting gives new quotes a commission base equal to their delivery fare. The application refuses a positive fixed charge on new bookings and rolls back the quote redemption if the selected rule is unsuitable. An existing quotation retains its accepted charges through redemption. Historical bookings retain their pinned formulas.

At pickup or an eligible delivery drop, the driver records the exact cash obligation. A single transaction locks booking, trip, drops and wallet and debits the configured commission once. The wallet must cover the debit. The completed trip records a single driver earning. The earning for paid drops uses only completed collections, reflects the cash commission already debited and carries no cash payout. Authorized cash returns retain the existing policy and audit flow. Online earnings and historical outstanding items retain their stored state and require authorized reconciliation. The Backend does not assume a previously issued QR was paid or expired while it lacks provider access.

## Future Razorpay activation

Require separate approval. Reconcile outstanding orders, collections, refund requests, bank validations and payouts with evidence before accepting new operations. Issue fresh approved credentials via the secret manager, ensure old compromised values are revoked, and leave both previous webhook secret settings unset for initial activation. Production activation requires live key formats. Set `RAZORPAY_ENABLED=true` explicitly only on the approved rollout. Keep individual products disabled until their configured readiness checks and operational reviews pass. Live collection uses the QR product. Payment-link and simulated modes remain for authorized tests. Settlement and refund readiness flags require the corresponding provider verification, and RazorpayX requires account, webhook and capability confirmation. Validate signature handling, idempotent capture and reconciliation using local mocks before any separately authorized provider testing. Keep scheduled payout and auto-execution disabled until reviewed independently. [Existing Razorpay contracts](RAZORPAY_INTEGRATION.md)

## Protected driving licence data

Protected licence numbers use AES-256-GCM with a random 12-byte nonce, a 16-byte authentication tag and the driver UUID as associated data. The format is `v1:nonceHex:tagHex:ciphertextHex`. `ONBOARDING_IDENTITY_ENCRYPTION_KEY` is a single 32-byte hex key. The `v1` marker identifies the format and there is no key ID or key ring. A replaced key cannot decrypt historical ciphertext produced with the original key. Current onboarding and registration refuse licence-number writes without the key. Registration without a licence number remains available. Historical plaintext in `drivers.driving_license_number` remains readable via the authenticated owner account API and falls outside the privileged protected-licence reveal route. The application no longer sends a plaintext licence to the legacy registration SQL function. The function signature and grants remain compatible with the existing database.

An authorized operator should first obtain counts only, including whether each driver row has legacy plaintext, protected ciphertext, both, or neither, and aggregate ciphertext format/version counts. Avoid selecting or exporting raw values. Use an approved encrypted restored copy to validate a recovered original key and counts of successful authentication. If records with ciphertext exist and the key is missing, preserve those records and recover the original material through approved secret history. If no ciphertext exists, review an initial provisioning decision through the organization's key management process. Keep key backups access-controlled, audited and independent from the database. Future rotation requires a reviewed key-ID/key-ring design, authenticated staged re-encryption with rollback access to the original key, and audit of all access. Any conversion or retirement of the legacy plaintext column requires a separately approved migration and updated app response contract.

```sql
BEGIN READ ONLY;
SELECT
  driving_license_number IS NOT NULL AS legacy_present,
  CASE
    WHEN driving_license_ciphertext IS NULL THEN 'absent'
    WHEN driving_license_ciphertext ~ '^v1:[0-9a-f]{24}:[0-9a-f]{32}:([0-9a-f]{2})+$'
      THEN 'v1'
    ELSE 'other'
  END AS protected_format,
  COUNT(*) AS drivers
FROM public.drivers
GROUP BY 1, 2
ORDER BY 1, 2;
COMMIT;
```

## Client behavior requiring coordination

- Customer should keep pickup/delivery payment timing, avoid historical prepaid checkout initiation or verification, and keep historical status/history accessible. Handle `503 PAYMENT_PROVIDER_DISABLED` without reporting a successful payment or converting the booking.
- Partner should present cash as the available collection method and hide QR/link, wallet top-up and bank validation controls in the cash-only rollout. Preserve bank, settlement and payout history. Show that a previously displayed pending QR is held for reconciliation, even if its current API URL is null. Apply the existing insufficient-wallet error and the operator's approved alternative funding process.
- Engine can continue to call the booking, assignment, cancellation, trip and drop lifecycle endpoints with `X-Internal-Api-Key`. Its existing payment gates still require recorded collection when payment is due. Handle a category lacking an eligible percentage rule as a registration refusal and route it to ops. Engine clients should treat provider-disable responses as operationally unavailable instead of inferring cash or successful payment.
