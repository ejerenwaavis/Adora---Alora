import { useState, useEffect, useCallback } from 'react';
import { Outlet, NavLink, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Icon from '../components/ui/Icon';
import styles from './AdminLayout.module.css';

export default function AdminLayout() {
  const { user, logout, authFetch } = useAuth();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [pendingNameRequests, setPendingNameRequests] = useState(0);
  const location = useLocation();

  const fetchPendingNameRequests = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    try {
      const res = await authFetch('/api/admin/name-change-requests?status=pending');
      if (res.ok) {
        const data = await res.json();
        setPendingNameRequests(data.pendingCount ?? (data.requests?.length || 0));
      }
    } catch (_) {}
  }, [user, authFetch]);

  useEffect(() => {
    fetchPendingNameRequests();
    const handler = () => fetchPendingNameRequests();
    window.addEventListener('ah:name-requests-updated', handler);
    return () => window.removeEventListener('ah:name-requests-updated', handler);
  }, [fetchPendingNameRequests]);

  // Basic guard (middleware also protects the API, but we protect the UI here too)
  if (!user || !['admin', 'content_editor', 'finance'].includes(user.role)) {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isAdmin = user.role === 'admin';
  const isContentEditor = user.role === 'content_editor';
  const isFinance = user.role === 'finance';

  const isLinkActive = (path, tab = null) => {
    if (path === '/admin' && !tab) {
      return location.pathname === '/admin';
    }
    const currentTab = new URLSearchParams(location.search).get('tab');
    if (tab) {
      return location.pathname === path && currentTab === tab;
    }
    return location.pathname === path && !currentTab;
  };

  return (
    <div className={styles.adminContainer}>
      {/* Mobile Topbar */}
      <header className={styles.mobileHeader}>
        <div 
          className={`${styles.cHamburger} ${isMobileMenuOpen ? styles.open : ''}`} 
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} 
          title="Toggle menu"
        >
          <div className={styles.cHamburgerIcon}>
            <span></span><span></span><span></span>
          </div>
        </div>
        <Link to="/" className={styles.mhBrand} title="Visit Public Site" style={{ textDecoration: 'none' }}>
          <span className={styles.mhWordmark}>Aora House</span>
          <span className={styles.badge}>
            {isContentEditor ? 'Content CMS' : isFinance ? 'Finance' : 'Admin'}
          </span>
        </Link>
      </header>

      {/* Sidebar Overlay */}
      <div 
        className={`${styles.sidebarOverlay} ${isMobileMenuOpen ? styles.show : ''}`}
        onClick={() => setIsMobileMenuOpen(false)}
      ></div>

      <aside className={`${styles.sidebar} ${isMobileMenuOpen ? styles.open : ''}`}>
        <Link to="/" className={styles.brand} title="Visit Public Site" style={{ textDecoration: 'none' }}>
          <span className={styles.wordmark}>Aora House</span>
          <span className={styles.badge}>
            {isContentEditor ? 'Content CMS' : isFinance ? 'Finance' : 'Admin'}
          </span>
        </Link>
        
        <nav className={styles.nav}>
          <div className={styles.navGroup} style={{ marginBottom: '1.25rem' }}>
            <NavLink to="/admin" end className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
              <Icon name="site-content" size={16} className={styles.navIcon} /> Dashboard
            </NavLink>
          </div>

          {/* Site Content CMS */}
          {(isAdmin || isContentEditor) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="site-content" size={14} className={styles.groupIcon} />
                Site Content
              </span>
              <NavLink to="/admin/announcements" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="announcements" size={16} className={styles.navIcon} /> Announcements
              </NavLink>
              <NavLink to="/admin/faqs" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="faqs" size={16} className={styles.navIcon} /> FAQs
              </NavLink>
            </div>
          )}
          
          {/* Café Menu */}
          {(isAdmin || isContentEditor) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="cafe" size={14} className={styles.groupIcon} />
                Café Menu
              </span>
              <Link to="/admin/menu" className={isLinkActive('/admin/menu') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="cafe-items" size={16} className={styles.navIcon} /> Menu Items
              </Link>
              <Link to="/admin/menu?tab=categories" className={isLinkActive('/admin/menu', 'categories') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="layers" size={16} className={styles.navIcon} /> Menu Categories
              </Link>
            </div>
          )}

          {/* Movement */}
          {(isAdmin || isContentEditor) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="movement" size={14} className={styles.groupIcon} />
                Movement
              </span>
              <Link to="/admin/classes" className={isLinkActive('/admin/classes') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="classes" size={16} className={styles.navIcon} /> Class Types
              </Link>
              <Link to="/admin/classes?tab=instructors" className={isLinkActive('/admin/classes', 'instructors') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Instructors
              </Link>
              <NavLink to="/admin/timetable" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="timetable" size={16} className={styles.navIcon} /> Timetable
              </NavLink>
            </div>
          )}

          {/* Fashion */}
          {(isAdmin || isContentEditor) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="fashion" size={14} className={styles.groupIcon} />
                Fashion
              </span>
              <Link to="/admin/fashion" className={isLinkActive('/admin/fashion') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="fashion" size={16} className={styles.navIcon} /> Fashion Items
              </Link>
              <Link to="/admin/fashion?tab=layers" className={isLinkActive('/admin/fashion', 'layers') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="layers" size={16} className={styles.navIcon} /> Fashion Layers
              </Link>
            </div>
          )}

          {/* Venues & Events */}
          {(isAdmin || isContentEditor) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="venues-events" size={14} className={styles.groupIcon} />
                Venues & Events
              </span>
              <Link to="/admin/events" className={isLinkActive('/admin/events') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="spaces-events" size={16} className={styles.navIcon} /> Events
              </Link>
              <Link to="/admin/events?tab=venues" className={isLinkActive('/admin/events', 'venues') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Spaces & Facilities
              </Link>
            </div>
          )}

          {/* People & Access — Super Admin Only */}
          {isAdmin && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="site-content" size={14} className={styles.groupIcon} />
                People & Access
              </span>
              <Link to="/admin/users" className={isLinkActive('/admin/users') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Member Directory
              </Link>
              <Link to="/admin/users?tab=name-requests" className={isLinkActive('/admin/users', 'name-requests') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Icon name="site-content" size={16} className={styles.navIcon} /> Name Requests
                </span>
                {pendingNameRequests > 0 && (
                  <span style={{ background: 'var(--rust, #A4451F)', color: '#FFF', fontSize: '0.68rem', fontWeight: 700, padding: '1px 7px', borderRadius: '999px' }}>
                    {pendingNameRequests}
                  </span>
                )}
              </Link>
              <Link to="/admin/users?tab=staff" className={isLinkActive('/admin/users', 'staff') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="classes" size={16} className={styles.navIcon} /> Staff Management
              </Link>
              <Link to="/admin/users?tab=waiting-list" className={isLinkActive('/admin/users', 'waiting-list') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Waiting List
              </Link>
              <Link to="/admin/users?tab=access" className={isLinkActive('/admin/users', 'access') ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="settings" size={16} className={styles.navIcon} /> Access Matrix
              </Link>
              <NavLink to="/admin/waivers" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Waivers & Records
              </NavLink>
            </div>
          )}

          {/* Commerce & Config */}
          {(isAdmin || isFinance) && (
            <div className={styles.navGroup}>
              <span className={styles.groupTitle}>
                <Icon name="commerce-config" size={14} className={styles.groupIcon} />
                Commerce & Config
              </span>
              <NavLink to="/admin/credit-packs" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="credit-packs" size={16} className={styles.navIcon} /> Credit Packs
              </NavLink>
              <NavLink to="/admin/export" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                <Icon name="site-content" size={16} className={styles.navIcon} /> Export Inventory
              </NavLink>
              {isAdmin && (
                <>
                  <NavLink to="/admin/settings" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                    <Icon name="settings" size={16} className={styles.navIcon} /> Global Settings
                  </NavLink>
                  <NavLink to="/admin/activity-logs" className={({isActive}) => isActive ? styles.active : ''} onClick={() => setIsMobileMenuOpen(false)}>
                    <Icon name="timetable" size={16} className={styles.navIcon} /> Activity Logs
                  </NavLink>
                </>
              )}
            </div>
          )}
        </nav>

        <div className={styles.userBox}>
          <div className={styles.userInfo}>
            <strong>{user.firstName} {user.lastName}</strong>
            <span style={{ textTransform: 'capitalize' }}>{user.role?.replace('_', ' ')}</span>
          </div>
          <button onClick={handleLogout} className={styles.logoutBtn}>Log out</button>
        </div>
      </aside>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
