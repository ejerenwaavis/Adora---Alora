import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import styles from './Events.module.css';
import PageHeader from '../components/ui/PageHeader';
import EventCheckoutModal from '../components/EventCheckoutModal';
import OrderConfirmationModal from '../components/OrderConfirmationModal';

const GRADIENTS = [
  'linear-gradient(180deg, #EAE0CD 0%, transparent 100%)',
  'linear-gradient(180deg, #DFD4C1 0%, transparent 100%)',
  'linear-gradient(180deg, #E2DDD5 0%, transparent 100%)'
];

const PAST_EVENTS = [
  '/assets/movement.jpg',
  '/assets/cafe-2.jpg',
  '/assets/gathering-2.jpg',
  '/assets/cafe.jpg'
];

export default function Events({ detail }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeFilter, setActiveFilter] = useState('all');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  // Fallback secondary verification modal state (for page reload / redirect return)
  const [showFallbackModal, setShowFallbackModal] = useState(false);
  const [fallbackState, setFallbackState] = useState('verifying');
  const [fallbackTicket, setFallbackTicket] = useState(null);
  const isResolvedRef = useRef(false);
  const pollIntervalRef = useRef(null);

  const clearPendingEventStorage = () => {
    sessionStorage.removeItem('ah_pending_event_ref');
    sessionStorage.removeItem('ah_pending_event_booking_id');
    sessionStorage.removeItem('ah_event_checkout_start_time');
  };

  const handleCancelFallbackEvent = () => {
    if (isResolvedRef.current) return;
    isResolvedRef.current = true;
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    const pendingBookingId = sessionStorage.getItem('ah_pending_event_booking_id');
    clearPendingEventStorage();
    setShowFallbackModal(false);
    if (pendingBookingId) {
      fetch(`/api/events/bookings/${pendingBookingId}/cancel`, { method: 'POST' }).catch(() => {});
    }
  };

  useEffect(() => {
    if (isCheckoutOpen) return;

    const urlRef = searchParams.get('reference') || searchParams.get('trxref');
    const pendingRef = urlRef || sessionStorage.getItem('ah_pending_event_ref');
    const startTimeStr = sessionStorage.getItem('ah_event_checkout_start_time');
    const startTime = startTimeStr ? parseInt(startTimeStr, 10) : 0;

    if (!pendingRef || isResolvedRef.current) return;
    if (!urlRef && startTime && (Date.now() - startTime) > 3 * 60 * 1000) {
      clearPendingEventStorage();
      return;
    }

    let backupSnap = null;
    try {
      const bStr = sessionStorage.getItem('ah_backup_event_cart');
      if (bStr) backupSnap = JSON.parse(bStr);
    } catch (_) {}

    setFallbackTicket({
      ticketReference: `#EV-${pendingRef.slice(-6).toUpperCase()}`,
      customerName: backupSnap?.customerName || 'Aora Guest',
      customerEmail: backupSnap?.customerEmail || '',
      totalAmountKobo: (backupSnap?.priceKobo || 0) * (backupSnap?.ticketQuantity || 1),
      items: backupSnap ? [{
        name: backupSnap.eventTitle || 'Aora House Event',
        quantity: backupSnap.ticketQuantity || 1,
        priceKobo: backupSnap.priceKobo || 0
      }] : []
    });
    setFallbackState('verifying');
    setShowFallbackModal(true);

    const startedAt = Date.now();
    const MAX_WAIT_MS = 25000;

    const checkStatus = async () => {
      if (isResolvedRef.current) return;
      try {
        const res = await fetch(`/api/payments/verify/${encodeURIComponent(pendingRef)}`);
        const data = await res.json();
        if (isResolvedRef.current) return;

        if (data.success && data.status === 'success') {
          isResolvedRef.current = true;
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
          clearPendingEventStorage();
          sessionStorage.removeItem('ah_backup_event_cart');
          const bObj = data.booking || {};
          const tRef = data.ticketReference || (bObj._id ? `#EV-${String(bObj._id).slice(-6).toUpperCase()}` : `#EV-${pendingRef.slice(-6).toUpperCase()}`);
          setFallbackTicket({
            _id: bObj._id || data.bookingId,
            ticketReference: tRef,
            orderNumber: tRef,
            customerName: bObj.customerName || data.customerName || backupSnap?.customerName || 'Aora Guest',
            customerEmail: bObj.customerEmail || data.customerEmail || backupSnap?.customerEmail || '',
            totalAmountKobo: bObj.amountPaidKobo ?? (data.amountNaira ? data.amountNaira * 100 : 0),
            items: [{
              name: data.event?.title || backupSnap?.eventTitle || 'Aora House Event Ticket',
              quantity: bObj.ticketQuantity || data.ticketQuantity || backupSnap?.ticketQuantity || 1,
              priceKobo: (bObj.amountPaidKobo || (data.amountNaira || 0) * 100) / (bObj.ticketQuantity || data.ticketQuantity || 1)
            }]
          });
          setFallbackState('success');
          if (urlRef) setSearchParams({}, { replace: true });
          return;
        }

        if (data.status === 'cancelled' || data.gatewayStatus === 'abandoned' || data.gatewayStatus === 'failed') {
          isResolvedRef.current = true;
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
          clearPendingEventStorage();
          setShowFallbackModal(false);
          if (urlRef) setSearchParams({}, { replace: true });
          return;
        }
      } catch (err) {
        console.warn('Events fallback verify error:', err);
      }

      if (Date.now() - startedAt >= MAX_WAIT_MS) {
        handleCancelFallbackEvent();
      }
    };

    checkStatus();
    pollIntervalRef.current = setInterval(checkStatus, 3000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [isCheckoutOpen, searchParams, setSearchParams]);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const res = await axios.get('/api/events');
        const mapped = res.data.map((e, idx) => {
          const d = new Date(e.startDate);
          return {
            ...e,
            eventType: e.bookingDestination === 'internal' ? 'house' : 'partner',
            badge: { 
              mon: d.toLocaleString('default', { month: 'short' }).toUpperCase(), 
              day: d.getDate().toString() 
            },
            date: d.toLocaleDateString('default', { month: 'long', day: 'numeric', year: 'numeric' }),
            time: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            priceText: e.isFree ? 'Free' : (e.priceKobo > 0 ? `₦${(e.priceKobo / 100).toLocaleString()}` : 'External'),
            gradient: GRADIENTS[idx % 3]
          };
        });
        setEvents(mapped);
      } catch (err) {
        console.error('Failed to load events:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  if (loading) {
    return <div className={styles.ev} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><p>Loading events...</p></div>;
  }

  if (detail && slug) {
    const event = events.find(e => e.slug === slug);
    if (!event) {
      return (
        <div className={styles.notFound}>
          <h2>Event not found</h2>
          <button onClick={() => navigate('/events')} className={styles.backBtn}>Back to Events</button>
        </div>
      );
    }

    return (
      <div className={styles.detailPage}>
        <div className={styles.detailHero}>
          <button onClick={() => navigate('/events')} className={styles.backBtn}>&larr; All Events</button>
          <div className={styles.detailGrid}>
            <div className={styles.detailImageWrapper} style={{ background: event.gradient, position: 'relative' }}>
              {event.coverImage ? (
                <img src={event.coverImage} alt={event.title} className={styles.detailImg} />
              ) : null}
            </div>
            <div className={styles.detailContent}>
              <div className={styles.eventMeta}>
                <span className={styles.metaItem}>{event.date}</span>
                <span className={styles.metaDivider}>•</span>
                <span className={styles.metaItem}>{event.time}</span>
              </div>
              <h1 className={styles.detailTitle}>{event.title}</h1>
              <p className={styles.organiser}>Organised by: <strong>{event.organiser}</strong></p>
              
              {event.shortDescription && (
                <p style={{ fontSize: '1.05rem', color: 'var(--rust, #A4451F)', fontStyle: 'italic', marginBottom: '1.25rem', lineHeight: '1.5' }}>
                  {event.shortDescription}
                </p>
              )}
              
              <div className={styles.detailBox}>
                <p>{event.description || (!event.shortDescription && 'Join us for an exclusive gathering at Aora House. Space is limited, please RSVP or secure your ticket in advance.')}</p>
              </div>
              
              <div className={styles.infoRow}>
                <div>
                  <span className={styles.infoLabel}>Capacity</span>
                  <span className={styles.infoValue}>{event.capacity ? `${event.capacity} Spots` : 'Open'}</span>
                </div>
                <div>
                  <span className={styles.infoLabel}>Price</span>
                  <span className={styles.infoValue}>{event.priceText}</span>
                </div>
              </div>

              {event.customFields && event.customFields.length > 0 && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '14px',
                  background: 'var(--paper, #F5F2E9)',
                  border: '1px solid rgba(227, 211, 184, 0.7)',
                  padding: '16px 18px',
                  borderRadius: '6px',
                  marginBottom: '28px'
                }}>
                  {event.customFields.map((cf, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{
                        fontSize: '10px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.12em',
                        color: 'var(--rust, #A4451F)',
                        fontWeight: 600
                      }}>
                        {cf.label}
                      </span>
                      <span style={{
                        fontSize: '13.5px',
                        color: 'var(--black, #2B2015)',
                        fontWeight: 500,
                        lineHeight: 1.35
                      }}>
                        {cf.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button className={styles.bookBtn} onClick={() => {
                if (event.bookingDestination === 'external_url' && event.externalUrl) {
                  window.open(event.externalUrl, '_blank');
                } else {
                  setIsCheckoutOpen(true);
                }
              }}>
                {event.bookingDestination === 'external_url' ? (event.externalOrganizerCta || 'Register with Partner') : 'Book / RSVP'}
              </button>
            </div>
          </div>
        </div>
        {isCheckoutOpen && (
          <EventCheckoutModal 
            event={event} 
            onClose={() => setIsCheckoutOpen(false)} 
            onComplete={() => {
               // Optionally refresh data or show success toast
            }} 
          />
        )}
        <OrderConfirmationModal
          isOpen={showFallbackModal}
          mode="event"
          state={fallbackState}
          order={fallbackTicket}
          onCancel={handleCancelFallbackEvent}
          onClose={() => setShowFallbackModal(false)}
        />
      </div>
    );
  }

  const filteredEvents = events.filter(e => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'house' && e.eventType === 'house') return true;
    if (activeFilter === 'partner' && e.eventType === 'partner') return true;
    if (activeFilter === 'month' && e.badge.mon === new Date().toLocaleString('default', { month: 'short' }).toUpperCase()) return true;
    return false;
  });

  const heroEvent = filteredEvents.length > 0 ? filteredEvents[0] : null;
  const remainingEvents = filteredEvents.slice(1);
  const gridEvents = remainingEvents.slice(0, 3);
  const pairEvents = remainingEvents.slice(3, 5);

  return (
    <div className={styles.ev}>
      {/* HERO FEATURED */}
      <PageHeader 
        eyebrow="Upcoming Events" 
        title={<>Where the house <span style={{ fontStyle: 'italic', color: 'var(--rust)', fontWeight: 400 }}>comes together.</span></>} 
      />

      <div className={styles.evFilter}>
        <div className={`${styles.evPill} ${activeFilter === 'all' ? styles.on : ''}`} onClick={() => setActiveFilter('all')}>All events</div>
        <div className={`${styles.evPill} ${activeFilter === 'house' ? styles.on : ''}`} onClick={() => setActiveFilter('house')}>House events</div>
        <div className={`${styles.evPill} ${activeFilter === 'partner' ? styles.on : ''}`} onClick={() => setActiveFilter('partner')}>Partner events</div>
        <div className={`${styles.evPill} ${activeFilter === 'month' ? styles.on : ''}`} onClick={() => setActiveFilter('month')}>This month</div>
      </div>

      {/* HERO FEATURED */}
      {heroEvent && (
        <Link to={`/events/${heroEvent.slug}`} className={`${styles.evHero} ${styles.fadeIn}`}>
          <div className={styles.evHeroImg} style={{ background: heroEvent.gradient, position: 'relative' }}>
            {heroEvent.coverImage ? (
              <img 
                src={heroEvent.coverImage} 
                alt={heroEvent.title} 
                style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} 
              />
            ) : null}
          </div>
          <div className={styles.evHeroBody}>
            <div className={styles.evHeroTop}>
              <div className={styles.evHeroHostRow}>
                <span className={styles.evCardHost}>
                  {heroEvent.organiser}
                </span>
              </div>
              <div className={styles.evHeroDateBlock}>
                <div className={styles.evDateLine}>{heroEvent.date}</div>
                <div className={styles.evDateTime}>{heroEvent.time}</div>
              </div>
              <div className={styles.evHeroName}>{heroEvent.title}</div>
              {(heroEvent.shortDescription || heroEvent.description) && (
                <div className={styles.evHeroDesc} style={{ margin: '8px 0 16px' }}>
                  {heroEvent.shortDescription || heroEvent.description}
                </div>
              )}
              <div className={styles.evCta}>
                {heroEvent.eventType === 'house' ? 'Details & Booking' : 'Register with Partner'} <span className={styles.evCtaArrow}>&rarr;</span>
              </div>
            </div>
          </div>
        </Link>
      )}


      {/* 3 CARD GRID */}
      {gridEvents.length > 0 && (
        <div className={styles.evGrid}>
          {gridEvents.map((ev, idx) => (
            <Link to={`/events/${ev.slug}`} key={ev.slug} className={`${styles.evCard} ${ev.eventType === 'partner' ? styles.partner : ''} ${styles.fadeIn}`} style={{ animationDelay: `${idx * 0.05}s` }}>
              <div className={styles.evCardImg} style={{ background: ev.gradient, position: 'relative' }}>
                {ev.coverImage ? (
                  <img 
                    src={ev.coverImage} 
                    alt={ev.title} 
                    style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} 
                  />
                ) : null}
                <div className={styles.evDateBadge}><span className={styles.mon}>{ev.badge.mon}</span><span className={styles.day}>{ev.badge.day}</span></div>
              </div>
              <div className={styles.evCardBody}>
                <div className={styles.evCardHost}>{ev.organiser}</div>
                <div className={styles.evCardName}>{ev.title}</div>
                {(ev.shortDescription || ev.description) && (
                  <div className={styles.evCardDesc}>
                    {ev.shortDescription || ev.description}
                  </div>
                )}
                <div className={styles.evCardLink} style={{ marginTop: '12px' }}>
                  {ev.eventType === 'house' ? 'Details & Booking' : 'Register with Partner'} <span className={styles.arr}>&rarr;</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* 2 CARD BOTTOM ROW */}
      {pairEvents.length > 0 && (
        <div className={styles.evPair}>
          {pairEvents.map((ev, idx) => (
            <Link to={`/events/${ev.slug}`} key={ev.slug} className={`${styles.evCard} ${ev.eventType === 'partner' ? styles.partner : ''} ${styles.fadeIn}`} style={{ animationDelay: `${0.2 + (idx * 0.02)}s` }}>
              <div className={styles.evCardImg} style={{ background: ev.gradient, position: 'relative' }}>
                {ev.coverImage ? (
                  <img 
                    src={ev.coverImage} 
                    alt={ev.title} 
                    style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} 
                  />
                ) : null}
                <div className={styles.evDateBadge}><span className={styles.mon}>{ev.badge.mon}</span><span className={styles.day}>{ev.badge.day}</span></div>
              </div>
              <div className={styles.evCardBody}>
                <div className={styles.evCardHost}>{ev.organiser}</div>
                <div className={styles.evCardName}>{ev.title}</div>
                {(ev.shortDescription || ev.description) && (
                  <div className={styles.evCardDesc}>
                    {ev.shortDescription || ev.description}
                  </div>
                )}
                <div className={styles.evCardLink} style={{ marginTop: '12px' }}>
                  {ev.eventType === 'house' ? 'Details & Booking' : 'Register with Partner'} <span className={styles.arr}>&rarr;</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Past Events Gallery */}
      <section className={styles.pastSection}>
        <div className={styles.pastHeader}>
          <h2 className={styles.sectionTitle}>Past Gatherings</h2>
          <p className={styles.pastDesc}>A look back at moments of connection and community.</p>
        </div>
        <div className={styles.galleryGrid}>
          {PAST_EVENTS.map((img, idx) => (
            <div key={idx} className={styles.galleryItem}>
              <img src={img} alt={`Past Event ${idx + 1}`} loading="lazy" />
            </div>
          ))}
        </div>
      </section>

      {/* Venue Hire Link CTA */}
      <section className={styles.venueCta}>
        <div className={styles.ctaBox}>
          <h2>Host Your Own Event</h2>
          <p>Interested in hosting a private event, brand pop-up, or collaboration in our space?</p>
          <Link to="/venue-hire" className={styles.ctaBtn}>Enquire About Venue Hire</Link>
        </div>
      </section>

      <OrderConfirmationModal
        isOpen={showFallbackModal}
        mode="event"
        state={fallbackState}
        order={fallbackTicket}
        onCancel={handleCancelFallbackEvent}
        onClose={() => setShowFallbackModal(false)}
      />
    </div>
  );
}
