import { json } from "./shared.mjs";

export async function crmV2Route(request, env, url) {
  if (request.method !== "GET") {
    return json({ ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Only GET is supported by this v2 foundation endpoint." } }, 405);
  }

  if (url.pathname === "/admin/stats/api/v2/health") {
    return json({ ok: true, data: { api: "crm", version: 2, status: "ready" } });
  }

  if (url.pathname === "/admin/stats/api/v2/counters") {
    const result = await env.DB.prepare(
      "SELECT " +
      "(SELECT COUNT(*) FROM chat_conversations WHERE status='open' AND unread_for_admin=1) AS unread_chats, " +
      "(SELECT COUNT(*) FROM email_messages WHERE direction='inbound' AND is_read=0) AS unread_emails, " +
      "(SELECT COUNT(*) FROM tasks WHERE status='open' AND due_at IS NOT NULL AND datetime(due_at)<=CURRENT_TIMESTAMP) AS due_tasks, " +
      "(SELECT COUNT(*) FROM leads WHERE datetime(created_at)>=datetime('now','-24 hours')) AS new_leads"
    ).first();

    return json({
      ok: true,
      data: {
        unread_chats: Number(result?.unread_chats || 0),
        unread_emails: Number(result?.unread_emails || 0),
        due_tasks: Number(result?.due_tasks || 0),
        new_leads: Number(result?.new_leads || 0)
      },
      meta: { generated_at: new Date().toISOString() }
    });
  }

  return json({ ok: false, error: { code: "NOT_FOUND", message: "CRM API v2 route not found." } }, 404);
}
