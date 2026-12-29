import { pushNotify } from "./push.mjs";

/* The collector saves website enquiries; this sends one phone alert for those not yet announced. */
export async function notifyNewLeads(env, notify = pushNotify) {
  const found = await env.DB.prepare(
    "SELECT a.lead_id,l.name FROM lead_activity a JOIN leads l ON l.id=a.lead_id " +
    "WHERE a.activity_type IN ('rural_internet_lead','moving_lead','home_security_lead','recommendation_lead','repeat_enquiry') " +
    "AND a.created_at>=datetime('now','-15 minutes') " +
    "AND NOT EXISTS (SELECT 1 FROM lead_activity p WHERE p.lead_id=a.lead_id AND p.activity_type='push_sent' AND p.id>a.id) " +
    "ORDER BY a.id LIMIT 20"
  ).all();
  const rows = found.results || [];
  if (!rows.length) return { announced: 0 };
  const ids = [...new Set(rows.map(row => row.lead_id))];
  const result = await notify(env, {
    title: ids.length === 1 ? "New website lead" : ids.length + " new website leads",
    body: ids.length === 1 ? rows[0].name + " is waiting for a call." : "Open the CRM to call them back.",
    url: "/admin/stats/"
  });
  if (!result.sent) return { announced: 0 };
  await env.DB.batch(ids.map(id => env.DB.prepare("INSERT INTO lead_activity(lead_id,activity_type,details) VALUES(?,'push_sent','Phone alert sent')").bind(id)));
  return { announced: ids.length };
}
