import {
  GetObjectCommand,
  GetObjectTaggingCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import type { AppConfig } from '../config/app-config';
import { DocumentStorageService } from './document-storage.service';

const config = {
  documents: {
    storage: {
      endpoint: 'https://s3.example.test',
      region: 'test-1',
      bucket: 'private-documents',
      accessKeyId: 'access-key',
      secretAccessKey: 'secret-access-key',
      forcePathStyle: true,
    },
    uploadTtlSeconds: 300,
    downloadTtlSeconds: 60,
    maxBytes: 10_000_000,
    allowedContentTypes: ['image/jpeg'],
    scanner: {
      kind: 'http',
      url: 'https://scanner.example.test',
      token: 'scanner-token-value-123456789',
    },
  },
} as unknown as AppConfig;

describe('DocumentStorageService', () => {
  it('reads an exact original onboarding version when it is absent from test storage', async () => {
    const service = new DocumentStorageService({
      ...config,
      documents: {
        ...config.documents,
        storage: { ...config.documents.storage!, originalReadBucket: 'original-documents' },
      },
    });
    const client = Reflect.get(service, 'client') as S3Client;
    const send = jest.spyOn(client, 'send') as jest.SpyInstance;
    send.mockRejectedValueOnce(
      new S3ServiceException({
        name: 'NotFound',
        $fault: 'client',
        $metadata: { httpStatusCode: 404 },
      }),
    );
    send.mockResolvedValueOnce({ VersionId: 'original-version', ServerSideEncryption: 'AES256' });

    const url = new URL(
      await service.downloadUrl('onboarding/test/document', 60, 'original-version'),
    );

    expect(url.pathname).toBe('/original-documents/onboarding/test/document');
    expect(url.searchParams.get('versionId')).toBe('original-version');
    expect(send.mock.calls.map(([command]) => command.input.Bucket)).toEqual([
      'private-documents',
      'original-documents',
    ]);
  });

  it('keeps unpinned onboarding documents on test storage', async () => {
    const service = new DocumentStorageService({
      ...config,
      documents: {
        ...config.documents,
        storage: { ...config.documents.storage!, originalReadBucket: 'original-documents' },
      },
    });
    const url = new URL(await service.downloadUrl('onboarding/test/document'));

    expect(url.pathname).toBe('/private-documents/onboarding/test/document');
    expect(url.searchParams.get('versionId')).toBeNull();
  });

  it('presigns unknown nonempty photo bytes without an empty-body checksum', async () => {
    const service = new DocumentStorageService(config);
    const plan = await service.uploadUrl({
      key: 'delivery-proofs/synthetic/1/photo',
      contentType: 'image/jpeg',
      sizeBytes: 512,
      documentId: 'synthetic-photo',
    });
    const url = new URL(plan.url);
    expect(url.protocol).toBe('https:');
    expect(url.searchParams.get('x-amz-checksum-crc32')).toBeNull();
    expect(url.searchParams.get('x-amz-sdk-checksum-algorithm')).toBeNull();
    expect(url.searchParams.get('x-amz-meta-documentid')).toBe('synthetic-photo');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('x-amz-server-side-encryption');
    expect(plan.headers).toEqual({
      'content-type': 'image/jpeg',
      'content-length': '512',
      'x-amz-server-side-encryption': 'AES256',
    });
  });

  it('rejects disallowed content types and oversized files before storage access', () => {
    const service = new DocumentStorageService(config);
    expect(() => service.assertInput('text/html', 10)).toThrow('content type');
    expect(() => service.assertInput('image/jpeg', 10_000_001)).toThrow('size');
  });

  it('fails closed when storage or scanning is disabled', () => {
    const service = new DocumentStorageService({
      ...config,
      documents: { ...config.documents, storage: null, scanner: null },
    });
    expect(() => service.assertOperational()).toThrow('not configured');
  });

  it('derives SHA-256 from the stored bytes instead of trusting the client', async () => {
    const service = new DocumentStorageService(config);
    const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('synthetic-image')]);
    Reflect.set(service, 'client', {
      send: jest.fn((command: unknown) => {
        if (command instanceof HeadObjectCommand)
          return Promise.resolve({
            ContentLength: bytes.length,
            ContentType: 'image/jpeg',
            Metadata: { documentid: 'doc-1' },
            ServerSideEncryption: 'AES256',
            VersionId: 'version-1',
            ETag: 'etag-1',
          });
        if (command instanceof GetObjectCommand)
          return Promise.resolve({
            Body: (async function* () {
              yield await Promise.resolve(bytes);
            })(),
          });
        throw new Error('unexpected command');
      }),
    });
    await expect(
      service.verifyUpload({
        key: 'private/key',
        contentType: 'image/jpeg',
        sizeBytes: bytes.length,
        documentId: 'doc-1',
      }),
    ).resolves.toMatchObject({
      checksumSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      storageVersionId: 'version-1',
      storageETag: 'etag-1',
    });
  });

  it.each([
    ['NO_THREATS_FOUND', 'version-1', null],
    [undefined, 'version-1', 'DOCUMENT_SCAN_PENDING'],
    ['THREATS_FOUND', 'version-1', 'DOCUMENT_SCAN_REJECTED'],
    ['ACCESS_DENIED', 'version-1', 'DOCUMENT_SCAN_REJECTED'],
    ['FAILED', 'version-1', 'DOCUMENT_SCAN_REJECTED'],
    ['UNSUPPORTED', 'version-1', 'DOCUMENT_SCAN_REJECTED'],
    ['NO_THREATS_FOUND', 'wrong-version', 'DOCUMENT_STORAGE_UNAVAILABLE'],
    [undefined, 'wrong-version', 'DOCUMENT_STORAGE_UNAVAILABLE'],
  ])('validates scan status %s and object version %s', async (scanStatus, version, code) => {
    const service = new DocumentStorageService({
      ...config,
      documents: {
        ...config.documents,
        scanner: {
          kind: 'guardduty',
          eventToken: 'x'.repeat(32),
          awsAccountId: '123456789012',
          region: 'test-1',
        },
      },
    });
    Reflect.set(service, 'client', {
      send: jest.fn((command: unknown) => {
        if (command instanceof HeadObjectCommand)
          return Promise.resolve({
            ContentLength: 10,
            ContentType: 'image/jpeg',
            Metadata: { documentid: 'doc-1' },
            ServerSideEncryption: 'AES256',
            VersionId: version,
            ETag: 'etag-1',
          });
        if (command instanceof GetObjectTaggingCommand)
          return Promise.resolve({
            TagSet: scanStatus ? [{ Key: 'GuardDutyMalwareScanStatus', Value: scanStatus }] : [],
          });
        throw new Error('unexpected command');
      }),
    });
    const verification = service.assertGuardDutyClean({
      key: 'private/key',
      contentType: 'image/jpeg',
      sizeBytes: 10,
      documentId: 'doc-1',
      checksumSha256: 'a'.repeat(64),
      storageVersionId: 'version-1',
      storageETag: 'etag-1',
    });
    if (code) await expect(verification).rejects.toMatchObject({ code });
    else await expect(verification).resolves.toBeUndefined();
  });

  it('rejects object metadata that does not match the signed upload request', async () => {
    const service = new DocumentStorageService(config);
    Reflect.set(service, 'client', {
      send: jest.fn().mockResolvedValue({
        ContentLength: 999,
        ContentType: 'image/jpeg',
        Metadata: { documentid: 'doc-1' },
        ServerSideEncryption: 'AES256',
      }),
    });
    await expect(
      service.verifyUpload({
        key: 'private/key',
        contentType: 'image/jpeg',
        sizeBytes: 10,
        documentId: 'doc-1',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('rejects spoofed file content even when the stored metadata matches', async () => {
    const service = new DocumentStorageService(config);
    const bytes = Buffer.from('<html>not-a-jpeg</html>');
    Reflect.set(service, 'client', {
      send: jest.fn((command: unknown) =>
        Promise.resolve(
          command instanceof HeadObjectCommand
            ? {
                ContentLength: bytes.length,
                ContentType: 'image/jpeg',
                Metadata: { documentid: 'doc-1' },
                ServerSideEncryption: 'AES256',
                VersionId: 'v1',
                ETag: 'e1',
              }
            : {
                Body: (async function* () {
                  yield await Promise.resolve(bytes);
                })(),
              },
        ),
      ),
    });
    await expect(
      service.verifyUpload({
        key: 'private/key',
        contentType: 'image/jpeg',
        sizeBytes: bytes.length,
        documentId: 'doc-1',
      }),
    ).rejects.toThrow('bytes do not match');
  });
});
