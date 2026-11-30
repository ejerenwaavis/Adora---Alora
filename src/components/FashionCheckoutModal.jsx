import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import styles from './FashionCheckoutModal.module.css';
import { validateName, validateEmail, validatePhone } from '../utils/validation';

export default function FashionCheckoutModal({ item, initialSize, onClose, onComplete }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedSize, setSelectedSize] = useState(initialSize || (item.sizes && item.sizes[0]) || '');
  const [form, setForm] = useState({
    customerName: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : '',
    customerEmail: user?.email || '',
    customerPhone: user?.phone || '',
    orderType: 'PURCHASE'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [orderResult, setOrderResult] = useState(null);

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

  const priceKobo = item.displayPriceKobo || 0;
  const formattedPrice = `₦${(priceKobo / 100).toLocaleString()}`;

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget && !loading) {
      onClose();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (item.sizes && item.sizes.length > 0 && !selectedSize) {
      const msg = 'Please select a size.';
      setError(msg);
      toast.error(msg);
      return;
    }

    const nameCheck = validateName(form.customerName, 'Full name');
    const emailCheck = validateEmail(form.customerEmail);
    const phoneCheck = validatePhone(form.customerPhone);

    const nextErrors = {
      ...(nameCheck.valid ? {} : { customerName: nameCheck.error }),
      ...(emailCheck.valid ? {} : { customerEmail: emailCheck.error }),
      ...(phoneCheck.valid ? {} : { customerPhone: phoneCheck.error })
    };
    setFieldErrors(nextErrors);

    if (!nameCheck.valid || !emailCheck.valid || !phoneCheck.valid) {
      const firstErr = nameCheck.error || emailCheck.error || phoneCheck.error;
      setError(firstErr);
      toast.error(firstErr);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await axios.post('/api/fashion/order', {
        itemId: item._id,
        selectedSize,
        customerName: nameCheck.normalized,
        customerEmail: emailCheck.normalized,
        customerPhone: phoneCheck.normalized,
        orderType: form.orderType
      });

      if (res.status === 201) {
        setOrderResult(res.data.order);
        toast.success(form.orderType === 'RESERVATION' ? 'Boutique reservation confirmed!' : 'Fashion order confirmed!');
        if (onComplete) onComplete(res.data.order);
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to place order. Please try again.';
      setError(msg);
      toast.error(msg);
      setLoading(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={handleOverlayClick}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div>
            <h2>{form.orderType === 'RESERVATION' ? 'Reserve Item' : 'Purchase Item'}</h2>
            <p>Boutique Concierge &amp; Checkout</p>
          </div>
          {!loading && <button className={styles.closeBtn} onClick={onClose}>&times;</button>}
        </div>

        <div className={styles.body}>
          {orderResult ? (
            <div className={styles.successBox}>
              <div className={styles.successIcon}>✓</div>
              <h3>Order Confirmed</h3>
              <div className={styles.orderBadge}>
                Order #{orderResult.orderNumber}
              </div>
              <p>
                We have secured <strong>{item.name}</strong> {selectedSize ? `(Size ${selectedSize})` : ''} for you. 
                A confirmation has been sent to <strong>{form.customerEmail}</strong>. Our boutique team will contact you directly via phone/email for fulfillment.
              </p>
              <button 
                type="button" 
                className={styles.submitBtn} 
                onClick={onClose}
                style={{ width: '100%' }}
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className={styles.itemSummary}>
                {item.images?.[0] && (
                  <img src={item.images[0]} alt={item.name} className={styles.itemThumb} />
                )}
                <div className={styles.itemDetails}>
                  <div className={styles.itemBrand}>{item.brand || item.sellerName || 'Adora Archive'}</div>
                  <div className={styles.itemName}>{item.name}</div>
                  <div className={styles.itemPrice}>{formattedPrice}</div>
                </div>
              </div>

              {item.sizes && item.sizes.length > 0 && (
                <div className={styles.sizeSection}>
                  <label className={styles.sizeLabel}>Select Size *</label>
                  <div className={styles.sizeOptions}>
                    {item.sizes.map((s, idx) => (
                      <button
                        type="button"
                        key={idx}
                        className={`${styles.sizePill} ${selectedSize === s ? styles.sizePillActive : ''}`}
                        onClick={() => setSelectedSize(s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div style={{ padding: '8px 12px', background: '#FBE9E9', border: '1px solid #E8A8A8', borderRadius: '4px', color: '#8B2020', fontSize: '0.82rem', marginBottom: '1rem' }}>
                  {error}
                </div>
              )}

              <div className={styles.formGroup}>
                <label>Full Name *</label>
                <input 
                  type="text" 
                  className={styles.input} 
                  value={form.customerName} 
                  onChange={e => {
                    setForm({...form, customerName: e.target.value});
                    if (fieldErrors.customerName) setFieldErrors(prev => ({ ...prev, customerName: undefined }));
                  }}
                  style={fieldErrors.customerName ? { borderColor: 'var(--rust, #A4451F)' } : undefined}
                  placeholder="e.g. Maya Lin"
                  required 
                />
                {fieldErrors.customerName && <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>{fieldErrors.customerName}</span>}
              </div>

              <div className={styles.formGroup}>
                <label>Email Address *</label>
                <input 
                  type="email" 
                  className={styles.input} 
                  value={form.customerEmail} 
                  onChange={e => {
                    setForm({...form, customerEmail: e.target.value});
                    if (fieldErrors.customerEmail) setFieldErrors(prev => ({ ...prev, customerEmail: undefined }));
                  }}
                  style={fieldErrors.customerEmail ? { borderColor: 'var(--rust, #A4451F)' } : undefined}
                  placeholder="name@example.com"
                  required 
                />
                {fieldErrors.customerEmail && <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>{fieldErrors.customerEmail}</span>}
              </div>

              <div className={styles.formGroup}>
                <label>Phone Number *</label>
                <input 
                  type="tel" 
                  className={styles.input} 
                  value={form.customerPhone} 
                  onChange={e => {
                    setForm({...form, customerPhone: e.target.value});
                    if (fieldErrors.customerPhone) setFieldErrors(prev => ({ ...prev, customerPhone: undefined }));
                  }}
                  style={fieldErrors.customerPhone ? { borderColor: 'var(--rust, #A4451F)' } : undefined}
                  placeholder="+234 800 000 0000"
                  required 
                />
                {fieldErrors.customerPhone && <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>{fieldErrors.customerPhone}</span>}
              </div>

              <div className={styles.formGroup}>
                <label>Order Preference</label>
                <select 
                  className={styles.input}
                  value={form.orderType}
                  onChange={e => setForm({...form, orderType: e.target.value})}
                >
                  <option value="PURCHASE">Direct Purchase &amp; Payment</option>
                  <option value="RESERVATION">Hold &amp; Reserve (In-Store Pickup)</option>
                </select>
              </div>
            </form>
          )}
        </div>

        {!orderResult && (
          <div className={styles.footer}>
            <button 
              type="button" 
              className={styles.cancelBtn} 
              disabled={loading}
              onClick={onClose}
            >
              Cancel
            </button>
            <button 
              type="button" 
              className={styles.submitBtn} 
              disabled={loading}
              onClick={handleSubmit}
            >
              {loading ? 'Processing...' : (form.orderType === 'RESERVATION' ? 'Confirm Reservation' : `Buy Item — ${formattedPrice}`)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
