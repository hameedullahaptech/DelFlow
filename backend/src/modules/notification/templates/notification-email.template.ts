import Handlebars from 'handlebars';
import type { NotificationType } from '@prisma/client';

export interface NotificationTemplateInput {
  userName: string;
  title: string;
  message: string;
  actionUrl: string;
}

const TYPE_LABELS: Record<NotificationType, string> = {
  task_assigned: 'Task assignment',
  task_status_changed: 'Task status update',
  comment_mention: 'Mention',
  due_soon: 'Upcoming due date',
  project_invite: 'Project invitation',
  report_ready: 'Report export ready',
};

/**
 * Handlebars escapes all interpolated values by default. The action URL is
 * constrained to a local application path before it reaches this template.
 */
const HTML_TEMPLATE = Handlebars.compile(`<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr><td align="center" style="padding:32px 16px">
        <table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;padding:32px">
          <tr><td>
            <p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6366f1;margin:0 0 8px">{{typeLabel}}</p>
            <h1 style="font-size:22px;margin:0 0 16px">{{title}}</h1>
            <p style="font-size:15px;line-height:1.6">Hello {{userName}},</p>
            <p style="font-size:15px;line-height:1.6">{{message}}</p>
            <p style="margin:24px 0"><a href="{{actionUrl}}" style="background:#4f46e5;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Open in DelFlow</a></p>
            <p style="font-size:12px;color:#94a3b8;margin-top:28px">DelFlow · Project collaboration</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`);

export function notificationTemplate(
  type: NotificationType,
  input: NotificationTemplateInput,
): { subject: string; text: string; html: string } {
  const subject = `${TYPE_LABELS[type]}: ${input.title}`;
  const text = `Hello ${input.userName},\n\n${input.message}\n\nOpen DelFlow: ${input.actionUrl}\n`;
  const html = HTML_TEMPLATE({ ...input, typeLabel: TYPE_LABELS[type] });
  return { subject, text, html };
}
