import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import styles from './AccountLayout.module.css';
import { validateName, validatePhone, hasSignedWaiver } from '../../utils/validation';

export default function ProfileSettings() {
  const { user, authFetch, refreshUser, updateUser } = useAuth();
  const { toast } = useToast();
  const [fieldErrors, setFieldErrors] = useState({});
  const [nameFieldErrors, setNameFieldErrors] = useState({});

  const [formData, setFormData] = useState({
    phone: user.phone || '',
    emergencyContactName: user.emergencyContactName || '',
    emergencyContactPhone: user.emergencyContactPhone || '',
    emergencyContactRelation: user.emergencyContactRelation || '',
    medicalNotes: user.medicalNotes || '',
    emailMarketing: user.emailMarketing !== false,
    emailTransactional: user.emailTransactional !== false,
    smsReminders: user.smsReminders === true,
  });

  const [avatarFile, setAvatarFile] = useState(null);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [showSignedWaiverModal, setShowSignedWaiverModal] = useState(false);
  const [waiverAgreementHtml, setWaiverAgreementHtml] = useState('');
  const [loadingAgreement, setLoadingAgreement] = useState(false);

  // Name Change Request State
  const [latestNameRequest, setLatestNameRequest] = useState(null);
  const [showNameChangeModal, setShowNameChangeModal] = useState(false);
  const [nameChangeForm, setNameChangeForm] = useState({
    requestedFirstName: user.firstName || '',
    requestedLastName: user.lastName || '',
    reason: ''
  });
  const [idDocumentFile, setIdDocumentFile] = useState(null);
  const [nameChangeSubmitting, setNameChangeSubmitting] = useState(false);
  const [nameChangeError, setNameChangeError] = useState('');

  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const isWaiverSigned = hasSignedWaiver(user);
  const signedDate = user.waiver?.signedAt || user.waiverSignedAt || user.waiverDate;
  const initials = `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || 'A';

  const fetchLatestNameRequest = useCallback(async () => {
    try {
      const res = await authFetch('/api/user/name-change-request/latest');
      if (res.ok) {
        const data = await res.json();
        setLatestNameRequest(data.request || null);
      }
    } catch (err) {
      console.warn('Could not load latest name change request:', err);
    }
  }, [authFetch]);

  useEffect(() => {
    fetchLatestNameRequest();
  }, [fetchLatestNameRequest]);

  async function handleNameChangeSubmit(e) {
    e.preventDefault();
    setNameChangeError('');

    const firstCheck = validateName(nameChangeForm.requestedFirstName, 'Requested first name');
    const lastCheck = validateName(nameChangeForm.requestedLastName, 'Requested last name');
    const nextNameErrors = {
      ...(firstCheck.valid ? {} : { requestedFirstName: firstCheck.error }),
      ...(lastCheck.valid ? {} : { requestedLastName: lastCheck.error })
    };
    setNameFieldErrors(nextNameErrors);

    if (!firstCheck.valid) {
      setNameChangeError(firstCheck.error);
      toast.error(firstCheck.error);
      return;
    }
    if (!lastCheck.valid) {
      setNameChangeError(lastCheck.error);
      toast.error(lastCheck.error);
      return;
    }

    if (
      firstCheck.normalized.toLowerCase() === (user.firstName || '').trim().toLowerCase() &&
      lastCheck.normalized.toLowerCase() === (user.lastName || '').trim().toLowerCase()
    ) {
      const msg = 'Requested name matches your current legal name on file.';
      setNameChangeError(msg);
      toast.error(msg);
      return;
    }

    if (!idDocumentFile) {
      const msg = 'Please upload a valid Government ID (.jpg, .jpeg, .png, or .pdf, max 5MB).';
      setNameChangeError(msg);
      setNameFieldErrors(prev => ({ ...prev, document: msg }));
      toast.error(msg);
      return;
    }

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    if (!allowedMimes.includes(idDocumentFile.type)) {
      const msg = 'Only .jpg, .jpeg, .png, or .pdf files are accepted.';
      setNameChangeError(msg);
      setNameFieldErrors(prev => ({ ...prev, document: msg }));
      toast.error(msg);
      return;
    }

    if (idDocumentFile.size > 5 * 1024 * 1024) {
      const msg = 'File size exceeds the 5MB limit. Please choose a smaller file.';
      setNameChangeError(msg);
      setNameFieldErrors(prev => ({ ...prev, document: msg }));
      toast.error(msg);
      return;
    }

    setNameChangeSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('requestedFirstName', firstCheck.normalized);
      payload.append('requestedLastName', lastCheck.normalized);
      payload.append('reason', nameChangeForm.reason || '');
      payload.append('document', idDocumentFile);

      const res = await authFetch('/api/user/name-change-request', {
        method: 'POST',
        body: payload
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit name change request');

      setLatestNameRequest(data.request);
      setShowNameChangeModal(false);
      setIdDocumentFile(null);
      const successMsg = data.message || 'Name change request submitted for Super Admin review.';
      setStatus(successMsg);
      toast.success(successMsg);
    } catch (err) {
      setNameChangeError(err.message);
      toast.error(err.message);
    } finally {
      setNameChangeSubmitting(false);
    }
  }

  async function handleRemovePhoto() {
    setStatus('');
    if (avatarFile) {
      setAvatarFile(null);
      return;
    }
    if (!user.avatar) return;

    setRemovingAvatar(true);
    try {
      const res = await authFetch('/api/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profilePicture: null, avatar: '' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove profile photo');

      if (data.user && updateUser) updateUser(data.user);
      if (refreshUser) await refreshUser();
      setStatus('Profile photo removed.');
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setRemovingAvatar(false);
    }
  }

  async function handleViewSignedAgreement() {
    setShowSignedWaiverModal(true);
    if (waiverAgreementHtml) return;
    setLoadingAgreement(true);
    try {
      const res = await authFetch('/api/user/waiver/active');
      if (res.ok) {
        const data = await res.json();
        setWaiverAgreementHtml(
          data.activeWaiver?.content ||
          '<p>Aora House Movement Studio Client Liability Waiver &amp; Release Agreement (Governed by the Laws of the Federal Republic of Nigeria).</p>'
        );
      }
    } catch (err) {
      console.warn('Could not load waiver document preview:', err);
    } finally {
      setLoadingAgreement(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus('');

    const cleanedForm = { ...formData };
    const nextFieldErrors = {};

    if (cleanedForm.phone && String(cleanedForm.phone).trim() !== '') {
      const phoneCheck = validatePhone(cleanedForm.phone);
      if (!phoneCheck.valid) {
        nextFieldErrors.phone = phoneCheck.error;
        setFieldErrors(nextFieldErrors);
        setStatus(`Error: ${phoneCheck.error}`);
        toast.error(phoneCheck.error);
        return;
      }
      cleanedForm.phone = phoneCheck.normalized;
    }
    if (cleanedForm.emergencyContactPhone && String(cleanedForm.emergencyContactPhone).trim() !== '') {
      const emCheck = validatePhone(cleanedForm.emergencyContactPhone);
      if (!emCheck.valid) {
        nextFieldErrors.emergencyContactPhone = emCheck.error;
        setFieldErrors(nextFieldErrors);
        setStatus(`Error: Emergency contact — ${emCheck.error}`);
        toast.error(`Emergency contact: ${emCheck.error}`);
        return;
      }
      cleanedForm.emergencyContactPhone = emCheck.normalized;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      const payload = new FormData();
      Object.keys(cleanedForm).forEach((key) => payload.append(key, cleanedForm[key]));
      if (avatarFile) payload.append('avatar', avatarFile);

      const res = await authFetch('/api/auth/me', {
        method: 'PUT',
        body: payload,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile');

      setAvatarFile(null);
      if (data.user && updateUser) updateUser(data.user);
      if (refreshUser) await refreshUser();
      setStatus('Profile updated successfully!');
      toast.success('Profile updated successfully!');
    } catch (err) {
      setStatus(`Error: ${err.message}`);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="eyebrow">Settings</div>
      <h1 className={styles.pageTitle}>Profile &amp; Preferences</h1>

      {status && (
        <div
          style={{
            padding: '1rem',
            marginBottom: '2rem',
            background: status.includes('Error') ? '#fee' : '#efe',
            color: status.includes('Error') ? '#c00' : '#080',
            borderRadius: '4px',
          }}
        >
          {status}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className={styles.card}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: '1.5rem' }}>Personal Information</h2>

          <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            {avatarFile ? (
              <img
                src={URL.createObjectURL(avatarFile)}
                alt="Preview"
                style={{ width: '80px', height: '80px', borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(200, 155, 74, 0.4)' }}
              />
            ) : user.avatar ? (
              <img
                src={user.avatar}
                alt="Profile"
                style={{ width: '80px', height: '80px', borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(200, 155, 74, 0.4)' }}
              />
            ) : (
              <div
                style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  background: 'var(--cocoa-deep, #2B2015)',
                  color: 'var(--gold, #C89B4A)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: 'var(--f-display, serif)',
                  fontSize: '1.5rem',
                  fontWeight: 500,
                  border: '1px solid rgba(200, 155, 74, 0.4)',
                }}
                aria-label="Default avatar initials"
              >
                {initials}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)' }}>Profile Picture</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setAvatarFile(e.target.files[0] || null)}
                />
                {(user.avatar || avatarFile) && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={removingAvatar}
                    style={{
                      background: '#FBE9E9',
                      border: '1px solid #E8A8A8',
                      color: '#8B2020',
                      padding: '6px 12px',
                      borderRadius: '4px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: removingAvatar ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {removingAvatar ? 'Removing...' : 'Remove Photo'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--taupe)' }}>
                Legal Name (Locked for Liability Waiver Audit Integrity)
              </span>
              <button
                type="button"
                disabled={latestNameRequest?.status === 'pending'}
                onClick={() => {
                  setNameChangeForm({
                    requestedFirstName: user.firstName || '',
                    requestedLastName: user.lastName || '',
                    reason: ''
                  });
                  setIdDocumentFile(null);
                  setNameChangeError('');
                  setShowNameChangeModal(true);
                }}
                style={{
                  background: latestNameRequest?.status === 'pending' ? '#EBE4D8' : '#FAF6EF',
                  border: '1px solid rgba(164, 69, 31, 0.35)',
                  color: latestNameRequest?.status === 'pending' ? 'var(--taupe)' : 'var(--rust, #A4451F)',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: latestNameRequest?.status === 'pending' ? 'not-allowed' : 'pointer'
                }}
              >
                Request Name Change
              </button>
            </div>

            {latestNameRequest?.status === 'pending' && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#FEF7E0',
                  border: '1px solid #E6C775',
                  color: '#8B5E00',
                  padding: '7px 12px',
                  borderRadius: '6px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  marginBottom: '0.75rem'
                }}
              >
                <span>⏳ Name Change Pending Review: {latestNameRequest.requestedFirstName} {latestNameRequest.requestedLastName}</span>
              </div>
            )}

            {latestNameRequest?.status === 'rejected' && (
              <div
                style={{
                  background: '#FFF5F2',
                  border: '1px solid rgba(184, 95, 60, 0.35)',
                  color: '#8A3214',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  marginBottom: '0.75rem'
                }}
              >
                <strong>Previous Name Change Request Declined:</strong>{' '}
                {latestNameRequest.reviewNote || 'Please upload a clearer government-issued ID to submit a new request.'}
              </div>
            )}

            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 200px' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>First Name</label>
                <input
                  type="text"
                  value={user.firstName || ''}
                  readOnly
                  aria-readonly="true"
                  style={{ width: '100%', padding: '0.5rem', border: '1px solid rgba(0,0,0,0.1)', background: '#F5EFE6', color: 'var(--cocoa-deep)', cursor: 'not-allowed' }}
                />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Last Name</label>
                <input
                  type="text"
                  value={user.lastName || ''}
                  readOnly
                  aria-readonly="true"
                  style={{ width: '100%', padding: '0.5rem', border: '1px solid rgba(0,0,0,0.1)', background: '#F5EFE6', color: 'var(--cocoa-deep)', cursor: 'not-allowed' }}
                />
              </div>
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Phone Number</label>
            <input
              type="text"
              value={formData.phone}
              onChange={(e) => {
                setFormData({ ...formData, phone: e.target.value });
                if (fieldErrors.phone) setFieldErrors(prev => ({ ...prev, phone: undefined }));
              }}
              style={{ width: '100%', padding: '0.5rem', border: fieldErrors.phone ? '1px solid var(--rust, #A4451F)' : '1px solid rgba(0,0,0,0.1)' }}
            />
            {fieldErrors.phone && (
              <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>
                {fieldErrors.phone}
              </span>
            )}
          </div>
        </div>

        <div className={styles.card}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: '1.5rem' }}>Emergency Contact</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--taupe)', marginBottom: '1.5rem' }}>
            Required before your first Movement Studio class booking.
          </p>

          <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Contact Name</label>
              <input
                type="text"
                value={formData.emergencyContactName}
                onChange={(e) => setFormData({ ...formData, emergencyContactName: e.target.value })}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid rgba(0,0,0,0.1)' }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Contact Phone</label>
              <input
                type="text"
                value={formData.emergencyContactPhone}
                onChange={(e) => {
                  setFormData({ ...formData, emergencyContactPhone: e.target.value });
                  if (fieldErrors.emergencyContactPhone) setFieldErrors(prev => ({ ...prev, emergencyContactPhone: undefined }));
                }}
                style={{ width: '100%', padding: '0.5rem', border: fieldErrors.emergencyContactPhone ? '1px solid var(--rust, #A4451F)' : '1px solid rgba(0,0,0,0.1)' }}
              />
              {fieldErrors.emergencyContactPhone && (
                <span style={{ color: 'var(--rust, #A4451F)', fontSize: '0.76rem', marginTop: '3px', display: 'block' }}>
                  {fieldErrors.emergencyContactPhone}
                </span>
              )}
            </div>
          </div>
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Relationship</label>
            <input
              type="text"
              value={formData.emergencyContactRelation}
              onChange={(e) => setFormData({ ...formData, emergencyContactRelation: e.target.value })}
              placeholder="e.g. Spouse, Parent"
              style={{ width: '100%', padding: '0.5rem', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--taupe)', marginBottom: '0.25rem' }}>Medical Notes (Optional)</label>
            <textarea
              rows="3"
              value={formData.medicalNotes}
              onChange={(e) => setFormData({ ...formData, medicalNotes: e.target.value })}
              placeholder="Any allergies, injuries, or conditions our instructors should know about."
              style={{ width: '100%', padding: '0.5rem', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          </div>
        </div>

        <div className={styles.card}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>Digital Waiver</h2>

          {isWaiverSigned ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', padding: '1rem 1.25rem', background: 'rgba(46, 107, 62, 0.08)', border: '1px solid rgba(46, 107, 62, 0.25)', borderRadius: '6px', color: '#1B5E20' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                  ✓ Verified &amp; Signed on {signedDate ? new Date(signedDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'File'}
                </div>
                <div style={{ fontSize: '0.8rem', opacity: 0.85, marginTop: '3px' }}>
                  Signed by {user.waiverSignature || `${user.firstName} ${user.lastName}`} · Version {user.waiver?.version || user.waiverVersion || '2026-09'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleViewSignedAgreement}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid rgba(46, 107, 62, 0.35)',
                  color: '#1B5E20',
                  padding: '8px 14px',
                  borderRadius: '4px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                View Signed Agreement
              </button>
            </div>
          ) : (
            <div style={{ padding: '1rem 1.25rem', background: '#FAF6EF', border: '1px solid rgba(227, 211, 184, 0.8)', borderRadius: '6px', color: 'var(--cocoa-deep)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              <strong>Pending Signature:</strong> You will automatically provide your Emergency Contact and sign the Aora House Liability Waiver right before booking your first Movement Studio class.
            </div>
          )}
        </div>

        <div className={styles.card}>
          <h2 style={{ fontSize: '1.2rem', marginBottom: '1.5rem' }}>Communication Preferences</h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="emailTrans" checked={formData.emailTransactional} onChange={(e) => setFormData({ ...formData, emailTransactional: e.target.checked })} />
              <label htmlFor="emailTrans">Transactional Emails (Booking confirmations, receipts)</label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="emailMkt" checked={formData.emailMarketing} onChange={(e) => setFormData({ ...formData, emailMarketing: e.target.checked })} />
              <label htmlFor="emailMkt">Marketing Emails (News, events, special offers)</label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" id="smsRem" checked={formData.smsReminders} onChange={(e) => setFormData({ ...formData, smsReminders: e.target.checked })} />
              <label htmlFor="smsRem">SMS Reminders (Class start reminders)</label>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2rem' }}>
          <button type="submit" disabled={loading} style={{ background: 'var(--gold)', color: 'var(--white)', padding: '1rem 2rem', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}>
            {loading ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Read-only Signed Agreement Viewer Modal */}
      {showSignedWaiverModal && (
        <div
          onClick={() => setShowSignedWaiverModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 10, 4, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFDF9',
              borderRadius: '8px',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid rgba(227, 211, 184, 0.9)',
            }}
          >
            <div style={{ background: 'var(--cocoa-deep, #2B2015)', color: '#F7EFE1', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--gold, #C89B4A)' }}>
                  Signed Agreement on File
                </div>
                <h3 style={{ margin: '2px 0 0', fontFamily: "'Fraunces', serif", fontWeight: 400, color: '#F7EFE1' }}>
                  Movement Studio Liability Waiver
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSignedWaiverModal(false)}
                style={{ background: 'none', border: 'none', color: '#F7EFE1', fontSize: '20px', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>
            <div style={{ padding: '20px 24px', overflowY: 'auto', fontSize: '13px', lineHeight: 1.65 }}>
              <div style={{ background: '#FAF6EF', padding: '12px 14px', borderRadius: '6px', border: '1px solid rgba(227, 211, 184, 0.7)', marginBottom: '16px', fontSize: '12px' }}>
                <strong>Verified &amp; Signed:</strong> {signedDate ? new Date(signedDate).toLocaleString() : 'On file'}<br />
                <strong>Digital Signature:</strong> <em style={{ fontFamily: "'Fraunces', serif" }}>{user.waiverSignature || `${user.firstName} ${user.lastName}`}</em><br />
                <strong>Version:</strong> {user.waiver?.version || user.waiverVersion || '2026-09'}
              </div>
              {loadingAgreement ? (
                <p style={{ color: 'var(--taupe)' }}>Loading signed agreement…</p>
              ) : (
                <div dangerouslySetInnerHTML={{ __html: waiverAgreementHtml }} />
              )}
            </div>
            <div style={{ padding: '12px 24px', borderTop: '1px solid rgba(0,0,0,0.08)', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowSignedWaiverModal(false)}
                style={{ background: 'var(--cocoa-deep, #2B2015)', color: '#F7EFE1', border: 'none', padding: '8px 18px', borderRadius: '4px', fontSize: '12px', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Name Change Modal (ID-Verified Governance) */}
      {showNameChangeModal && (
        <div
          onClick={() => !nameChangeSubmitting && setShowNameChangeModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 10, 4, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2050,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFDF9',
              borderRadius: '8px',
              maxWidth: '520px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: '1px solid rgba(227, 211, 184, 0.9)',
            }}
          >
            <div style={{ background: 'var(--cocoa-deep, #2B2015)', color: '#F7EFE1', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--gold, #C89B4A)' }}>
                  Identity Verification Required
                </div>
                <h3 style={{ margin: '2px 0 0', fontFamily: "'Fraunces', serif", fontWeight: 400, color: '#F7EFE1' }}>
                  Request Legal Name Change
                </h3>
              </div>
              <button
                type="button"
                disabled={nameChangeSubmitting}
                onClick={() => setShowNameChangeModal(false)}
                style={{ background: 'none', border: 'none', color: '#F7EFE1', fontSize: '20px', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleNameChangeSubmit} style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--taupe)', lineHeight: 1.5 }}>
                To protect your signed Liability Waiver audit record, legal name updates require a valid government-issued ID and Super Admin approval.
              </p>

              {nameChangeError && (
                <div style={{ background: '#FFF5F2', border: '1px solid rgba(184, 95, 60, 0.4)', color: '#8A3214', padding: '10px 12px', borderRadius: '6px', fontSize: '0.82rem' }}>
                  {nameChangeError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--taupe)', marginBottom: '4px' }}>
                    Requested First Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={nameChangeForm.requestedFirstName}
                    onChange={(e) => setNameChangeForm({ ...nameChangeForm, requestedFirstName: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', border: '1px solid rgba(0,0,0,0.15)', borderRadius: '4px' }}
                  />
                </div>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--taupe)', marginBottom: '4px' }}>
                    Requested Last Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={nameChangeForm.requestedLastName}
                    onChange={(e) => setNameChangeForm({ ...nameChangeForm, requestedLastName: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem', border: '1px solid rgba(0,0,0,0.15)', borderRadius: '4px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--taupe)', marginBottom: '4px' }}>
                  Reason for Change (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Marriage certificate, spelling correction on registration..."
                  value={nameChangeForm.reason}
                  onChange={(e) => setNameChangeForm({ ...nameChangeForm, reason: e.target.value })}
                  style={{ width: '100%', padding: '0.55rem', border: '1px solid rgba(0,0,0,0.15)', borderRadius: '4px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--taupe)', marginBottom: '4px' }}>
                  Valid Government ID (.jpg, .jpeg, .png, .pdf · Max 5MB) *
                </label>
                <input
                  type="file"
                  required
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  onChange={(e) => setIdDocumentFile(e.target.files?.[0] || null)}
                  style={{ width: '100%', padding: '0.45rem', border: '1px dashed rgba(164, 69, 31, 0.4)', borderRadius: '4px', background: '#FAF6EF', fontSize: '0.82rem' }}
                />
                {idDocumentFile && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--taupe)', marginTop: '4px' }}>
                    Selected: <strong>{idDocumentFile.name}</strong> ({(idDocumentFile.size / 1024 / 1024).toFixed(2)} MB)
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px', paddingTop: '12px', borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                <button
                  type="button"
                  disabled={nameChangeSubmitting}
                  onClick={() => setShowNameChangeModal(false)}
                  style={{ background: 'none', border: '1px solid rgba(0,0,0,0.15)', padding: '8px 16px', borderRadius: '4px', fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={nameChangeSubmitting}
                  style={{ background: 'var(--rust, #A4451F)', color: '#F7EFE1', border: 'none', padding: '8px 18px', borderRadius: '4px', fontSize: '0.82rem', fontWeight: 600, cursor: nameChangeSubmitting ? 'not-allowed' : 'pointer' }}
                >
                  {nameChangeSubmitting ? 'Uploading & Submitting...' : 'Submit for Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
