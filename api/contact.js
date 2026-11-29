export default async function handler(req, res) {
  // CORS & Methods
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  try {
    const { name, email, phone, department, bookingNumber, message } = req.body || {};

    if (!name || !email || !message) {
      return res.status(400).json({
        success: false,
        error: 'Please provide all required fields: name, email, and message.'
      });
    }

    // Basic email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a valid email address.'
      });
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    const supportEmail = process.env.SUPPORT_NOTIFICATION_EMAIL || process.env.OWNER_NOTIFICATION_EMAIL || 'support@ticketmahal.com';
    const fromAddress = process.env.RESEND_FROM_EMAIL || 'Ticket Mahal Concierge <onboarding@resend.dev>';

    let deliveredViaResend = false;
    let resendId = null;

    if (resendApiKey) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resendApiKey}`
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [supportEmail],
            reply_to: email,
            subject: `[Contact Inquiry - ${department || 'General'}] from ${name}`,
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #EDE3D5; border-radius: 8px;">
                <h2 style="color: #7A1F2B; margin-top: 0;">New Ticket Mahal Patron Inquiry</h2>
                <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
                  <tr><td style="padding: 6px 0; color: #888;">Name:</td><td style="padding: 6px 0; font-weight: bold;">${name}</td></tr>
                  <tr><td style="padding: 6px 0; color: #888;">Email:</td><td style="padding: 6px 0;"><a href="mailto:${email}">${email}</a></td></tr>
                  <tr><td style="padding: 6px 0; color: #888;">Phone:</td><td style="padding: 6px 0;">${phone || '—'}</td></tr>
                  <tr><td style="padding: 6px 0; color: #888;">Department:</td><td style="padding: 6px 0; font-weight: bold;">${department || 'General'}</td></tr>
                  <tr><td style="padding: 6px 0; color: #888;">Booking #:</td><td style="padding: 6px 0; font-family: monospace;">${bookingNumber || '—'}</td></tr>
                </table>
                <div style="background-color: #FAF6EE; padding: 15px; border-radius: 6px; font-size: 14px; line-height: 1.5; color: #292725;">
                  <strong>Message:</strong><br/>
                  ${message.replace(/\n/g, '<br/>')}
                </div>
                <p style="font-size: 11px; color: #999; margin-top: 20px;">Dispatched via Ticket Mahal Customer Concierge API &bull; ticketmahal.com</p>
              </div>
            `
          })
        });

        if (response.ok) {
          const data = await response.json();
          deliveredViaResend = true;
          resendId = data.id;
        } else {
          console.warn('[Contact API] Resend non-200 response:', response.status);
        }
      } catch (err) {
        console.warn('[Contact API] Resend dispatch error:', err.message);
      }
    } else {
      console.log('[Contact API Log - No Resend Key]', {
        timestamp: new Date().toISOString(),
        name,
        email,
        phone,
        department,
        bookingNumber,
        messagePreview: message.substring(0, 100)
      });
    }

    return res.status(200).json({
      success: true,
      delivered: deliveredViaResend,
      resendId: resendId,
      message: 'Your inquiry has been logged with Ticket Mahal Customer Concierge. We will get back to you shortly.'
    });

  } catch (error) {
    console.error('[Contact API Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'An internal server error occurred while processing your message.'
    });
  }
}
