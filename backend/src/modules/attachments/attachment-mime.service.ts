import { BadRequestException, Injectable } from '@nestjs/common';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
]);

export interface DetectedFileType {
  mimeType: string;
  extension: string;
}

@Injectable()
export class AttachmentMimeService {
  detect(buffer: Buffer): DetectedFileType {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new BadRequestException('Attachment file is empty');
    }
    if (buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException('Attachment files may not exceed 25 MB');
    }

    const starts = (bytes: number[]): boolean =>
      bytes.every((byte, index) => buffer[index] === byte);
    const ascii = (value: string): boolean =>
      buffer.subarray(0, value.length).toString('latin1') === value;

    let detected: DetectedFileType | null = null;
    if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      detected = { mimeType: 'image/png', extension: '.png' };
    } else if (starts([0xff, 0xd8, 0xff])) {
      detected = { mimeType: 'image/jpeg', extension: '.jpg' };
    } else if (ascii('GIF87a') || ascii('GIF89a')) {
      detected = { mimeType: 'image/gif', extension: '.gif' };
    } else if (ascii('RIFF') && buffer.subarray(8, 12).toString('latin1') === 'WEBP') {
      detected = { mimeType: 'image/webp', extension: '.webp' };
    } else if (ascii('%PDF-')) {
      detected = { mimeType: 'application/pdf', extension: '.pdf' };
    } else if (starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
      detected = { mimeType: 'application/msword', extension: '.doc' };
    } else if (starts([0x50, 0x4b, 0x03, 0x04])) {
      detected = this.detectZip(buffer);
    }

    if (!detected || !ALLOWED_MIME.has(detected.mimeType)) {
      throw new BadRequestException('Attachment file type is not allowed');
    }
    return detected;
  }

  private detectZip(buffer: Buffer): DetectedFileType {
    const contents = buffer.toString('latin1');
    if (contents.includes('word/document.xml')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: '.docx',
      };
    }
    if (contents.includes('xl/workbook.xml')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extension: '.xlsx',
      };
    }
    if (contents.includes('ppt/presentation.xml')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        extension: '.pptx',
      };
    }
    return { mimeType: 'application/zip', extension: '.zip' };
  }
}
