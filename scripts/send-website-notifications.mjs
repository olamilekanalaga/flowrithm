import { createClient } from "@supabase/supabase-js";

const eventDetails = {
  website_demo_requested: ["New Flowgrithm demo request", "/owner/leads"],
  website_contact_submitted: ["New Flowgrithm contact enquiry", "/owner/leads"],
  company_registration_submitted: ["New Flowgrithm company registration", "/owner#registrations"],
  subscription_activated: ["Flowgrithm project subscription activated", "/owner#subscriptions"],
  subscription_cancellation_requested: ["Flowgrithm subscription cancellation requested", "/owner#subscriptions"],
  subscription_cancelled: ["Flowgrithm project subscription cancelled", "/owner#subscriptions"],
};

async function sendNotification(notification, settings) {
  const [subject, path] = eventDetails[notification.event_type] ?? [];
  if (!subject) return "Unsupported outbox event.";

  const link = new URL(path, settings.siteOrigin).href;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `flowgrithm-website-${notification.id}`,
      },
      body: JSON.stringify({
        from: settings.from,
        to: [settings.to],
        subject,
        text: `${subject}\n\nRecord: ${notification.source_id}\nReview in Flowgrithm: ${link}`,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    return response.ok ? null : `Resend HTTP ${response.status}.`;
  } catch {
    return "Resend request failed or timed out.";
  }
}

async function deliverBatch() {
  const {
    FLOWGRITHM_NOTIFICATION_SUPABASE_URL: supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    RESEND_API_KEY: resendKey,
    FLOWGRITHM_NOTIFICATION_FROM: from,
    FLOWGRITHM_NOTIFICATION_TO: to,
    SITEFLOW_URL: siteOrigin,
  } = process.env;

  if (!supabaseUrl || !serviceKey || !resendKey || !from || !to || !siteOrigin) {
    throw new Error("Set the Supabase, Resend, sender, recipient and site variables described in the review guide.");
  }

  const site = new URL(siteOrigin);
  const database = new URL(supabaseUrl);
  if (site.protocol !== "https:" || database.protocol !== "https:") {
    throw new Error("Use HTTPS for the production site and the explicitly selected Supabase project.");
  }

  const client = createClient(database.origin, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.rpc("claim_website_email_outbox", { p_limit: 5 });
  if (error) throw new Error(`Outbox claim failed (${error.code ?? "unknown"}).`);

  let sent = 0;
  let pending = 0;
  for (const notification of data ?? []) {
    const problem = await sendNotification(notification, { resendKey, from, to, siteOrigin: site.origin });
    const resolved = await client.rpc("finish_website_email_outbox", {
      p_id: notification.id,
      p_lease_token: notification.lease_token,
      p_sent: problem === null,
      p_error: problem,
    });
    if (!resolved.error && resolved.data === true && !problem) sent++;
    else pending++;
  }

  console.log(`Flowgrithm outbox: ${sent} delivered, ${pending} pending or failed.`);
  if (pending) process.exitCode = 1;
}

if (process.argv[2] === "--send") {
  try {
    await deliverBatch();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Notification delivery failed.");
    process.exitCode = 1;
  }
} else {
  console.log("Delivery is off. Use --send only after configuring and approving email delivery.");
}
