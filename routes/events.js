const express = require('express');
const router  = express.Router();
const { requireAuth, requireRole } = require('../middleware/auth');

const EventRecord = require('../models/EventRecord');
const EventBooking = require('../models/EventBooking');
const { sendEventTicketConfirmation } = require('../services/mailer');
const { validateName, validateEmail, validatePhone } = require('../utils/validation');

// Public event listing
router.get('/', async (req, res) => {
  try {
    const events = await EventRecord.find({ status: 'published', startDate: { $gte: new Date() } }).sort('startDate');
    res.json(events);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Cancel an unpaid pending event booking (atomic one-way state machine; PAID records are immutable)
router.post('/bookings/:id/cancel', async (req, res) => {
  try {
    const updated = await EventBooking.findOneAndUpdate(
      {
        _id: req.params.id,
        paymentStatus: 'PENDING',
        status: { $nin: ['cancelled', 'confirmed', 'refunded'] }
      },
      { $set: { paymentStatus: 'CANCELLED', status: 'cancelled' } },
      { new: true }
    );

    return res.status(200).json({
      success: true,
      cancelled: Boolean(updated),
      message: updated ? 'Event booking marked as cancelled.' : 'No-op: booking already resolved.',
      booking: updated
    });
  } catch (err) {
    console.error('Error cancelling event booking:', err);
    res.status(500).json({ success: false, error: 'Failed to cancel event booking' });
  }
});

router.get('/:slug', async (req, res) => {
  try {
    const event = await EventRecord.findOne({ slug: req.params.slug, status: 'published' });
    if (!event) return res.status(404).json({ error: 'Event not found' });
    res.json(event);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch event details' });
  }
});

// Admin event management
router.post('/',          requireAuth, requireRole('admin', 'content_editor'), (req, res) => res.json({ status: 'Phase 10 — pending implementation' }));
router.patch('/:id',      requireAuth, requireRole('admin', 'content_editor'), (req, res) => res.json({ status: 'Phase 10 — pending implementation' }));
router.patch('/:id/publish', requireAuth, requireRole('admin'), (req, res) => res.json({ status: 'Phase 10 — pending implementation' }));
router.delete('/:id',     requireAuth, requireRole('admin'), (req, res) => res.json({ status: 'Phase 10 — pending implementation' }));

// Internal event ticket purchase (Phase 10)
router.post('/:id/book', async (req, res) => {
  try {
    const event = await EventRecord.findById(req.params.id);
    if (!event) return res.status(404).json({ error: 'Event not found' });
    
    if (event.bookingDestination !== 'internal') {
      return res.status(400).json({ error: 'This event must be booked through the external partner URL.' });
    }

    const { customerName, customerEmail, customerPhone, ticketQuantity } = req.body;
    const nameCheck = validateName(customerName, 'Full name');
    if (!nameCheck.valid) return res.status(400).json({ error: nameCheck.error });
    const emailCheck = validateEmail(customerEmail);
    if (!emailCheck.valid) return res.status(400).json({ error: emailCheck.error });

    let normalizedPhone = '';
    if (customerPhone && String(customerPhone).trim() !== '') {
      const phoneCheck = validatePhone(customerPhone);
      if (!phoneCheck.valid) return res.status(400).json({ error: phoneCheck.error });
      normalizedPhone = phoneCheck.normalized;
    }
    
    const qty = ticketQuantity ? parseInt(ticketQuantity, 10) : 1;
    
    if (event.capacity && (event.ticketsSold + qty > event.capacity)) {
      return res.status(400).json({ error: 'Not enough tickets available.' });
    }

    const totalKobo = (event.priceKobo || 0) * qty;

    let associatedUser = req.user?.id || req.user?._id || req.body.userId || null;
    if (!associatedUser && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const token = req.headers.authorization.slice(7);
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded && (decoded.sub || decoded.id || decoded._id)) {
          associatedUser = decoded.sub || decoded.id || decoded._id;
        }
      } catch (e) {}
    }

    // If paid event, create PENDING EventBooking and initialize Paystack transaction
    if (totalKobo > 0) {
      const paystack = require('../services/paystack');
      const reference = paystack.generateReference('AH-EVENT');
      const eventPath = event.slug ? `/events/${event.slug}` : '/events';
      const callbackUrl = `${req.protocol}://${req.get('host')}${eventPath}?reference=${reference}`;

      const pendingBooking = new EventBooking({
        event: event._id,
        user: associatedUser || undefined,
        customerName: nameCheck.normalized,
        customerEmail: emailCheck.normalized,
        customerPhone: normalizedPhone,
        ticketQuantity: qty,
        amountPaidKobo: totalKobo,
        paymentReference: reference,
        paymentStatus: 'PENDING',
        status: 'pending_payment'
      });
      await pendingBooking.save();

      const pData = await paystack.initialize({
        email: emailCheck.normalized,
        amountKobo: totalKobo,
        reference,
        callbackUrl,
        metadata: {
          paymentType: 'event_ticket',
          eventId: event._id.toString(),
          bookingId: pendingBooking._id.toString(),
          customerName: nameCheck.normalized,
          customerEmail: emailCheck.normalized,
          customerPhone: normalizedPhone,
          ticketQuantity: qty,
          userId: associatedUser ? associatedUser.toString() : undefined
        }
      });

      return res.json({
        success: true,
        requiresPayment: true,
        authorizationUrl: pData.authorization_url,
        accessCode: pData.access_code,
        reference: pData.reference,
        booking: pendingBooking
      });
    }

    // Free event: Confirm immediately
    const booking = new EventBooking({
      event: event._id,
      user: associatedUser || undefined,
      customerName: nameCheck.normalized,
      customerEmail: emailCheck.normalized,
      customerPhone: normalizedPhone,
      ticketQuantity: qty,
      amountPaidKobo: 0,
      paymentStatus: 'PAID',
      status: 'confirmed'
    });
    
    await booking.save();
    
    event.ticketsSold = (event.ticketsSold || 0) + qty;
    if (event.capacity && event.ticketsSold >= event.capacity) {
      event.status = 'sold_out';
    }
    await event.save();

    // Trigger ticket confirmation email with .ics attachment
    try {
      sendEventTicketConfirmation({
        user: { email: customerEmail, firstName: customerName },
        event,
        booking
      }).catch(e => console.warn('Event ticket email error:', e.message));
    } catch (mailErr) {
      console.warn('Event ticket email trigger error:', mailErr.message);
    }
    
    res.json({ message: 'Booking successful!', booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
