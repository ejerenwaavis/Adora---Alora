# AORA HOUSE — CLIENT HANDOVER & USER OPERATIONS MANUAL
**Official System Architecture, Feature Inventory & Operational Manual**  
*Version 1.0 · Handover Edition · Lagos, Nigeria*

---

## TABLE OF CONTENTS
1. [Architecture & Technical Foundations](#1-architecture--technical-foundations)
2. [Public & Member-Facing Features (Guest Journey)](#2-public--member-facing-features-guest-journey)
   - [2.1 Navigation & Global Brand Shell](#21-navigation--global-brand-shell)
   - [2.2 Movement Studio & Safety Gate](#22-movement-studio--safety-gate)
   - [2.3 Café & Takeout Desk](#23-café--takeout-desk)
   - [2.4 Fashion Boutique Storefront](#24-fashion-boutique-storefront)
   - [2.5 Events & The Loft](#25-events--the-loft)
   - [2.6 Venue Hire Inquiries](#26-venue-hire-inquiries)
   - [2.7 Member Portal (`/account`)](#27-member-portal-account)
3. [Staff & HQ Portal Architecture (RBAC Matrix)](#3-staff--hq-portal-architecture-rbac-matrix)
   - [3.1 Hostname Routing & Login Architecture](#31-hostname-routing--login-architecture)
   - [3.2 Role Definitions](#32-role-definitions)
   - [3.3 Comprehensive RBAC Matrix](#33-comprehensive-rbac-matrix)
   - [3.4 Universal Logout & Session Management](#34-universal-logout--session-management)
4. [Step-by-Step Operational Workflows](#4-step-by-step-operational-workflows)
   - [4.1 Café Takeout Desk & Kitchen Display System (KDS)](#41-café-takeout-desk--kitchen-display-system-kds)
   - [4.2 Table Reservations & Walk-Ins](#42-table-reservations--walk-ins)
   - [4.3 Class Rosters & QR Check-In](#43-class-rosters--qr-check-in)
   - [4.4 CMS & Content Management](#44-cms--content-management)
   - [4.5 Staff Provisioning & Role Delegation](#45-staff-provisioning--role-delegation)
   - [4.6 Financial Operations & Vendor Payouts](#46-financial-operations--vendor-payouts)
   - [4.7 System Activity Log Auditing](#47-system-activity-log-auditing)
5. [Automated System Triggers & Integrations](#5-automated-system-triggers--integrations)
   - [5.1 Transactional Email Directory (M365 SMTP)](#51-transactional-email-directory-m365-smtp)
   - [5.2 Paystack Gateway Integration & Webhooks](#52-paystack-gateway-integration--webhooks)
   - [5.3 WhatsApp Concierge Integration](#53-whatsapp-concierge-integration)
   - [5.4 Waiting List & Newsletter Capture](#54-waiting-list--newsletter-capture)
6. [Admin-Configurable Settings & Operational Boundaries](#6-admin-configurable-settings--operational-boundaries)
   - [6.1 Global Settings Dictionary (`/admin/settings`)](#61-global-settings-dictionary-adminsettings)
   - [6.2 Intentional Phase 1 Operational Boundaries](#62-intentional-phase-1-operational-boundaries)
   - [6.3 Diagnostic Endpoints & Emergency Server Runbook](#63-diagnostic-endpoints--emergency-server-runbook)

---

## 1. ARCHITECTURE & TECHNICAL FOUNDATIONS

Aora House operates on a **unified MVC architecture** where the Node.js/Express application, MongoDB database layer, and React client-side application coexist within a single deployment root (`/home/aoradmge/aorahouse`).

```
                                  [ INTERNET TRAFFIC ]
                                            │
                 ┌──────────────────────────┴──────────────────────────┐
                 ▼                                                     ▼
      [ Public Guest Domain ]                               [ Internal HQ Domain ]
    • aorahouse.com                                       • hq.aorahouse.com
    • stage.aorahouse.com                                 • staff.aorahouse.com / ?hq=true
                 │                                                     │
                 ▼                                                     ▼
        ( Public Router )                                     ( Internal Staff Router )
  • Home, Movement, Café, Fashion,                     • /admin     ── Super Admin CMS & Access
    Venue Hire, Events, Visit                            • /clerk     ── Front Desk & Rosters
  • /account ── Member Portal                          • /kitchen   ── Live KDS Touchscreen
  • /login, /register, /waiver                         • /finance   ── Daily Revenue & Payouts
                                                       • /concierge ── Inquiries & WhatsApp
                                                                       │
                                            ┌──────────────────────────┘
                                            ▼
                               [ Node.js Express Server ] (Port 3005)
                                            │
                        ┌───────────────────┼───────────────────┐
                        ▼                   ▼                   ▼
                  [ MongoDB ]         [ Paystack ]         [ M365 SMTP ]
                 Mongoose Models     Webhooks & Checkout   9 Auto Emails
```

- **Production Build Path**: `public_html/` (mirrored to `public/` for fallback static hosting).
- **Backend Application Entry**: `app.js` running on Node.js (v22+) managed by CloudLinux Passenger.
- **Port Allocation**: Server runs on port `3005` (Passenger transparently proxies external HTTPS traffic).
- **Domain Split Mechanism**: Real-time hostname inspection in `src/router.jsx`. When the incoming host begins with `hq.`, `staff.`, `portal.`, `admin.`, or has `?hq=true` in the query string, the system renders the `internalRouter`; standard domains render the `publicRouter`.

---

## 2. PUBLIC & MEMBER-FACING FEATURES (GUEST JOURNEY)

### 2.1 Navigation & Global Brand Shell

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  [ANNOUNCEMENT BAR] Soft Launch Passes Available → Reserve Mat                      [X] │
├────────────────────────────────────────────────────────────────────────────────────────┤
│  AORA HOUSE    Movement   Café   Fashion   Venue Hire   Events   Visit   [Search] [Book] [Sign In] │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

#### Announcement Bar CMS Control
- **Display Location**: Sticky header at the top of every public view (`src/components/layout/AnnouncementBar.jsx`).
- **CMS Control Endpoint**: `GET /api/site/announcements` (serves highest priority active announcement).
- **Interactive Controls**:
  - `Message text`: Configurable headline announcement.
  - `Link URL` & `Link Text`: Configurable call-to-action with inline arrow (`→`).
  - `Close button` (`aria-label="Close announcement"`): Hides the bar for the current browsing session.

#### Main Navigation Header (`src/components/layout/Nav.jsx`)
- **Brand Logo**: Links to `/`.
- **Navigation Links**:
  - `Movement` (`/movement`)
  - `Café` (`/cafe`)
  - `Fashion` (`/fashion`)
  - `Venue Hire` (`/venue-hire`)
  - `Events` (`/events`)
  - `Visit` (`/visit`)
- **Search Trigger Button**: Search icon button opening the unified `SearchOverlay.jsx`.
- **Primary CTA Button**: `"Book a Class →"` (desktop) linking to `/movement`.
- **Authentication Gateway**:
  - Guest State: `"Sign In"` button linking to `/login`.
  - Authenticated State: Member Monogram Avatar (`{user.firstName[0]}{user.lastName[0]}`) triggering a floating dropdown:
    - `"Dashboard Overview"` (`/account`)
    - `"My Classes & Events"` (`/account?tab=bookings`)
    - `"My Orders"` (`/account/orders`)
    - `"Digital QR Passes"` (`/account?tab=passes`)
    - *Staff Conditional Divider*: If user has staff role: `"Admin Panel"` (`/admin`) or `"Clerk Desk"` (`/clerk`).
    - `"Sign Out"`: Executes token purge, session cleanup, and redirects to `/`.

#### Search Overlay (`src/components/ui/SearchOverlay.jsx`)
- **Activation**: Click search icon in header or press keyboard shortcut.
- **Query Endpoint**: `GET /api/search?q=:query` (debounced at 400ms; requires minimum 2 characters).
- **Search Domains**:
  - `Events`: Searches title, subtitle, and description.
  - `Venues`: Searches space name, suitable-for tags, and descriptions.
  - `Classes`: Searches class types, disciplines, and difficulty levels.
  - `Instructors`: Searches instructor names and specialities.
  - `Fashion`: Searches designer items, layer names, and materials.
  - `Café`: Searches beverage, food, and pastry menu items.
- **Keyboard Navigation**: Pressing `Escape` closes the overlay; selecting any result navigates directly to that section.

---

### 2.2 Movement Studio & Safety Gate

```
   [ Browse Classes ]
          │
          ▼
   [ Class Detail & Timetable ] ── (Calendar or List View)
          │
          ▼
   [ Select Session ] ── Click "Book Class"
          │
          ├─────────────────────────┬─────────────────────────┐
          ▼                         ▼                         ▼
   Guest Not Signed In      No Credits Available      Credits Available (≥ 1)
   Prompt: "Sign in to book"  Step 2: "Select Credit Pack"    Check Safety Gate
          │                         │                         │
          ▼                         ▼                         ▼
   Redirect: /login          Paystack Checkout         [ SAFETY GATE ]
                             (1, 5, 10 Passes)         • Emergency Contact
                                    │                  • Digital Liability Waiver
                                    ▼                  • Legal Signature
                             Credits Added                    │
                                    │                         ▼
                                    └──────────────────► Booking Confirmed!
                                                         • QR Pass Generated
                                                         • .ICS Calendar Emailed
```

#### Timetable Browsing (`src/pages/Movement.jsx`)
- **Step 1: Class Discovery Grid**: Fetches `GET /api/classes/types`. Displays signature discipline cards (e.g., Reformer Pilates, Lagree, Breathwork & Sound, Strength) with duration tags (`MIN`), intensity levels (`1–5`), and cover photography. Clicking a card opens the interactive schedule.
- **Step 2: Timetable Views**:
  - `Calendar View`: Interactive monthly grid. Days with sessions display golden dot indicators. Clicking a day loads that day's specific sessions.
  - `List View`: Chronological list of upcoming class sessions across the week.
- **Session Item Display**: Start time, duration, instructor name & headshot, room location, capacity status (`Open`, `Filling Fast`, `Waitlist Only`).

#### Movement Studio Safety Gate (`src/pages/account/WaiverModal.jsx` & `src/utils/validation.js`)
Before any class booking can be confirmed, the system evaluates `isSafetyGateComplete(user)`:
1. **Emergency Contact Verification**:
   - `Emergency Contact Name`: Mandatory; minimum 2 characters.
   - `Emergency Contact Phone`: Strict validation (valid Nigerian phone `080...` / `+234...` or international E.164).
   - `Relationship`: Mandatory (e.g., Spouse, Sibling, Parent, Friend).
   - `Medical Notes`: Optional health disclosures (injuries, cardiovascular sensitivity, pregnancy).
2. **Digital Liability Waiver Forensic Execution**:
   - Renders active legal document from `GET /api/user/waiver/active` (governed by Nigerian law and the Arbitration and Mediation Act 2023).
   - **Scroll-to-Bottom Rule**: The acknowledgement checkbox is locked until the user scrolls to the bottom of the legal terms.
   - **Electronic Signature**: Member must type their legal name.
   - **Submission**: Calls `POST /api/user/waiver/sign`. Records forensic metadata: IP address, user agent, signed timestamp, and active waiver version ID (`2026-09`).
   - **Zero-Friction Continuation**: Once signed, the modal automatically proceeds with the pending class booking without requiring the user to re-click.

#### Credit Pack Purchasing (`src/components/BookingModal.jsx`)
- If member has `classCredits === 0`, the modal transitions to **"Select Credit Pack"**:
  - `1 Class Pass`: Drop-in single access.
  - `5 Class Pack`: Marked with **"Most Popular"** badge. Shows per-class discount rate; valid 30 days.
  - `10 Class Pack`: Marked with **"Best Value"** badge. Maximum per-class savings; valid 60 days.
- **Checkout Trigger**: Clicking `"Select Tier"` calls `POST /api/bookings/purchase-pack` with `{ packId }`. Redirects to Paystack secure checkout.
- **Fulfillment**: Paystack verifies payment, creates a `CreditGrant` record, increments `user.classCredits`, and returns the user with newly activated credits.

#### Booking Confirmation & Waitlist
- **Confirmed Booking**: 1 credit deducted. User receives on-screen success confirmation and automated email with `.ics` calendar file.
- **Waitlist Standby**: If class is fully booked, button displays `"Join Waitlist"`. Does not charge credits upon joining. When a spot opens up, the background worker sends a **5-Minute Priority Claim Link** via email.

---

### 2.3 Café & Takeout Desk

```
   [ Browse Menu ] ── (Coffee, Matcha, Bowls, Pastries, Nigerian Flavours)
          │
          ▼
   [ Add to Cart ] ── LocalStorage & Session Backup
          │
          ▼
   [ Review Drawer ] ── Items, Quantities, Total (₦)
          │
          ▼
   [ Checkout Form ] ── Name, Validated Phone (+234), Validated Email
          │
          ▼
   [ Paystack Checkout ] ── Card, USSD, Bank Transfer
          │
   ┌──────┴──────────────────────────────────────────────────────┐
   ▼                                                             ▼
[ Payment Completed ]                                   [ Abandoned / Cancelled ]
• Redirect to /cafe?orderSuccess=true                   • Modal shows failure note
• Kitchen KDS alert via Socket.io                       • "Cancel Checkout" restores cart
• Itemized receipt emailed to customer                  • Backend marks order CANCELLED
• Real-time on-screen order tracker                     • No duplicate charge risk
```

#### Menu Browsing (`src/pages/Cafe.jsx`)
- **Data Source**: `GET /api/site/menu` (items categorized under Coffee & Matcha, Breakfast & Bowls, Lunch & Mains, Pastries, Drinks).
- **Item Details**: Dietary pills (`GF` Gluten-Free, `VG` Vegan, `DF` Dairy-Free), price in Naira, description, allergen warnings.
- **Cart Drawer**:
  - Quantity controls (`+` / `-`).
  - Running total calculation.
  - Persistent storage in `localStorage` (`aora_cart`) so page refreshes never wipe customer selections.

#### Checkout Validation & Paystack Transition
- **Customer Details Form**:
  - `Full Name`: Required; minimum 2 characters; letters only.
  - `Phone Number`: Evaluated by `validatePhone`. Rejects alphanumeric characters; requires valid Nigerian mobile prefix (`070`, `080`, `081`, `090`, `091`) or international E.164.
  - `Email Address`: Strictly validated against RFC 5322 regex; prevents typos and missing top-level domains.
- **Order Initialization**: Calls `POST /api/orders`. Saves order in `PENDING` payment state. Backs up cart to `sessionStorage` (`ah_backup_cart`) and stores reference `ah_pending_order_ref`.
- **Paystack Payment**: Customer is transferred to Paystack gateway supporting Nigerian Cards, USSD, Apple Pay, and Bank Transfers.

#### Recovery & Abandonment Management
- **Return Polling**: When customer returns to the tab, the system checks `document.visibilityState` and queries `/api/payments/verify/:reference` for 25 seconds.
- **Cancel Button**: If customer closes Paystack without paying, an explicit **"Cancel Checkout"** button is displayed. Clicking it:
  1. Immediately purges pending references from `sessionStorage`.
  2. Sends `POST /api/orders/:id/cancel` to mark the unpaid ticket `CANCELLED`.
  3. Restores the customer's cart items from backup so they can re-try without re-entering their items.
- **Confirmed Ticket Modal** (`OrderConfirmationModal.jsx`):
  - Displays Order Reference `#ORD-XXXXXX`.
  - Displays Live Kitchen Status: **"Kitchen Preparation in Progress — Estimated ready time: 15–20 minutes"**.
  - Provides direct link: `"View in Member Account →"`.

---

### 2.4 Fashion Boutique Storefront

- **Concept**: Rotating edits, archive designer finds, and curated partner rails (Raire).
- **Interaction**: Guests browse by "Fashion Layers" (Curated seasonal collections).
- **Checkout Modal (`FashionCheckoutModal.jsx`)**:
  - Size Selector (`XS`, `S`, `M`, `L`, `XL`, `Free Size`).
  - Order Mode Toggle:
    - `"Purchase Item"`: Direct purchase processing through boutique desk.
    - `"Reserve Item"`: 48-hour boutique fitting room hold.
  - Customer Fields: Full Name, Email, Phone.
  - Submits to `POST /api/fashion/order`; dispatches notification to Guest Concierge.

---

### 2.5 Events & The Loft

- **Event Views (`src/pages/Events.jsx`)**: Filterable by upcoming and past events. Slugs supported at `/events/:slug`.
- **Event Card**: Title, date & time, venue room (`The Loft`, `Movement Studio`, `Café Garden`), ticket price (or `"Complimentary"`), capacity availability.
- **Booking Flow (`EventCheckoutModal.jsx`)**:
  - Guest selects ticket quantity (`1–10`).
  - Submits to `POST /api/events/:id/book`.
  - If paid: redirects to Paystack. Upon verification, increments `ticketsSold` and updates event status to `sold_out` when full.
  - Sends calendar invitation (`.ics`) and ticket confirmation email to customer.

---

### 2.6 Venue Hire Inquiries

- **Spaces Offered (`src/pages/VenueHire.jsx`)**:
  - `The Loft`: 50–70 capacity learning venue for masterclasses, brand activations, private screenings, panel discussions, and offsites.
  - `The Café`: Intimate evening hire for private dinners, celebrations, and networking receptions.
- **Enquiry Form Fields**:
  - First Name, Last Name, Email, Phone, Organisation / Brand Name.
  - Event Type (Dropdown: Workshop, Private Dinner, Seminar, Brand Pop-Up, Photo/Film Shoot).
  - Expected Guest Count (Numeric stepper).
  - Target Date & Alternative Date.
  - Preferred Time Window (Start time to End time).
  - Space Preference (`The Loft` vs `The Café`).
  - Seating Style (Theatre, Round-table, Classroom, Open Lounge).
  - Add-on Checkboxes: `Catering Required`, `Audio/Visual Support Required`.
  - Event Brief / Special Requests (Textarea).
  - Anti-Spam Security: Protected by hidden `HoneypotField`.
- **Submission**: Calls `POST /api/venue/enquiry`. Dispatches automated acknowledgement email (`sendVenueEnquiryAck`) to customer and alerts the concierge team.

---

### 2.7 Member Portal (`/account`)

The Member Portal is accessible only to authenticated users (`RequireAuth`).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  AORA HOUSE  [MEMBER PORTAL]                                        Hello, Adanna     │
├─────────────────┬──────────────────────────────────────────────────────────────────────┤
│  • Dashboard    │  MOVEMENT STUDIO WALLET                                              │
│  • My Orders    │  Available Studio Credits: 4               [PURCHASE CLASS PASSES]   │
│  • Passes &     │  [5-Class Pack: 3/5 Left · Exp Nov 30]                              │
│    Billing      ├──────────────────────────────────────────────────────────────────────┤
│  • Profile &    │  UPCOMING SESSIONS & DIGITAL QR PASSES                                │
│    Settings     │  Reformer Sculpt · Sat 9:00 AM · Instructor: Amara · Room: Studio 2  │
│  • Liability    │  [VIEW DIGITAL QR PASS]  [CANCEL RESERVATION]                        │
│    Waiver       ├──────────────────────────────────────────────────────────────────────┤
│                 │  PAID ORDER & CREDIT HISTORY (Itemized Receipts)                     │
│  [LOG OUT]      │  Date       Description                 Amount    Status   Receipt   │
│                 │  Nov 11     5-Class Studio Pack         ₦75,000   Paid     [VIEW]    │
│                 │  Nov 10     Café Takeout (Matcha x 2)   ₦9,000    Paid     [VIEW]    │
└─────────────────┴──────────────────────────────────────────────────────────────────────┘
```

#### Tab 1: Dashboard Overview (`src/pages/account/Dashboard.jsx`)
- **Active Class Passes & Wallet**: Displays total remaining class credits with real-time balance sync.
- **Upcoming Reservations**: Lists all confirmed movement classes and event tickets with date, time, instructor, and room.
- **Digital QR Pass Launcher**: Opens `QRPassModal.jsx` displaying the member's encoded forensic QR code for front-desk check-in.
- **Waitlist Priority Action Banner**: If a member has been promoted from a standby waitlist, an urgent golden countdown card appears with a live clock (`MM:SS remaining to claim`) and two action buttons:
  - `Claim Spot (1 Credit)`
  - `Pass to Next`

#### Tab 2: My Orders (`src/pages/account/OrdersPage.jsx`)
- **Café Takeout History**: Displays past and ongoing café orders with live status badges (`Preparing`, `Ready for Pickup`, `Completed`).
- **Fashion Boutique Inquiries**: Displays boutique purchases and reservations with item snapshots, selected sizes, and status.

#### Tab 3: Passes & Billing (`src/pages/account/BillingPage.jsx`)
- **Movement Studio Wallet Card**:
  - Displays `"Available Studio Credits: X"`.
  - Individual grant pills showing remaining balances and expiry dates (e.g., `5 Class Pack: 3/5 left · Exp 12/15/2026`).
  - Primary Action Button: `"Purchase Class Passes"` (opens pack checkout drawer).
- **Order & Credit History Table**:
  - Columns: `Date`, `Description`, `Amount (₦)`, `Status` (`Paid`), `Receipt`.
  - Paginated list (8 records per page) showing café orders, class packs, event tickets, and Paystack drop-in classes.
  - Empty state when no transactions exist: `"No billing history recorded yet."`
  - Action Button: `"View Receipt"` — opens itemized breakdown modal showing transaction reference, member name, line items, and a `"Print Receipt"` trigger.
- **Phase 2 Membership Teaser Card**:
  - Styled in Cream (`#FAF6EF`) with Rust accents:  
    *"Aora House Annual & Monthly Memberships — Founding memberships and exclusive tiers are rolling out in Phase 2. In the meantime, enjoy full studio access via individual drop-ins and multi-class packs."*

#### Tab 4: Profile & Settings (`src/pages/account/ProfileSettings.jsx`)
- **Profile Picture**:
  - Displays current custom avatar or default initials avatar.
  - File upload trigger for new portrait images.
  - **"Remove Photo" Button**: Clears custom avatar and reverts user document to default initials placeholder.
- **Personal Information**: Editable First Name, Last Name, Phone Number (strictly validated), Email (read-only).
- **Movement Safety & Medical Details**:
  - Emergency Contact Name.
  - Emergency Contact Phone (validated against Nigerian/international phone standards).
  - Relationship (Spouse, Sibling, Parent, Friend).
  - Medical Notes / Physical Limitations.
- **Liability Waiver Audit Status**:
  - Displays `"Signed & Active"` badge with original signing timestamp.
  - Action Button: `"View Signed Agreement"` (opens modal displaying the full signed legal agreement).
- **Communication Preferences**:
  - Marketing & Studio Announcements (Toggle checkbox).
  - Transactional & Booking Receipts (Toggle checkbox).
  - SMS Session Reminders (Toggle checkbox).
- **Security & Password**: Secure password update form requiring Current Password, New Password, and Confirm Password.

---

## 3. STAFF & HQ PORTAL ARCHITECTURE (RBAC MATRIX)

### 3.1 Hostname Routing & Login Architecture

| Environment | Login URL | Access Method |
| :--- | :--- | :--- |
| **Public Guest Portal** | `https://aorahouse.com/login` | Standard web login for house guests & members |
| **Staff & HQ Portal** | `https://hq.aorahouse.com/login` | Dedicated internal staff subdomain |
| **Alternative Staff Hosts**| `staff.aorahouse.com`, `admin.aorahouse.com`, `portal.aorahouse.com` | Automatically routes to internal staff views |
| **Development Override** | `https://stage.aorahouse.com/?hq=true` | Sets `hq_override=true` in `localStorage` for testing HQ mode |

- **Authentication Session**: JWT token stored in browser session storage / local storage. Validated on every backend request via `middleware/auth.js` (`requireAuth`).
- **Role-Based Redirection (`StaffHomeRedirect`)**: Upon authenticating at `/login`, the application checks `user.role` and immediately routes the user to their designated workspace:
  - `admin`, `content_editor` ➔ `/admin`
  - `clerk` ➔ `/clerk`
  - `kitchen`, `chef` ➔ `/kitchen`
  - `finance` ➔ `/finance`
  - `concierge` ➔ `/concierge`
  - `instructor` ➔ `/instructor`
  - `member` ➔ `/account`
- **Logout Flow**: Every staff layout (`AdminLayout`, `ClerkLayout`, `KitchenKDS`, `FinanceLayout`, `ConciergeLayout`, `InstructorLayout`) includes a prominent **"Sign Out" / "Log out"** button. Clicking it executes `logout()` from `AuthContext`, purges all authentication tokens, resets local state, and redirects to `/login`.

---

### 3.2 Role Definitions

1. `admin` (Super Admin): Full system access (CMS, settings, user provisioning, system activity logs, clerk desk, finance).
2. `clerk` (Front Desk Clerk): Front-desk operations (QR check-ins, walk-ins, café seating, guest verification, daily class rosters).
3. `content_editor` (Content Editor): CMS management (café menu, classes, timetable, events, fashion, announcements, FAQs).
4. `instructor` (Studio Instructor): Read-only access to class timetables and assigned attendee rosters.
5. `finance` (Finance Manager): Revenue dashboards, transaction summaries, credit pack management, vendor/instructor payouts.
6. `concierge` (Guest Concierge): Guest communications, WhatsApp live inbox, venue enquiries, direct requests.
7. `kitchen` / `chef` (Kitchen & Barista Staff): Kitchen Display System (KDS), real-time order queue, ticket status transitions (`Accept & Prep`, `Mark as Ready`, `Complete / Handed Over`).
8. `member` (House Member): Standard registered guest account (studio class booking, digital pass QR, café takeout, receipt viewing, billing).

---

### 3.3 Comprehensive RBAC Matrix

| Portal Route / Module | Super Admin (`admin`) | Content Editor (`content_editor`) | Front Desk Clerk (`clerk`) | Kitchen Staff (`kitchen`/`chef`) | Finance Manager (`finance`) | Guest Concierge (`concierge`) | Studio Instructor (`instructor`) | House Member (`member`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Public Site & Member Portal** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | **Yes** |
| **Clerk Console (`/clerk`)** | Yes | No | **Yes** | No | No | No | No | No |
| ├── Class Rosters & Check-ins | Yes | No | Yes | No | No | No | No | No |
| ├── Café Orders & Reservations | Yes | No | Yes | No | No | No | No | No |
| ├── Walk-in Registration | Yes | No | Yes | No | No | No | No | No |
| └── QR Scanner Modal | Yes | No | Yes | No | No | No | No | No |
| **Kitchen KDS (`/kitchen`)** | Yes | No | No | **Yes** | No | No | No | No |
| ├── View Active Takeout Queue | Yes | No | No | Yes | No | No | No | No |
| └── Transition Order Statuses | Yes | No | No | Yes | No | No | No | No |
| **Finance Desk (`/finance`)** | Yes | No | No | No | **Yes** | No | No | No |
| ├── Daily Gross/Net Revenue | Yes | No | No | No | Yes | No | No | No |
| └── Vendor & Instructor Payouts | Yes | No | No | No | Yes | No | No | No |
| **Concierge Desk (`/concierge`)** | Yes | No | No | No | No | **Yes** | No | No |
| ├── Live WhatsApp Inbox | Yes | No | No | No | No | Yes | No | No |
| └── Guest Venue Enquiries | Yes | No | No | No | No | Yes | No | No |
| **Instructor Portal (`/instructor`)** | Yes | No | No | No | No | No | **Yes** | No |
| └── Read-only Class Rosters | Yes | No | No | No | No | No | Yes | No |
| **Admin Panel (`/admin`)** | **Yes** | Partial | No | No | Partial | No | No | No |
| ├── Dashboard Analytics | Yes | Yes | No | No | Yes | No | No | No |
| ├── Announcements CMS | Yes | Yes | No | No | No | No | No | No |
| ├── FAQs CMS | Yes | Yes | No | No | No | No | No | No |
| ├── Café Menu & Categories CMS| Yes | Yes | No | No | No | No | No | No |
| ├── Classes & Instructors CMS | Yes | Yes | No | No | No | No | No | No |
| ├── Timetable Schedule CMS | Yes | Yes | No | No | No | No | No | No |
| ├── Fashion Items & Layers CMS | Yes | Yes | No | No | No | No | No | No |
| ├── Events & Spaces CMS | Yes | Yes | No | No | No | No | No | No |
| ├── Credit Packs CMS | Yes | No | No | No | Yes | No | No | No |
| ├── Export Inventory Data | Yes | Yes | No | No | Yes | No | No | No |
| ├── Member Directory | **Yes** | No | No | No | No | No | No | No |
| ├── Staff Provisioning | **Yes** | No | No | No | No | No | No | No |
| ├── Waiting List Management | **Yes** | No | No | No | No | No | No | No |
| ├── Waivers & Legal Records | **Yes** | No | No | No | No | No | No | No |
| ├── Global House Settings | **Yes** | No | No | No | No | No | No | No |
| └── System Activity Logs | **Yes** | No | No | No | No | No | No | No |

---

### 3.4 Universal Logout & Session Management

Every staff interface across all roles features a standard, prominent **"Sign Out"** trigger. Clicking it executes the following atomic sequence:
1. Purges authentication tokens from browser storage (`localStorage` & `sessionStorage`).
2. Resets `AuthContext` application state to unauthenticated.
3. Closes any open background WebSockets (KDS).
4. Redirects the client immediately to `/login`.

---

## 4. STEP-BY-STEP OPERATIONAL WORKFLOWS

### 4.1 Café Takeout Desk & Kitchen Display System (KDS)

#### Kitchen KDS Operational Steps (`/kitchen`)
1. **Screen Layout**: Touchscreen-optimized dark interface divided into 3 kanban columns:
   - `Column 1: New Orders` (Pending / Accepted)
   - `Column 2: Preparing` (Currently being made by kitchen or barista)
   - `Column 3: Ready for Pickup` (Waiting at takeaway counter)
2. **Real-Time Arrival**: When a guest pays for an order on the website, Socket.io broadcasts `new_order`. The new order card snaps to the top of Column 1 without requiring page reloads. A backup 10-second polling worker guarantees zero dropped orders.
3. **Elapsed Urgency Timers**: Every ticket computes `now - createdAt`:
   - `< 5 mins`: Standard font / dark brown card.
   - `5–10 mins`: Yellow alert border (`urgentYellow`) warning of prep delay.
   - `≥ 10 mins`: Flashing red alert border (`urgentRed`) signifying overdue order.
4. **Action Sequence**:
   - Step A: Kitchen staff taps **`[Accept & Prep]`** on new ticket. Status advances to `PREPARING` and card moves to Column 2.
   - Step B: When drinks/food are plated and bagged, staff taps **`[Mark as Ready]`**. Card moves to Column 3; system automatically sends customer the **Order Ready Email** (`sendCafeOrderReady`).
   - Step C: When customer presents their reference at the counter and collects the bag, staff taps **`[Complete / Handed Over]`**. Ticket is archived from the screen.

#### Front Desk Clerk Café Management (`/clerk/cafe`)
1. Access `/clerk/cafe`.
2. Toggle between **`🛍️ Takeout Orders`** and **`🪑 Table Reservations`**.
3. Use status filter pills: `All Orders`, `New / Pending`, `Preparing`, `Ready for Pickup`, `Collected`, `Cancelled`.
4. To advance an order, click **`Start Prep`**, **`Mark Ready 🔔`**, or **`Collected ✓`**.
5. To cancel an order, click **`Cancel`** and confirm the browser alert.

---

### 4.2 Table Reservations & Walk-Ins

#### Managing Daily Reservations (`/clerk/cafe` ➔ `Table Reservations`)
1. Review today's guest reservations list showing Time, Guest Name, Party Size, Contact Phone, Seating Area, and Status.
2. When the party arrives, click **`Seat Guest`** (advances status to `seated`).
3. When the party leaves, click **`Complete`** (advances status to `completed`).
4. Click **`[Print List]`** in the top action bar to trigger a print-formatted hard copy of the day's seating sheet for the floor host.

#### Creating Walk-In Bookings (`+ Add Walk-in` Button)
1. Click **`[+ Add Walk-in]`** in the top action bar (or in the sidebar).
2. The `WalkinModal` appears:
   - Choose Service Type: `Movement Studio Class` or `Café Table`.
   - Enter Guest Name and Phone Number.
   - If Class: Select target session from today's timetable. System checks remaining capacity. If class is full, a capacity warning alerts the clerk.
   - If Café: Enter Party Size and assigned Table Number.
3. Click **`Confirm Walk-In`**.
4. Database record is created immediately; an audit log entry (`walkin_created`) is saved.

---

### 4.3 Class Rosters & QR Check-In

#### Checking Guests In via Class Roster (`/clerk/classes`)
1. Select the target class session from today's horizontal timetable list (e.g., `09:00 AM – Reformer Sculpt · Amara`).
2. The guest roster loads, showing:
   - Attendee Name, Contact Email/Phone, Pass Reference (`#MB-XXXXXX`), Payment Status (`PAID`).
   - Waiver Compliance Badge: `Waiver Signed` (green) or `Waiver Pending` (amber).
   - Check-in Status: `Checked In` (with timestamp) or `Pending`.
3. To check in an attendee manually, click **`[Check In]`**.
4. **30-Minute Time Gate Enforcement**: If the clerk attempts to check in an attendee more than 30 minutes before the scheduled class start time, the API rejects the request with:  
   *`"Check-in opens 30 minutes before class."`*

#### Fast QR Scanner Modal (`/clerk` ➔ Sidebar `QR check-in`)
1. Click **`QR check-in`** in the clerk navigation.
2. The camera scanner modal opens. The clerk presents the camera to the guest's mobile screen displaying their Digital QR Pass.
3. The scanner decodes the token (`CLASS:<bookingId>` or `EVENT:<bookingId>`):
   - Valid Token: Validates booking status, confirms 30-minute window rule, marks `checkedInAt = new Date()`, plays a positive audio chime, and displays green verification alert.
   - Already Checked In: Displays warning alert: *"Guest already checked in at HH:MM"*.
   - Early Scan (> 30 mins): Displays rejection alert: *"Check-in opens 30 minutes before class"*.

---

### 4.4 CMS & Content Management (`/admin`)

Every CMS module is accessible to Super Admins (`admin`) and Content Editors (`content_editor`).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  SITE CONTENT CMS WORKFLOW                                                             │
├────────────────────────────────┬───────────────────────────────────────────────────────┤
│  1. Announcements              │  Message, Link URL, Link Text, Active Switch          │
│  2. FAQs                       │  Question, Answer, Category, Sort Order, Published    │
│  3. Café Menu                  │  Name, Price (₦), Category, Dietary Tags, Image       │
│  4. Movement Class Types       │  Title, Duration, Intensity (1-5), Room, Cover Image  │
│  5. Timetable Schedule         │  Class Type, Instructor, Start/End, Recurring Series  │
│  6. Fashion Catalog            │  Item Name, Price, Sizes, Layer, Boutique Rail        │
│  7. Events & Loft Spaces       │  Title, Date/Time, Room, Price, Capacity, Recurrence  │
│  8. Liability Waivers          │  Version ID, Legal Body HTML, Publish & Activate      │
└────────────────────────────────┴───────────────────────────────────────────────────────┘
```

#### 1. Announcements (`/admin/announcements`)
- Fields: `Message` (Text), `Link Text` (e.g., "Learn More"), `Link URL` (Path/URL), `Active Status` (Toggle).
- Action: Saving automatically updates the top notification banner across the entire public website.

#### 2. FAQs (`/admin/faqs`)
- Fields: `Question` (Text), `Answer` (Markdown/HTML), `Category` (General, Movement, Café, The Loft, Memberships), `Sort Order` (Integer), `Published` (Toggle).

#### 3. Café Menu Items & Categories (`/admin/menu`)
- Menu Categories Tab: Create and order menu headings (e.g., `Coffee & Tonics`, `Breakfast & Bowls`).
- Menu Items Tab:
  - `Name`: Dish or beverage title.
  - `Price`: Entered in Naira (backend converts to Kobo).
  - `Category`: Dropdown linked to active categories.
  - `Description`: Ingredients and culinary notes.
  - `Dietary Tags`: Checkboxes for Gluten-Free, Vegan, Dairy-Free, Nut-Free.
  - `Available Status`: Toggle for 86ing items when out of stock.
  - `Item Image`: Direct image upload or URL.

#### 4. Movement Classes & Instructors (`/admin/classes`)
- Instructors Tab: First Name, Last Name, Bio, Speciality disciplines, Profile Photo.
- Class Types Tab: Name, Duration in Minutes, Intensity Level (1–5), Room Assignment (Studio 1, Studio 2, Strength Room), Description, Cover Image.

#### 5. Timetable Scheduling (`/admin/timetable`)
- Single Session Creation: Select Class Type, Instructor, Start Date & Time, End Date & Time, Capacity limit.
- **Conflict Detection**: Backend automatically audits room availability and instructor schedule before saving. If instructor or room is booked, scheduling is blocked.
- **Recurring Series Generation**: Check `"Make Recurring Series"`. Select Frequency (`weekly`, `bi-weekly`), Days of the Week, and Repeat Count (e.g., 4, 8, 12 weeks). System creates occurrence #1 and batch-inserts the subsequent linked sessions with a shared `seriesId`.

#### 6. Fashion Inventory (`/admin/fashion`)
- Fashion Layers Tab: Create seasonal curations or brand partner layers.
- Fashion Items Tab: Item Name, Price in Naira, Available Sizes (`XS`, `S`, `M`, `L`, `XL`, `Free Size`), Brand Partner / Seller Name, High-res Lookbook Photos, In-Stock toggle.

#### 7. Events & Spaces (`/admin/events`)
- Create public or private events for The Loft or Café.
- Fields: Title, Slug, Start Date/Time, End Date/Time, Location Space, Ticket Price (0 for free events), Total Capacity, Cover Image, Description.
- Recurring Events: Supports series generation with date-stamped slugs (e.g., `mastermind-series-20261120`).

#### 8. Liability Waivers (`/admin/waivers`)
- Super Admin only.
- Publish New Waiver: Enter Version ID (e.g., `2026-12`), Waiver Title, and Legal Body Text.
- Clicking `"Publish & Activate"` sets this version as the global requirement in `Setting.waiver_current_version`. All existing members with older versions will be prompted to sign the updated legal document before their next booking.
- Audit Trail: Renders searchable table of all signed member waivers with member name, email, IP address, user agent, and signing timestamp. Includes **`[Export HTML]`** button to generate a certified legal affidavit.

---

### 4.5 Staff Provisioning & Role Delegation (`/admin/users?tab=staff`)

*Strictly restricted to Super Administrators (`role === 'admin'`).*

#### Creating New Staff Members
1. Navigate to `/admin/users` and click the **`Staff Management`** tab.
2. Click **`[+ Provision Staff]`**.
3. Fill out the provisioning form:
   - `First Name` & `Last Name`: Staff legal name.
   - `Email Address`: Staff email (must be unique).
   - `Phone Number`: Direct mobile number.
   - `Role Assignment`: Dropdown selecting one of:
     - `clerk` (Front Desk Clerk)
     - `content_editor` (Content Editor)
     - `instructor` (Studio Instructor)
     - `finance` (Finance Manager)
     - `concierge` (Guest Concierge)
     - `admin` (Super Admin)
   - `Temporary Password`: Minimum 8 characters.
   - `Confirm Password`: Must match.
4. Click **`Provision Account`**.
5. Backend creates user document with hashed password, logs a `staff_provisioned` activity entry, and immediately enables login at `hq.aorahouse.com/login`.

#### Deactivating or Editing Staff
- To change a staff member's role or phone number: Click **`Edit`** on their row, adjust details, and click **`Save Changes`**.
- To revoke access: Click **`Deactivate`**. This sets `isActive = false`. Any active session tokens are invalidated immediately, and the user is barred from logging in.

---

### 4.6 Financial Operations & Vendor Payouts (`/finance`)

Accessible to Super Admins (`admin`) and Finance Managers (`finance`).

#### Daily Revenue Reconciliation (`/finance`)
- **Gross Revenue**: Aggregated sum of all successful Paystack transactions across Café Takeout, Class Packs, Event Tickets, and Venue Deposits for the current business day.
- **Paystack Estimated Gateway Fees**: Computed at ~1.5% processing fee.
- **Net Expected Settlement**: Gross Revenue minus processor fees, showing expected next-business-day bank payout.
- **Transaction Breakdown**: Chronological table showing Time, Category (`Cafe`, `Fashion`, `Events`, `Classes`), Amount (₦), and Paystack Reference.

#### Vendor & Instructor Payouts (`/finance/payouts`)
- **Purpose**: Tracks consignment sales owed to fashion designers, class commission owed to guest movement instructors, and supplier invoices.
- **Actions**:
  - `Mark Paid`: Clicked on an individual pending payout row after initiating manual bank transfer. Updates status from `Pending` to `Paid` and records timestamp.
  - `Process All Pending`: Bulk action confirming that all cleared payables for the current cycle have been settled.

---

### 4.7 System Activity Log Auditing (`/admin/activity-logs`)

*Accessible to Super Administrators.*

- **Scope**: Centralized forensic audit log tracking every administrative, financial, and operational modification across the house.
- **Non-Blocking Architecture**: Writes are handled asynchronously; any logging error is gracefully recorded in `ErrorLog` without disrupting the underlying user transaction.
- **Category Filters**:
  - `CAFE` (Takeout status updates, menu modifications)
  - `CLASSES` (Class creation, session updates, timetable cancellations)
  - `EVENTS` (Event publications, ticket modifications)
  - `USERS` (Staff provisioning, member profile edits)
  - `CONCIERGE` (Guest inquiries, status adjustments)
  - `VENUE` (Venue enquiry updates, deposit confirmations)
  - `WAITLIST` (Manual waitlist additions, promotions, deletions)
  - `WAIVER` (Publishing and activation of legal waiver versions)
  - `CMS` (Announcements, FAQs, site copy changes)
  - `SETTINGS` (Changes to global operational variables)
  - `FASHION` (Boutique items, inventory updates)
  - `OPERATIONS` (QR check-ins, manual walk-ins, kiosk scans)
- **Table Columns**:
  - `Action`: Color-coded badge (Green for Create/Provision/Check-in; Gold for Update/Status; Red for Delete/Deactivate).
  - `Item Affected`: Specific title, member name, or record reference.
  - `Category`: Operational classification pill.
  - `User`: Full name and role of the staff member who executed the action (or "System" if automated).
  - `Date & Time`: Timestamp in local time.

---

## 5. AUTOMATED SYSTEM TRIGGERS & INTEGRATIONS

### 5.1 Transactional Email Directory (M365 SMTP)

All automated emails are dispatched through Microsoft 365 Exchange SMTP (`smtp.office365.com` / TLS Port `587`) using the brand shell (`services/mailer.js`).

| Email Trigger | Recipient | Subject Line Pattern | Attachments / Actions Included |
| :--- | :--- | :--- | :--- |
| **1. Class Booking Confirmed** | Member | `Your Class Pass: {ClassName} — Aora House` | `.ics` Calendar File, Google Calendar deep link, Room location, Pass reference `#MB-XXXXXX` |
| **2. Event Ticket Confirmed** | Guest / Member | `Event Ticket Confirmed: {EventTitle} — Aora House` | `.ics` Calendar File, Google Calendar deep link, Venue space, Ticket reference `#EV-XXXXXX` |
| **3. Venue Enquiry Received** | Inquiring Client| `We received your venue hire enquiry — Aora House` | Itemized summary of requested space, target date, guest count, and 24–48hr review notice |
| **4. Account Email Verification** | New Member | `Verify your email address — Aora House` | One-click cryptographic verification button linking to `/verify-email?token=...` |
| **5. Password Reset Request** | Member | `Reset your password — Aora House` | Time-sensitive (1-hour) secure password reset button linking to `/reset-password?token=...` |
| **6. Waitlist Priority Promotion** | Standby Member | `Spot Available! Claim your spot in {ClassName} (5 Mins) — Aora House`| **5-Minute Urgency Timer**, 1-click claim button linking to `/account?claimBookingId=...` |
| **7. Two-Factor Authentication**| Staff / Admin | `Your Verification Code: {Code} — Aora House Security` | Large 6-digit numeric OTP code; 10-minute security expiry |
| **8. Café Order Placed Receipt**| Customer | `Order Received ({OrderRef}) — Café at Aora House` | Itemized order breakdown, quantities, total paid in Naira, pickup counter instructions |
| **9. Café Order Ready for Pickup**| Customer | `☕ Your Order is Ready for Pickup ({OrderRef}) — Café at Aora House` | Pickup reference number, Barista takeaway counter instructions |

---

### 5.2 Paystack Gateway Integration & Webhooks

- **API Endpoint Mount**: `routes/payments.js` (Root: `/api/payments`).
- **Supported Payment Channels**: Nigerian Debit/Credit Cards (Mastercard, Visa, Verve), USSD, Apple Pay, Bank Transfers.
- **Webhook Endpoint**: `POST /api/payments/webhook`.
  - **Security**: Validates incoming `x-paystack-signature` header using HMAC SHA-512 against `PAYSTACK_SECRET_KEY` / `PAYSTACK_WEBHOOK_SECRET`.
  - **Idempotency**: All fulfillment logic inside `fulfillPayment()` is idempotent. If a customer is verified via browser redirect and Paystack simultaneously sends a webhook, credits will never be granted twice and orders will never be duplicated.
- **Fulfillment Types**:
  1. `credit_pack`: Creates `CreditGrant`, assigns expiry date, increments `user.classCredits`.
  2. `class_booking`: Creates confirmed `Booking`, sends calendar email with `.ics`.
  3. `cafe_order`: Marks `Order` as `PAID`, sets status to `ACCEPTED`, sends receipt email, triggers live socket notification to Kitchen KDS.
  4. `event_ticket`: Creates `EventBooking`, increments `event.ticketsSold`, sends ticket confirmation email with `.ics`.
  5. `venue_enquiry`: Marks `depositPaid = true` and updates enquiry to `confirmed`.

---

### 5.3 WhatsApp Concierge Integration

- **Guest-Facing Touchpoints**:
  - Homepage Contact Section (`src/components/home/VisitPanel.jsx`): Direct `"WhatsApp"` button.
  - Global Footer (`src/components/layout/Footer.jsx`): `"WhatsApp"` link in the Connect column.
- **Dynamic Phone Number Resolution**:
  - The application queries `Setting.whatsapp_number` from the database.
  - If unset, it falls back to environment variable `VITE_TWILIO_WHATSAPP_NUMBER`.
  - If both are unset, it uses fallback `+17372324091`.
  - **Admin can update this phone number at any time in `/admin/settings` without code redeployment**.
- **Internal Concierge Station**: `/concierge/whatsapp` provides an operational interface for the concierge desk to view incoming inquiries and converse with guests.

---

### 5.4 Waiting List & Newsletter Capture

- **Capture Locations**:
  - Pre-launch coming soon page (`coming-soon.html`).
  - Public waitlist form (`POST /api/site/waitlist`).
  - Movement class standby waitlists.
- **Database Storage**: Saved in the `Waitlist` collection (`models/Waitlist.js`). Captures email, signup timestamp, IP address, user agent, source, and `perkStatus` (`pending`, `perk_granted`, `contacted`).
- **Admin Management & Export** (`/admin/users?tab=waiting-list`):
  - Live metric counters for All, Pending, Perk Granted, and Contacted subscribers.
  - Search by email and filter by perk status.
  - Modal to grant perks or record internal staff notes.
  - **`[Export CSV]` Button**: Direct download triggering `GET /api/admin/waitlist-export` which generates an RFC 4180 CSV spreadsheet (`aora-house-waitlist-YYYY-MM-DD.csv`).

---

## 6. ADMIN-CONFIGURABLE SETTINGS & OPERATIONAL BOUNDARIES

### 6.1 Global Settings Dictionary (`/admin/settings`)

The Aora House operational team can configure every setting below directly through the Admin UI. No code changes or server restarts are required.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  ADMIN CONFIGURABLE SETTINGS DIRECTORY                                                 │
├──────────────────────────┬─────────────────────────────────────────────────────────────┤
│  1. Contact & Location   │  Email, Phone, Physical Address, Opening Hours, Map Links    │
│  2. Booking Rules        │  Cancellation Window, Late Fee %, Waitlist Expiration,       │
│                          │  Default Class Capacity, Liability Waiver Gate Toggle        │
│  3. Social & Messaging   │  Instagram URL, WhatsApp Concierge Number, Raire App Link   │
│  4. Payments & Commerce  │  Payment Provider (Paystack), Currency (NGN), VAT Rate (%)   │
│  5. Operations & Alerts  │  Admin Notification Email, Reminder Timing, SMS Alert Toggle│
└──────────────────────────┴─────────────────────────────────────────────────────────────┘
```

#### Detailed Key Map:
1. **Contact & Location**:
   - `contact_email`: Public contact address shown on site and footer.
   - `contact_phone`: General telephone and WhatsApp enquiry number.
   - `location_address`: Physical address (Default: *14 Adetokunbo Ademola Street, Victoria Island, Lagos*).
   - `open_today_text`: Header badge (e.g., *Open Today · 6:30 AM — 9:00 PM*).
   - `opening_hours_weekday`: Weekday operating schedule.
   - `opening_hours_weekend`: Weekend operating schedule.
   - `location_map_url`: Direct Google Maps directions deep-link.
2. **Booking Rules**:
   - `cancellation_window_hours`: Hours before class start where cancellation is penalty-free (Default: 360 / 15 days configurable).
   - `late_cancel_fee_pct`: Percentage charged if cancelled inside penalty window.
   - `walkin_cutoff_mins`: Minutes before class start when walk-in registration closes.
   - `waitlist_auto_promote`: Boolean toggle to enable/disable automated standby promotion.
   - `waitlist_expiration_hours`: Window before an unconfirmed waitlist claim expires.
   - `max_class_capacity`: House default studio mat/reformer limit (Default: `14`).
   - `waiver_required`: Boolean toggle gating class bookings behind signed liability waivers.
   - `waiver_current_version`: Version ID string (e.g., `2026-09`).
3. **Social & Links**:
   - `instagram_url`: Aora House Instagram profile link.
   - `whatsapp_number`: Target WhatsApp concierge number (in international format without spaces).
   - `raire_app_url`: Boutique fashion partner link.
4. **Payments & VAT**:
   - `payment_provider`: Active processor gateway (`paystack`).
   - `currency_code`: Currency standard (`NGN`).
   - `vat_rate_pct`: Applicable statutory consumption tax / VAT (Default: `7.5%`).
5. **Operational Notifications**:
   - `notify_booking_confirm`: Toggle confirmation emails on booking.
   - `notify_reminder_hrs`: Hours prior to session when automated reminders fire.
   - `notify_admin_email`: House operations inbox receiving booking and cancellation alerts.

---

### 6.2 Intentional Phase 1 Operational Boundaries

To ensure smooth client operations, staff should be aware of the following deliberate boundaries active in the Phase 1 handover:

1. **Class Passes vs. Recurring Subscriptions**:
   - **Phase 1 (Active)**: Studio access is powered by single drop-ins and multi-class packs (1, 5, and 10 passes) with fixed day validity windows.
   - **Phase 2 (Slated)**: Automated monthly and annual recurring card tokenization memberships. The member portal contains a branded teaser card informing members that founding membership tiers are rolling out in Phase 2.
2. **Vendor & Instructor Payout Settlement**:
   - **Phase 1 (Active)**: Centralized payout ledger (`/finance/payouts`) where staff calculate commissions/payables and record payments via **`Mark Paid`** after manual bank transfer.
   - **Phase 2 (Slated)**: Direct automated bank disbursement via Paystack Transfers API.
3. **Third-Party Delivery (Glovo)**:
   - **Phase 1 (Active)**: In-house takeout orders placed via `/cafe` dispatch directly to the Kitchen KDS in real time. The backend contains a fully modeled Glovo webhook receiver (`/api/webhooks/glovo/orders`) with cryptographic bearer token verification ready for activation once Glovo delivers store API credentials.
4. **Digital Liability Waiver Auditing**:
   - Waivers are signed electronically with forensic IP, user agent, and timestamp capture compliant with the Nigerian Arbitration and Mediation Act 2023. Super Admins can export any member's signed record as a standalone HTML affidavit at any time from `/admin/waivers`.

---

### 6.3 Diagnostic Endpoints & Emergency Server Runbook

#### Server Diagnostic Endpoints
- **Public API Health Check**: `GET https://stage.aorahouse.com/api/health`
  - Returns `{"status":"healthy","server":"running","dbStatus":"Live","uptime":"...","memory":{...}}`.
- **Developer Error Logs**: Accessible to authenticated super admins at `https://stage.aorahouse.com/developer/logs`. Captures all runtime 5xx responses, unhandled promise rejections, and mailer errors.

#### Server Restart Procedure (Namecheap Passenger)
If server configurations or `.env` variables are updated:
```bash
ssh aorahouse
touch /home/aoradmge/aorahouse/tmp/restart.txt
rm -rf /home/aoradmge/lscache/*
```
Passenger automatically cycles worker threads without downtime.

---
*Manual compiled and verified from codebase inspection.*
