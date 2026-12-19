export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function shell(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr><td align="center" style="padding:32px 16px">
        <table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;padding:32px">
          <tr><td>
            <h1 style="font-size:22px;margin:0 0 16px">${title}</h1>
            ${body}
            <p style="font-size:12px;color:#94a3b8;margin-top:28px">DelFlow · Project collaboration</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function taskNotificationTemplate(input: {
  userName: string;
  actorName: string;
  taskTitle: string;
  projectName: string;
  changeType: 'created' | 'status' | 'assignee';
}): { subject: string; text: string; html: string } {
  const action =
    input.changeType === 'status'
      ? 'changed the status of'
      : input.changeType === 'assignee'
        ? 'assigned you to'
        : 'assigned you to';
  const subject = `DelFlow task update: ${input.taskTitle}`;
  const text = `Hello ${input.userName}, ${input.actorName} ${action} ${input.taskTitle} in ${input.projectName}.`;
  const html = shell(
    escapeHtml(subject),
    `<p style="font-size:15px;line-height:1.6">Hello ${escapeHtml(input.userName)},</p>
     <p style="font-size:15px;line-height:1.6">${escapeHtml(input.actorName)} ${action} <strong>${escapeHtml(input.taskTitle)}</strong> in ${escapeHtml(input.projectName)}.</p>`,
  );
  return { subject, text, html };
}

export function commentMentionTemplate(input: {
  userName: string;
  actorName: string;
  taskTitle: string;
  projectName: string;
  commentExcerpt: string;
}): { subject: string; text: string; html: string } {
  const subject = `You were mentioned in ${input.taskTitle}`;
  const text = `Hello ${input.userName}, ${input.actorName} mentioned you in ${input.taskTitle} (${input.projectName}): ${input.commentExcerpt}`;
  const html = shell(
    escapeHtml(subject),
    `<p style="font-size:15px;line-height:1.6">Hello ${escapeHtml(input.userName)},</p>
     <p style="font-size:15px;line-height:1.6">${escapeHtml(input.actorName)} mentioned you in <strong>${escapeHtml(input.taskTitle)}</strong> (${escapeHtml(input.projectName)}).</p>
     <blockquote style="border-left:3px solid #cbd5e1;padding-left:12px;color:#475569">${escapeHtml(input.commentExcerpt)}</blockquote>`,
  );
  return { subject, text, html };
}
