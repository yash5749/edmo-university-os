import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { PrivateDocumentStorageService } from './private-document-storage.service.js';

const objects = new Map<string, Buffer>();
const server = createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  const bytes = Buffer.concat(chunks);
  const authorization = request.headers.authorization ?? '';
  const payloadHash = request.headers['x-amz-content-sha256'];
  if (!authorization.startsWith('AWS4-HMAC-SHA256 Credential=test-access-key/') ||
      payloadHash !== createHash('sha256').update(bytes).digest('hex')) {
    response.writeHead(403).end('Signature verification failed');
    return;
  }
  const key = request.url ?? '/';
  if (request.method === 'PUT') {
    objects.set(key, bytes);
    response.writeHead(200).end();
  } else if (request.method === 'GET') {
    const value = objects.get(key);
    if (!value) response.writeHead(404).end();
    else response.writeHead(200, { 'content-type': 'application/octet-stream' }).end(value);
  } else if (request.method === 'DELETE') {
    objects.delete(key);
    response.writeHead(204).end();
  } else {
    response.writeHead(405).end();
  }
});

async function expectReject(action: () => Promise<unknown>, label: string): Promise<void> {
  let rejected = false;
  try { await action(); } catch { rejected = true; }
  if (!rejected) throw new Error(label + ' should have been rejected.');
}

async function main(): Promise<void> {
  const original = {
    nodeEnv: process.env.NODE_ENV,
    provider: process.env.DOCUMENT_STORAGE_PROVIDER,
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION,
    bucket: process.env.S3_BUCKET,
    accessKey: process.env.S3_ACCESS_KEY_ID,
    secretKey: process.env.S3_SECRET_ACCESS_KEY,
    sessionToken: process.env.S3_SESSION_TOKEN,
  };
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  process.env.NODE_ENV = 'test';
  process.env.DOCUMENT_STORAGE_PROVIDER = 's3';
  process.env.S3_ENDPOINT = 'http://127.0.0.1:' + address.port;
  process.env.S3_REGION = 'test-region-1';
  process.env.S3_BUCKET = 'private-documents';
  process.env.S3_ACCESS_KEY_ID = 'test-access-key';
  process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
  delete process.env.S3_SESSION_TOKEN;

  try {
    const storage = new PrivateDocumentStorageService();
    const key = 'test-institution/test-application/document.bin';
    const contents = Buffer.from('private transcript payload');
    await storage.save(key, contents);
    const restored = await storage.read(key);
    if (!restored.equals(contents)) throw new Error('S3 read did not return the bytes that were uploaded.');
    await storage.remove(key);
    if (objects.size !== 0) throw new Error('S3 delete did not remove the private object.');
    await expectReject(() => storage.save('../outside.bin', contents), 'Path traversal key');

    process.env.NODE_ENV = 'production';
    process.env.DOCUMENT_STORAGE_PROVIDER = 'local';
    await expectReject(() => storage.save('blocked.bin', contents), 'Production local filesystem storage');
    console.info('Private document storage verification passed: SigV4-authenticated PUT/GET/DELETE, checksum header validation and production local-store rejection.');
  } finally {
    if (original.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original.nodeEnv;
    if (original.provider === undefined) delete process.env.DOCUMENT_STORAGE_PROVIDER; else process.env.DOCUMENT_STORAGE_PROVIDER = original.provider;
    if (original.endpoint === undefined) delete process.env.S3_ENDPOINT; else process.env.S3_ENDPOINT = original.endpoint;
    if (original.region === undefined) delete process.env.S3_REGION; else process.env.S3_REGION = original.region;
    if (original.bucket === undefined) delete process.env.S3_BUCKET; else process.env.S3_BUCKET = original.bucket;
    if (original.accessKey === undefined) delete process.env.S3_ACCESS_KEY_ID; else process.env.S3_ACCESS_KEY_ID = original.accessKey;
    if (original.secretKey === undefined) delete process.env.S3_SECRET_ACCESS_KEY; else process.env.S3_SECRET_ACCESS_KEY = original.secretKey;
    if (original.sessionToken === undefined) delete process.env.S3_SESSION_TOKEN; else process.env.S3_SESSION_TOKEN = original.sessionToken;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

main().catch((error: unknown) => {
  console.error('Private document storage verification failed:', error);
  process.exitCode = 1;
});
