const crypto = require("crypto");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  try {
    const { amount, currency = "INR", receipt } = req.body || {};
    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount < 100) {
      return res.status(400).json({
        success: false,
        error: "Invalid amount. Minimum amount is 100 paise (₹1.00)."
      });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return res.status(401).json({
        success: false,
        error: "Razorpay credentials are not configured on the server."
      });
    }

    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const safeReceipt = String(receipt || `pnv_${Date.now()}`).slice(0, 40);

    const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: Math.round(numericAmount),
        currency,
        receipt: safeReceipt
      })
    });

    const data = await rzRes.json();

    if (!rzRes.ok) {
      if (rzRes.status === 401) {
        return res.status(401).json({
          success: false,
          error: "Razorpay authentication failed."
        });
      }
      return res.status(500).json({
        success: false,
        error: data?.error?.description || "Failed to create Razorpay order."
      });
    }

    return res.status(200).json({
      success: true,
      order_id: data.id,
      amount: data.amount,
      currency: data.currency
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message || "Internal server error while creating order."
    });
  }
};
