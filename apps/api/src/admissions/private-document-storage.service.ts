import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

@Injectable()
export class PrivateDocumentStorageService {
  private readonly root: string;

  constructor() {
    this.root = resolve(process.env.DOCUMENT_STORAGE_ROOT || resolve(process.cwd(), '.private-documents'));
  }

  private filePath(storageKey: string): string {
    if (!storageKey || storageKey.includes('\0') || isAbsolute(storageKey)) {
      throw new InternalServerErrorException('Invalid private document storage key.');
    }
    const target = resolve(this.root, storageKey);
    const rel = relative(this.root, target);
    if (!rel || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) {
      throw new InternalServerErrorException('Document storage key escaped the private storage root.');
    }
    return target;
  }

  async save(storageKey: string, bytes: Buffer): Promise<void> {
    const target = this.filePath(storageKey);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.filePath(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    await rm(this.filePath(storageKey), { force: true });
  }

  async saveGenerated(bytes: Buffer, institutionId: string, applicationId: string): Promise<string> {
    const storageKey = institutionId + '/' + applicationId + '/' + randomUUID() + '.bin';
    await this.save(storageKey, bytes);
    return storageKey;
  }
}
