const Razorpay = require("razorpay");

const FEE_PER_EVENT_INR = 100;

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed. Use POST." });
  }

  try {
    const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

    if (!keyId || !keySecret) {
      return res.status(500).json({
        success: false,
        error: "Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET in Vercel Environment Variables."
      });
    }

    const body = typeof req.body === "string"
      ? JSON.parse(req.body || "{}")
      : (req.body || {});

    const events = Array.isArray(body.events) ? body.events.filter(Boolean) : [];
    let amountInr = 0;

    // Calculate server-side from events (₹100 each) so the amount cannot be tampered with
    if (events.length > 0) {
      amountInr = events.length * FEE_PER_EVENT_INR;
    } else if (body.amount !== undefined && Number(body.amount) > 0) {
      amountInr = Number(body.amount);
    }

    const amountPaise = Math.round(amountInr * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return res.status(400).json({
        success: false,
        error: "Invalid amount or no events selected."
      });
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret
    });

    const receipt = `pnv_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`.slice(0, 40);

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes: {
        swimmer: String(body.fullName || "").trim().slice(0, 100),
        phone: String(body.parentPhone || "").replace(/\D/g, "").slice(-10),
        events: events.join(", ").slice(0, 250)
      }
    });

    return res.status(200).json({
      success: true,
      orderId: order.id,
      id: order.id,
      keyId,
      key: keyId,
      amount: order.amount,
      currency: order.currency
    });
  } catch (err) {
    const status = err && Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;
    const message =
      (err && err.error && err.error.description) ||
      (err && err.message) ||
      "Failed to create Razorpay order.";
    console.error("create-order error:", err);
    return res.status(status).json({ success: false, error: message });
  }
};
