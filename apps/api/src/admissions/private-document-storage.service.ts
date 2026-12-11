import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { createHash, createHmac, randomUUID } from 'node:crypto';

interface S3Config {
  endpoint: URL;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}
function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}
function awsTimestamp(date: Date): { amzDate: string; dateStamp: string } {
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

@Injectable()
export class PrivateDocumentStorageService {
  private readonly root: string;

  constructor() {
    this.root = resolve(process.env.DOCUMENT_STORAGE_ROOT || resolve(process.cwd(), '.private-documents'));
  }

  private provider(): 'local' | 's3' {
    const provider = process.env.DOCUMENT_STORAGE_PROVIDER ?? (process.env.NODE_ENV === 'production' ? 's3' : 'local');
    if (provider !== 'local' && provider !== 's3') {
      throw new InternalServerErrorException('Unsupported private document storage provider.');
    }
    if (process.env.NODE_ENV === 'production' && provider !== 's3') {
      throw new InternalServerErrorException('Local filesystem document storage is disabled in production.');
    }
    return provider;
  }

  private validateKey(storageKey: string): string {
    if (!storageKey || storageKey.includes('\0') || storageKey.includes('\\') || isAbsolute(storageKey)) {
      throw new InternalServerErrorException('Invalid private document storage key.');
    }
    const normalized = storageKey.split('/').join(sep);
    const target = resolve(this.root, normalized);
    const rel = relative(this.root, target);
    if (!rel || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) {
      throw new InternalServerErrorException('Document storage key escaped the private storage root.');
    }
    return storageKey;
  }

  private filePath(storageKey: string): string {
    const validKey = this.validateKey(storageKey);
    return resolve(this.root, validKey.split('/').join(sep));
  }

  private s3Config(): S3Config {
    const region = process.env.S3_REGION || 'us-east-1';
    const endpointValue = process.env.S3_ENDPOINT || `https://s3.${region}.amazonaws.com`;
    const bucket = process.env.S3_BUCKET;
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!bucket || !accessKeyId || !secretAccessKey) {
      throw new InternalServerErrorException('S3 private document storage is not fully configured.');
    }
    let endpoint: URL;
    try {
      endpoint = new URL(endpointValue);
    } catch {
      throw new InternalServerErrorException('S3_ENDPOINT must be a valid URL.');
    }
    if (!['https:', 'http:'].includes(endpoint.protocol) || (process.env.NODE_ENV === 'production' && endpoint.protocol !== 'https:')) {
      throw new InternalServerErrorException('S3 storage must use HTTPS in production.');
    }
    if (endpoint.search || endpoint.hash) {
      throw new InternalServerErrorException('S3_ENDPOINT cannot include a query string or fragment.');
    }
    return {
      endpoint, region, bucket, accessKeyId, secretAccessKey,
      ...(process.env.S3_SESSION_TOKEN ? { sessionToken: process.env.S3_SESSION_TOKEN } : {}),
    };
  }

  private async s3Request(method: 'PUT' | 'GET' | 'DELETE', storageKey: string, bytes?: Buffer): Promise<Response> {
    const key = this.validateKey(storageKey);
    const config = this.s3Config();
    const endpoint = new URL(config.endpoint.toString());
    const prefix = endpoint.pathname.replace(/\/+$/, '');
    const encodedBucket = encodeURIComponent(config.bucket);
    const encodedKey = key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
    endpoint.pathname = `${prefix}/${encodedBucket}/${encodedKey}`;

    const payload = bytes ?? Buffer.alloc(0);
    const payloadHash = sha256(payload);
    const { amzDate, dateStamp } = awsTimestamp(new Date());
    const baseHeaders: Record<string, string> = {
      host: endpoint.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (method === 'PUT') baseHeaders['content-type'] = 'application/octet-stream';
    if (config.sessionToken) baseHeaders['x-amz-security-token'] = config.sessionToken;

    const signedHeaderNames = Object.keys(baseHeaders).sort();
    const canonicalHeaders = signedHeaderNames
      .map((name) => name + ':' + baseHeaders[name].trim().replace(/\s+/g, ' ') + '\n')
      .join('');
    const signedHeaders = signedHeaderNames.join(';');
    const canonicalRequest = [
      method,
      endpoint.pathname,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const scope = dateStamp + '/' + config.region + '/s3/aws4_request';
    const stringToSign = 'AWS4-HMAC-SHA256\n' + amzDate + '\n' + scope + '\n' + sha256(Buffer.from(canonicalRequest));
    const dateKey = hmac(Buffer.from('AWS4' + config.secretAccessKey), dateStamp);
    const regionKey = hmac(dateKey, config.region);
    const serviceKey = hmac(regionKey, 's3');
    const signingKey = hmac(serviceKey, 'aws4_request');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    const authorization = 'AWS4-HMAC-SHA256 Credential=' + config.accessKeyId + '/' + scope
      + ', SignedHeaders=' + signedHeaders + ', Signature=' + signature;

    const headers: Record<string, string> = {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      authorization,
    };
    if (method === 'PUT') headers['content-type'] = 'application/octet-stream';
    if (config.sessionToken) headers['x-amz-security-token'] = config.sessionToken;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method,
        headers,
        ...(method === 'PUT' ? { body: new Uint8Array(payload) } : {}),
      });
    } catch {
      throw new InternalServerErrorException('Private document object-store request failed.');
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new InternalServerErrorException('Private document object-store request failed with status ' + response.status + '.');
    }
    return response;
  }

  async save(storageKey: string, bytes: Buffer): Promise<void> {
    if (this.provider() === 's3') {
      await this.s3Request('PUT', storageKey, bytes);
      return;
    }
    const target = this.filePath(storageKey);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
  }

  async read(storageKey: string): Promise<Buffer> {
    if (this.provider() === 's3') {
      const response = await this.s3Request('GET', storageKey);
      return Buffer.from(await response.arrayBuffer());
    }
    return readFile(this.filePath(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    if (this.provider() === 's3') {
      await this.s3Request('DELETE', storageKey);
      return;
    }
    await rm(this.filePath(storageKey), { force: true });
  }

  async saveGenerated(bytes: Buffer, institutionId: string, applicationId: string): Promise<string> {
    const storageKey = institutionId + '/' + applicationId + '/' + randomUUID() + '.bin';
    await this.save(storageKey, bytes);
    return storageKey;
  }
}
