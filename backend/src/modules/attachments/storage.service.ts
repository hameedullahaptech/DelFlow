import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';

const KEY_PATTERN = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
const DEV_TOKEN_SECRET = 'delflow-local-dev-download-secret';

export interface DownloadTokenInput {
  attachmentId: string;
  userId: string;
  expiresAt: number;
}

interface DownloadTokenPayload extends DownloadTokenInput {
  nonce: string;
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

@Injectable()
export class StorageService {
  constructor(private readonly config: AppConfigService) {}

  get driver(): 'local' | 's3' {
    return this.config.storage.driver;
  }

  generateKey(extension: string): string {
    const safeExtension = /^\.[a-z0-9]{1,8}$/i.test(extension) ? extension.toLowerCase() : '';
    return `${randomUUID()}${safeExtension}`;
  }

  assertSafeKey(key: string): void {
    if (
      !KEY_PATTERN.test(key) ||
      key.split('/').some((segment) => segment === '..' || segment === '.')
    ) {
      throw new InternalServerErrorException('Invalid storage key');
    }
  }

  async put(key: string, data: Buffer): Promise<void> {
    this.assertSafeKey(key);
    if (this.driver === 'local') {
      const target = this.localPath(key);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, data, { flag: 'wx' });
      return;
    }
    const response = await fetch(await this.presign('PUT', key, 900), {
      method: 'PUT',
      body: data,
    });
    if (!response.ok) throw new ServiceUnavailableException('Object storage upload failed');
  }

  async read(key: string): Promise<Buffer> {
    this.assertSafeKey(key);
    if (this.driver === 'local') {
      try {
        return await readFile(this.localPath(key));
      } catch {
        throw new ServiceUnavailableException('Attachment content is unavailable');
      }
    }
    const response = await fetch(await this.presign('GET', key, 300), {
      method: 'GET',
    });
    if (!response.ok) throw new ServiceUnavailableException('Attachment content is unavailable');
    return Buffer.from(await response.arrayBuffer());
  }

  /** Missing objects are a successful no-op to keep cleanup idempotent. */
  async delete(key: string): Promise<void> {
    this.assertSafeKey(key);
    if (this.driver === 'local') {
      try {
        await unlink(this.localPath(key));
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      return;
    }
    const response = await fetch(await this.presign('DELETE', key, 300), {
      method: 'DELETE',
    });
    if (!response.ok && response.status !== 404) {
      throw new ServiceUnavailableException('Object storage deletion failed');
    }
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string | null> {
    this.assertSafeKey(key);
    if (this.driver === 'local') return null;
    return this.presign('GET', key, expiresInSeconds);
  }

  createDownloadToken(input: DownloadTokenInput): string {
    const payload: DownloadTokenPayload = { ...input, nonce: randomUUID() };
    const encoded = encodeBase64Url(JSON.stringify(payload));
    const signature = hmac(this.tokenSecret(), encoded).toString('base64url');
    return `${encoded}.${signature}`;
  }

  verifyDownloadToken(token: string, input: { attachmentId: string; userId: string }): boolean {
    const [encoded, signature, extra] = token.split('.');
    if (!encoded || !signature || extra !== undefined) return false;
    const expected = hmac(this.tokenSecret(), encoded);
    const supplied = Buffer.from(signature, 'base64url');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return false;

    let payload: DownloadTokenPayload;
    try {
      payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as DownloadTokenPayload;
    } catch {
      return false;
    }
    return (
      payload.attachmentId === input.attachmentId &&
      payload.userId === input.userId &&
      typeof payload.expiresAt === 'number' &&
      payload.expiresAt > Date.now()
    );
  }

  private tokenSecret(): string {
    return this.config.storage.downloadTokenSecret || DEV_TOKEN_SECRET;
  }

  private localPath(key: string): string {
    const configured = this.config.storage.localPath;
    const root = isAbsolute(configured) ? resolve(configured) : resolve(process.cwd(), configured);
    const target = resolve(root, key);
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      throw new InternalServerErrorException('Invalid storage key');
    }
    return target;
  }

  private async presign(
    method: 'GET' | 'PUT' | 'DELETE',
    key: string,
    expires: number,
  ): Promise<string> {
    const storage = this.config.storage;
    if (!storage.endpoint || !storage.bucket || !storage.accessKeyId || !storage.secretAccessKey) {
      throw new InternalServerErrorException('S3 storage is not configured');
    }
    const endpoint = new URL(storage.endpoint);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const objectPath = `${storage.forcePathStyle ? `/${storage.bucket}` : ''}/${key
      .split('/')
      .map(encodeRfc3986)
      .join('/')}`;
    const host = endpoint.host;
    const credentials = `${storage.accessKeyId}/${dateStamp}/${storage.region}/s3/aws4_request`;
    const query: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': credentials,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expires),
      'X-Amz-SignedHeaders': 'host',
      ...(method === 'PUT' ? { 'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD' } : {}),
    };
    const canonicalQuery = Object.entries(query)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => `${encodeRfc3986(name)}=${encodeRfc3986(value)}`)
      .join('&');
    const canonicalRequest = [
      method,
      objectPath,
      canonicalQuery,
      `host:${host}`,
      '',
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      `${dateStamp}/${storage.region}/s3/aws4_request`,
      sha256(canonicalRequest),
    ].join('\n');
    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${storage.secretAccessKey}`, dateStamp), storage.region), 's3'),
      'aws4_request',
    );
    const signature = hmac(signingKey, stringToSign).toString('hex');
    return `${endpoint.origin}${objectPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }
}
