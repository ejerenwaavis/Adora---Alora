import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import styles from './EventCheckoutModal.module.css';
import { validateName, validateEmail, validatePhone } from '../utils/validation';
import { openPaystackInline } from '../utils/paystackInline';
import OrderConfirmationModal from './OrderConfirmationModal';

export default function EventCheckoutModal({ event, onClose, onComplete }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [fieldErrors, setFieldErrors] = useState({});
  const [form, setForm] = useState(() => {
    try {
      const savedStr = sessionStorage.getItem('ah_backup_event_cart');
      if (savedStr) {
        const saved = JSON.parse(savedStr);
        if (saved && saved.eventId === event._id) {
          return {
            customerName: saved.customerName || (user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : ''),
            customerEmail: saved.customerEmail || user?.email || '',
            customerPhone: saved.customerPhone || user?.phone || '',
            ticketQuantity: saved.ticketQuantity || 1
          };
        }
      }
    } catch (_) {}
    return {
      customerName: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : '',
      customerEmail: user?.email || '',
      customerPhone: user?.phone || '',
      ticketQuantity: 1
    };
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Awaiting Payment & Ticket Confirmation Modal State
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [confirmationState, setConfirmationState] = useState('verifying'); // 'verifying' | 'success' | 'failed'
  const [confirmedTicket, setConfirmedTicket] = useState(null);
  const [verifyError, setVerifyError] = useState(null);

  // One-way synchronous lock per checkout session
  const isResolvedRef = useRef(false);
  const isInlineOpenRef = useRef(false);
  const pollIntervalRef = useRef(null);

  useEffect(() => {
    if (user) {
      setForm(prev => ({
        ...prev,
        customerName: prev.customerName || `${user.firstName || ''} ${user.lastName || ''}`.trim(),
        customerEmail: prev.customerEmail || user.email || '',
        customerPhone: prev.customerPhone || user.phone || ''
      }));
    }
  }, [user]);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, []);

  const price = event.priceKobo || 0;
  const totalKobo = price * (Number(form.ticketQuantity) || 1);

  const clearPendingEventStorage = () => {
    sessionStorage.removeItem('ah_pending_event_ref');
    sessionStorage.removeItem('ah_pending_event_booking_id');
    sessionStorage.removeItem('ah_event_checkout_start_time');
  };

  const restoreEventCartFromBackup = () => {
    try {
      const savedStr = sessionStorage.getItem('ah_backup_event_cart');
      if (savedStr) {
        const saved = JSON.parse(savedStr);
        if (saved && saved.eventId === event._id) {
          setForm(prev => ({
            ...prev,
            customerName: saved.customerName || prev.customerName,
            customerEmail: saved.customerEmail || prev.customerEmail,
            customerPhone: saved.customerPhone || prev.customerPhone,
            ticketQuantity: saved.ticketQuantity || prev.ticketQuantity || 1
          }));
        }
      }
    } catch (_) {}
  };

  const buildTicketPayload = (data, fallbackBooking = null) => {
    const bookingObj = data?.booking || fallbackBooking || {};
    const bookingId = bookingObj._id || data?.bookingId || '';
    const qty = Number(bookingObj.ticketQuantity || data?.ticketQuantity || form.ticketQuantity || 1);
    const ticketReference =
      data?.ticketReference ||
      (bookingId ? `#EV-${String(bookingId).slice(-6).toUpperCase()}` : `#EV-${(data?.reference || 'TICKET').slice(-6).toUpperCase()}`);

    return {
      _id: bookingId,
      ticketReference,
      orderNumber: ticketReference,
      customerName: bookingObj.customerName || data?.customerName || form.customerName,
      customerEmail: bookingObj.customerEmail || data?.customerEmail || form.customerEmail,
      customerPhone: bookingObj.customerPhone || data?.customerPhone || form.customerPhone,
      totalAmountKobo: bookingObj.amountPaidKobo ?? (data?.amountNaira ? data.amountNaira * 100 : totalKobo),
      items: [
        {
          name: `${event.title} (${event.date || ''})`.trim(),
          quantity: qty,
          priceKobo: price
        }
      ]
    };
  };

  // Synchronous onClose handler for Paystack Inline & manual cancel
  const handleCancelEventCheckout = (bookingIdOverride = null) => {
    if (isResolvedRef.current) return;
    isResolvedRef.current = true;
    isInlineOpenRef.current = false;

    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    const pendingBookingId =
      (typeof bookingIdOverride === 'string' && bookingIdOverride) ||
      sessionStorage.getItem('ah_pending_event_booking_id');

    // 1. Immediately clear pending event refs from sessionStorage
    clearPendingEventStorage();

    // 2. Close awaiting-payment modal & restore guest's event ticket selection
    setShowConfirmation(false);
    setLoading(false);
    setVerifyError(null);
    restoreEventCartFromBackup();

    // 3. Fire a single background cancellation call (atomic PENDING -> CANCELLED)
    if (pendingBookingId) {
      fetch(`/api/events/bookings/${pendingBookingId}/cancel`, { method: 'POST' }).catch(() => {});
    }
  };

  const verifyEventPayment = async (ref, fallbackBooking = null) => {
    setConfirmationState('verifying');
    setShowConfirmation(true);
    try {
      const res = await fetch(`/api/payments/verify/${encodeURIComponent(ref)}`);
      const data = await res.json();

      if (data.success && data.status === 'success') {
        clearPendingEventStorage();
        sessionStorage.removeItem('ah_backup_event_cart');
        setConfirmedTicket(buildTicketPayload(data, fallbackBooking));
        setConfirmationState('success');
        setLoading(false);
        return true;
      }

      if (data.status === 'cancelled' || data.gatewayStatus === 'abandoned' || data.gatewayStatus === 'failed') {
        clearPendingEventStorage();
        restoreEventCartFromBackup();
        setShowConfirmation(false);
        setLoading(false);
        return true;
      }
      return false;
    } catch (err) {
      console.warn('Event payment verify error:', err);
      return false;
    }
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget && !loading && !showConfirmation) {
      onClose();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nameCheck = validateName(form.customerName, 'Full name');
    const emailCheck = validateEmail(form.customerEmail);
    let phoneCheck = { valid: true, normalized: '' };
    if (form.customerPhone && String(form.customerPhone).trim() !== '') {
      phoneCheck = validatePhone(form.customerPhone);
    }

    const nextFieldErrors = {
      ...(nameCheck.valid ? {} : { customerName: nameCheck.error }),
      ...(emailCheck.valid ? {} : { customerEmail: emailCheck.error }),
      ...(phoneCheck.valid ? {} : { customerPhone: phoneCheck.error })
    };
    setFieldErrors(nextFieldErrors);

    if (!nameCheck.valid || !emailCheck.valid || !phoneCheck.valid) {
      const firstErr = nameCheck.error || emailCheck.error || phoneCheck.error;
      setError(firstErr);
      toast.error(firstErr);
      return;
    }
    const normalizedPhone = phoneCheck.normalized;

    isResolvedRef.current = false;
    isInlineOpenRef.current = false;
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    setLoading(true);
    setError(null);
    setVerifyError(null);

    try {
      const token = localStorage.getItem('aa_access_token');
      const res = await axios.post(
        `/api/events/${event._id}/book`,
        {
          ...form,
          customerName: nameCheck.normalized,
          customerEmail: emailCheck.normalized,
          customerPhone: normalizedPhone,
          userId: user?._id
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        }
      );

      if (res.data.requiresPayment && (res.data.accessCode || res.data.authorizationUrl)) {
        const paystackRef = res.data.reference || '';
        const bookingObj = res.data.booking || null;
        const bookingId = bookingObj?._id || '';

        sessionStorage.setItem('ah_pending_event_ref', paystackRef);
        sessionStorage.setItem('ah_pending_event_booking_id', bookingId);
        sessionStorage.setItem('ah_event_checkout_start_time', Date.now().toString());
        sessionStorage.setItem('ah_backup_event_cart', JSON.stringify({
          eventId: event._id,
          eventSlug: event.slug,
          eventTitle: event.title,
          eventDate: event.date,
          eventTime: event.time,
          priceKobo: price,
          ticketQuantity: Number(form.ticketQuantity) || 1,
          customerName: nameCheck.normalized,
          customerEmail: emailCheck.normalized,
          customerPhone: normalizedPhone
        }));

        setConfirmedTicket(buildTicketPayload({ reference: paystackRef }, bookingObj));
        setConfirmationState('verifying');
        setShowConfirmation(true);
        isInlineOpenRef.current = true;

        openPaystackInline({
          accessCode: res.data.accessCode,
          authorizationUrl: res.data.authorizationUrl,
          onSuccess: (trx) => {
            if (isResolvedRef.current) return;
            isResolvedRef.current = true;
            isInlineOpenRef.current = false;
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            verifyEventPayment(trx?.reference || paystackRef, bookingObj);
          },
          onClose: () => {
            handleCancelEventCheckout(bookingId);
          }
        });
        return;
      }

      if (res.status === 200) {
        isResolvedRef.current = true;
        clearPendingEventStorage();
        sessionStorage.removeItem('ah_backup_event_cart');
        setConfirmedTicket(buildTicketPayload(res.data, res.data.booking));
        setConfirmationState('success');
        setShowConfirmation(true);
        setLoading(false);
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to complete booking. Please try again.';
      setError(msg);
      toast.error(msg);
      setLoading(false);
    }
  };

  if (showConfirmation) {
    return (
      <OrderConfirmationModal
        isOpen={showConfirmation}
        mode="event"
        state={confirmationState}
        order={confirmedTicket}
        error={verifyError}
        onCancel={() => handleCancelEventCheckout()}
        onClose={() => {
          setShowConfirmation(false);
          if (confirmationState === 'success') {
            if (onComplete) onComplete();
            onClose();
          }
        }}
      />
    );
  }

  return (
    <div className={styles.overlay} onClick={handleOverlayClick}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2>Checkout: {event.title}</h2>
          {!loading && <button className={styles.closeBtn} onClick={onClose}>&times;</button>}
        </div>

        <div className={styles.body}>
          <form id="event-checkout-form" onSubmit={handleSubmit}>
            <div className={styles.summary}>
              <h3>Event Summary</h3>
              <p>{event.date} at {event.time}</p>
              <p>{event.isFree ? 'Free' : `₦${(price / 100).toLocaleString()} per ticket`}</p>
            </div>

            {error && <p style={{ color: 'red', marginBottom: '1rem', fontSize: '0.9rem' }}>{error}</p>}

            <div className={styles.formGroup}>
              <label>Ticket Quantity</label>
              <input 
                type="number" 
                min="1" 
                max={event.capacity ? event.capacity - (event.ticketsSold || 0) : 10} 
                className={styles.input} 
                value={form.ticketQuantity} 
                onChange={e => {
                  const val = e.target.value;
                  if (val === '') {
                    setForm({...form, ticketQuantity: ''});
                    return;
                  }
                  let num = parseInt(val, 10);
                  const maxLimit = event.capacity ? event.capacity - (event.ticketsSold || 0) : 10;
                  if (num > maxLimit) num = maxLimit;
                  setForm({...form, ticketQuantity: num});
                }}
                required 
              />
            </div>

            <div className={styles.formGroup}>
              <label>Full Name</label>
              <input 
                type="text" 
                className={styles.input} 
                value={form.customerName} 
                onChange={e => {
                  setForm({...form, customerName: e.target.value});
                  if (fieldErrors.customerName) setFieldErrors(prev => ({ ...prev, customerName: undefined }));
                }}
                style={fieldErrors.customerName ? { borderColor: 'var(--rust, #A4451F)', background: '#FFFDF9' } : undefined}
                required 
              />
              {fieldErrors.customerName && (
                <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>
                  {fieldErrors.customerName}
                </span>
              )}
            </div>

            <div className={styles.formGroup}>
              <label>Email Address</label>
              <input 
                type="email" 
                className={styles.input} 
                value={form.customerEmail} 
                onChange={e => {
                  setForm({...form, customerEmail: e.target.value});
                  if (fieldErrors.customerEmail) setFieldErrors(prev => ({ ...prev, customerEmail: undefined }));
                }}
                style={fieldErrors.customerEmail ? { borderColor: 'var(--rust, #A4451F)', background: '#FFFDF9' } : undefined}
                required 
              />
              {fieldErrors.customerEmail && (
                <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>
                  {fieldErrors.customerEmail}
                </span>
              )}
            </div>

            <div className={styles.formGroup}>
              <label>Phone Number (Optional)</label>
              <input 
                type="text" 
                className={styles.input} 
                value={form.customerPhone} 
                onChange={e => {
                  setForm({...form, customerPhone: e.target.value});
                  if (fieldErrors.customerPhone) setFieldErrors(prev => ({ ...prev, customerPhone: undefined }));
                }}
                style={fieldErrors.customerPhone ? { borderColor: 'var(--rust, #A4451F)', background: '#FFFDF9' } : undefined}
                placeholder="+234 803 123 4567"
              />
              {fieldErrors.customerPhone && (
                <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>
                  {fieldErrors.customerPhone}
                </span>
              )}
            </div>

            <div className={styles.totalRow}>
              <span>Total:</span>
              <span>{event.isFree ? 'Free' : `₦${(totalKobo / 100).toLocaleString()}`}</span>
            </div>
          </form>
        </div>

        <div className={styles.footer}>
          <button 
            type="submit" 
            form="event-checkout-form"
            className={styles.submitBtn} 
            disabled={loading}
          >
            {loading ? 'Processing...' : (event.isFree ? 'Complete Registration' : 'Pay Now')}
          </button>
        </div>
      </div>
    </div>
  );
}
