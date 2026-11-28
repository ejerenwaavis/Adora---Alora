const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { formLimiter } = require('../middleware/rateLimiter');
const { antiBotShield } = require('../middleware/antiBot');
const { sendCafeOrderReceipt, sendCafeOrderReady } = require('../services/mailer');
const { validateName, validateEmail, validatePhone } = require('../utils/validation');

// Create a new order (Checkout)
router.post('/', formLimiter, antiBotShield(), async (req, res) => {
  try {
    const { customerName, customerPhone, customerEmail, items, totalAmountKobo, user: bodyUser, userId } = req.body;

    const nameCheck = validateName(customerName, 'Full name');
    if (!nameCheck.valid) {
      return res.status(400).json({ success: false, error: nameCheck.error });
    }
    const phoneCheck = validatePhone(customerPhone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, error: phoneCheck.error });
    }
    const emailCheck = validateEmail(customerEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, error: emailCheck.error });
    }
    
    let associatedUser = bodyUser || userId || null;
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

    // Create the Order document in PENDING state
    const newOrder = new Order({
      customerName: nameCheck.normalized,
      customerPhone: phoneCheck.normalized,
      customerEmail: emailCheck.normalized,
      user: associatedUser || undefined,
      items,
      totalAmountKobo,
      status: 'PENDING'
    });

    await newOrder.save();

    let authorizationUrl = '';
    let accessCode = '';
    let paystackRef = '';

    const paystackKey = process.env.PAYSTACK_SECRET_KEY;

    if (paystackKey && !paystackKey.includes('replace') && paystackKey.length > 20) {
      try {
        const reference = `aora_order_${newOrder._id}_${Date.now()}`;
        const callbackUrl = `${req.protocol}://${req.get('host')}/cafe?reference=${reference}`;

        const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            email: newOrder.customerEmail,
            amount: totalAmountKobo,
            reference,
            callback_url: callbackUrl,
            metadata: {
              paymentType: 'cafe_order',
              orderId: newOrder._id.toString(),
              orderNumber: newOrder.orderNumber
            }
          })
        });
        
        const pData = await paystackRes.json();
        if (pData.status && pData.data) {
          authorizationUrl = pData.data.authorization_url;
          accessCode = pData.data.access_code || '';
          paystackRef = pData.data.reference;
        } else {
          console.error('Paystack initialization failed:', pData.message);
          return res.status(400).json({ 
            success: false, 
            error: pData.message || 'Payment initialization failed with Paystack.' 
          });
        }
      } catch (err) {
        console.error('Paystack fetch error:', err.message);
        return res.status(500).json({ 
          success: false, 
          error: `Payment service communication error: ${err.message}` 
        });
      }
    } else {
      return res.status(500).json({
        success: false,
        error: 'Paystack is not configured. Please check server environment keys.'
      });
    }

    newOrder.paymentReference = paystackRef;
    await newOrder.save();
    
    // Notifications and kitchen preparation are strictly dispatched upon Paystack payment confirmation in fulfillPayment
    
    res.status(201).json({ 
      success: true, 
      order: newOrder,
      message: 'Order placed successfully. Redirect to payment.',
      authorizationUrl,
      accessCode,
      reference: paystackRef
    });
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ success: false, error: 'Failed to create order' });
  }
});

// Cancel an unpaid pending order (atomic one-way state machine; PAID records are immutable)
router.post('/:id/cancel', async (req, res) => {
  try {
    const updated = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        paymentStatus: 'PENDING',
        status: { $nin: ['CANCELLED', 'ACCEPTED', 'PREPARING', 'READY', 'COMPLETED'] }
      },
      { $set: { paymentStatus: 'CANCELLED', status: 'CANCELLED' } },
      { new: true }
    );

    return res.status(200).json({
      success: true,
      cancelled: Boolean(updated),
      message: updated ? 'Order marked as cancelled.' : 'No-op: order already resolved.',
      order: updated
    });
  } catch (error) {
    console.error('Error cancelling order:', error);
    res.status(500).json({ success: false, error: 'Failed to cancel order' });
  }
});

// Get all active orders (For the KDS and Admin)
router.get('/active', async (req, res) => {
  try {
    const orders = await Order.find({ 
      paymentStatus: 'PAID',
      status: { $in: ['ACCEPTED', 'PREPARING', 'READY'] } 
    }).sort({ createdAt: 1 });
    
    res.json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch orders' });
  }
});

// Get single order details (For confirmation & receipt view)
router.get('/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }
    res.json({ success: true, order });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch order' });
  }
});

// Update order status (KDS Action)
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const prevOrder = await Order.findById(req.params.id);
    if (!prevOrder) {
      return res.status(404).json({ success: false, error: 'Order not found' });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id, 
      { status }, 
      { new: true }
    );
    
    // Broadcast via WebSockets to the KDS
    const io = req.app.get('io');
    if (io) {
      io.emit('order_updated', order);
    }
    
    // Trigger ready email notification when kitchen marks order READY
    if (status === 'READY' && order.customerEmail && order.customerEmail !== 'guest@aorahouse.com') {
      sendCafeOrderReady({ order }).catch(e => console.warn('Cafe order ready email error:', e.message));
    }

    // Non-blocking activity logging (extract user if token present)
    let staffId = req.user?._id || null;
    if (!staffId && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const decoded = jwt.verify(req.headers.authorization.slice(7), process.env.JWT_SECRET || 'aora_jwt_secret_key_2026');
        staffId = decoded?.sub || decoded?.id || null;
      } catch (_) {}
    }
    const logActivity = require('../utils/activityLogger');
    const orderShortId = order.orderNumber || `#${order._id.toString().slice(-4).toUpperCase()}`;
    await logActivity({
      user: staffId,
      action: 'takeout_order_status_update',
      category: 'CAFE',
      itemAffected: `Takeout ${orderShortId} (${order.customerName}) → ${order.status}`,
      entityModel: 'Order',
      entityId: order._id,
      description: `KDS updated takeout order ${orderShortId} (${order.customerName}) from ${prevOrder.status} to ${order.status}`
    });
    
    res.json({ success: true, order });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update order' });
  }
});

module.exports = router;
