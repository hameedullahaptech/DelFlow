import { Injectable } from '@nestjs/common';

const MENTION_PATTERN = /@\[([^\]]{1,100})\]\(([0-9a-fA-F-]{36})\)/g;

export interface MentionToken {
  userId: string;
  displayName: string;
}

export interface SanitizedComment {
  html: string;
  plain: string;
  mentions: MentionToken[];
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

@Injectable()
export class CommentSanitizerService {
  parseMentions(content: string): MentionToken[] {
    const found = new Map<string, MentionToken>();
    for (const match of content.matchAll(MENTION_PATTERN)) {
      const displayName = match[1]?.trim();
      const userId = match[2];
      if (!displayName || !userId) continue;
      if (!found.has(userId)) found.set(userId, { userId, displayName });
    }
    return [...found.values()];
  }

  sanitize(content: string, validUserIds: readonly string[]): SanitizedComment {
    const clean = content
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 5000);
    const valid = new Set(validUserIds);
    const plain = clean
      .replace(MENTION_PATTERN, (_match, name: string) => `@${name}`)
      .replace(/<[^>]*>/g, '')
      .trim();

    let html = escapeHtml(clean);
    html = html.replace(MENTION_PATTERN, (_match, name: string, userId: string) => {
      if (!valid.has(userId)) return '';
      return `<span class="mention" data-user-id="${userId}">@${name}</span>`;
    });
    html = html.replace(
      /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>',
    );
    html = html.replace(/`([^`\n]{1,200})`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*\n]{1,500})\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*\n]{1,500})\*/g, '<em>$1</em>');
    html = html.replace(/\r?\n/g, '<br />');

    return {
      html,
      plain,
      mentions: this.parseMentions(clean).filter((mention) => valid.has(mention.userId)),
    };
  }
}
