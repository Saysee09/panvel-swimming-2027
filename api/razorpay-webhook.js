const crypto = require("crypto");

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (Buffer.isBuffer(req.body)) return resolve(req.body);
    if (typeof req.body === "string") return resolve(Buffer.from(req.body, "utf8"));
    const chunks = [];
    req.on("data", chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function verifySignature(rawBuf, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBuf).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signatureHeader).trim(), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const signature = req.headers["x-razorpay-signature"];
  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || "").trim();

  if (!secret) {
    return res.status(500).json({ ok: false, error: "Missing RAZORPAY_WEBHOOK_SECRET" });
  }

  let rawBuf;
  try {
    rawBuf = await readRawBody(req);
  } catch (err) {
    return res.status(400).json({ ok: false, error: "Unable to read raw body" });
  }

  if (!verifySignature(rawBuf, signature, secret)) {
    return res.status(401).json({ ok: false, error: "Invalid webhook signature" });
  }

  let payload;
  try {
    payload = JSON.parse(rawBuf.toString("utf8"));
  } catch (err) {
    return res.status(400).json({ ok: false, error: "Invalid JSON" });
  }

  const event = payload.event || "";
  if (event !== "payment.captured") {
    return res.status(200).json({ ok: true, ignored: event });
  }

  const payment = (payload.payload && payload.payload.payment && payload.payload.payment.entity) || {};
  const notes = payment.notes || {};

  if (appsScriptUrl) {
    try {
      await fetch(appsScriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "webhook_payment_captured",
          eventId: req.headers["x-razorpay-event-id"] || "",
          paymentId: payment.id || "",
          orderId: payment.order_id || "",
          amountInr: Number(payment.amount || 0) / 100,
          method: payment.method || "",
          contact: payment.contact || "",
          vpa: payment.vpa || "",
          rrn: (payment.acquirer_data && payment.acquirer_data.rrn) || "",
          swimmerName: notes.swimmer || "",
          parentPhone: notes.phone || "",
          eventsText: notes.events || ""
        })
      });
    } catch (err) {
      console.error("Webhook forward to Apps Script failed:", err);
    }
  }

  // Return 2xx quickly so Razorpay does not treat delivery as failed
  return res.status(200).json({ ok: true });
};
