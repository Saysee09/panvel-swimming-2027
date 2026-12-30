const crypto = require("crypto");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    const keyId = process.env.RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";

    if (!keyId || !keySecret) {
      return res.status(500).json({ success: false, error: "Server Razorpay keys not configured" });
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ success: false, error: "Missing Razorpay payment fields" });
    }

    const expected = crypto
      .createHmac("sha256", keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const sigBuf = Buffer.from(String(razorpay_signature), "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(400).json({ success: false, error: "Invalid Razorpay signature" });
    }

    let payerInfo = {
      paidContact: "",
      paidEmail: "",
      paidMethod: "",
      paidVpa: "",
      fetchStatus: "skipped"
    };

    try {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const rzpRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
        { headers: { Authorization: `Basic ${auth}` } }
      );
      payerInfo.fetchStatus = `http_${rzpRes.status}`;

      if (rzpRes.ok) {
        const p = await rzpRes.json();
        payerInfo.paidContact = p.contact || "";
        payerInfo.paidEmail = p.email || "";
        payerInfo.paidMethod = p.method || "";
        payerInfo.paidVpa = p.vpa || (p.upi && p.upi.vpa) || "";
      } else {
        const errText = await rzpRes.text();
        console.error("Razorpay payment fetch failed:", rzpRes.status, errText);
      }
    } catch (fetchErr) {
      payerInfo.fetchStatus = "fetch_error";
      console.error("Razorpay payment fetch exception:", fetchErr.message);
    }

    return res.status(200).json({
      success: true,
      order_id: razorpay_order_id,
      payment_id: razorpay_payment_id,
      ...payerInfo
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Verification error" });
  }
};
