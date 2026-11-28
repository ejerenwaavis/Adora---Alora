const express = require('express');
const router  = express.Router();
const { requireAuth, requireRole } = require('../middleware/auth');

const User = require('../models/User');
const Booking = require('../models/Booking');
const CafeReservation = require('../models/CafeReservation');
const EventBooking = require('../models/EventBooking');
const VenueEnquiry = require('../models/VenueEnquiry');
const ActivityLog = require('../models/ActivityLog');
const Order = require('../models/Order');
const ClassSession = require('../models/ClassSession');
const NameChangeRequest = require('../models/NameChangeRequest');
const logActivity = require('../utils/activityLogger');
const fs = require('fs');
const path = require('path');

// All admin routes require admin role
router.use(requireAuth);
router.use(requireRole('admin'));

// Live Executive House Metrics with Period Filtering
router.get('/metrics', async (req, res) => {
  try {
    const period = req.query.period || 'all'; // 'today' | 'week' | 'all'
    const now = new Date();
    
    let dateFilter = {};
    if (period === 'today') {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date();
      endOfDay.setHours(23, 59, 59, 999);
      dateFilter = { $gte: startOfDay, $lte: endOfDay };
    } else if (period === 'week') {
      const startOfWeek = new Date();
      startOfWeek.setDate(startOfWeek.getDate() - 7);
      startOfWeek.setHours(0, 0, 0, 0);
      dateFilter = { $gte: startOfWeek };
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const bookingQuery = { status: { $ne: 'cancelled' } };
    const eventQuery = { status: 'confirmed' };
    const cafeQuery = { status: { $ne: 'cancelled' } };
    const orderQuery = {};
    const enquiryQuery = {};
    const userQuery = { role: { $in: ['member', 'user'] } };

    if (period !== 'all') {
      bookingQuery.createdAt = dateFilter;
      eventQuery.createdAt = dateFilter;
      cafeQuery.createdAt = dateFilter;
      orderQuery.createdAt = dateFilter;
      enquiryQuery.createdAt = dateFilter;
      userQuery.createdAt = dateFilter;
    }

    const [
      totalMembers,
      allTimeMembers,
      activeStaff,
      classBookings,
      classCheckIns,
      eventCheckIns,
      cafeReservations,
      eventBookings,
      venueEnquiries,
      takeoutOrdersCount,
      todayLogsCount,
      pendingTakeoutOrders,
      unreadEnquiries,
      failedPayments,
      upcomingClasses
    ] = await Promise.all([
      User.countDocuments(userQuery).catch(() => 0),
      User.countDocuments({ role: { $in: ['member', 'user'] } }).catch(() => 0),
      User.countDocuments({ role: { $in: ['admin', 'clerk', 'instructor', 'content_editor'] } }).catch(() => 0),
      Booking.countDocuments(bookingQuery).catch(() => 0),
      Booking.countDocuments({ checkedInAt: period === 'all' ? { $exists: true } : dateFilter }).catch(() => 0),
      EventBooking.countDocuments({ checkedInAt: period === 'all' ? { $exists: true } : dateFilter }).catch(() => 0),
      CafeReservation.countDocuments(cafeQuery).catch(() => 0),
      EventBooking.countDocuments(eventQuery).catch(() => 0),
      VenueEnquiry.countDocuments(enquiryQuery).catch(() => 0),
      Order.countDocuments(orderQuery).catch(() => 0),
      ActivityLog.countDocuments({ createdAt: { $gte: startOfDay } }).catch(() => 0),
      // Urgent Operational Highlights (always live count)
      Order.countDocuments({ status: { $in: ['PENDING', 'ACCEPTED', 'PREPARING'] } }).catch(() => 0),
      VenueEnquiry.countDocuments({ status: { $in: ['new', 'awaiting_reply'] } }).catch(() => 0),
      Order.countDocuments({ paymentStatus: 'FAILED' }).catch(() => 0),
      ClassSession.countDocuments({ startTime: { $gte: now }, isCancelled: { $ne: true } }).catch(() => 0)
    ]);

    res.json({
      period,
      totalMembers,
      allTimeMembers,
      activeStaff,
      classBookings,
      todayCheckIns: classCheckIns + eventCheckIns,
      cafeReservations,
      eventBookings,
      venueEnquiries,
      takeoutOrdersCount,
      todayLogsCount,
      // Operational Highlights
      highlights: {
        pendingTakeoutOrders,
        unreadEnquiries,
        failedPayments,
        upcomingClasses
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/dashboard', (req, res) => res.json({ status: 'active' }));

// Activity Logs endpoint (Restricted to 'admin' by default on this router)
router.get('/logs', async (req, res) => {
  try {
    const { category, limit = 50 } = req.query;
    const filter = {};
    if (category) {
      filter.category = new RegExp(`^${category.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }

    const logs = await ActivityLog.find(filter)
      .populate('user', 'firstName lastName email role')
      .populate('performedBy', 'firstName lastName email role')
      .sort({ createdAt: -1 })
      .limit(Number(limit));
    
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch activity logs' });
  }
});

// 1. Members Detail List
router.get('/members-details', async (req, res) => {
  try {
    const members = await User.find({ role: { $in: ['member', 'user'] } })
      .select('-passwordHash')
      .sort({ createdAt: -1 });
    res.json(members);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Movement / Class Bookings Detail List
router.get('/movement-details', async (req, res) => {
  try {
    const bookings = await Booking.find()
      .populate('user', 'firstName lastName email credits')
      .populate({ path: 'classSession', populate: { path: 'classType' } })
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Café Traffic Detail List
router.get('/cafe-details', async (req, res) => {
  try {
    const reservations = await CafeReservation.find()
      .sort({ date: -1, createdAt: -1 })
      .limit(100);
    res.json(reservations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Events Detail List
router.get('/events-details', async (req, res) => {
  try {
    const eventBookings = await EventBooking.find()
      .populate('event', 'title startDate location')
      .populate('user', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(eventBookings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Venue Leads Detail List
router.get('/venues-details', async (req, res) => {
  try {
    const venueEnquiries = await VenueEnquiry.find()
      .sort({ createdAt: -1 })
      .limit(100);
    res.json(venueEnquiries);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Check-ins Detail List (All check-ins recorded)
router.get('/checkins-details', async (req, res) => {
  try {
    const [classCheckins, eventCheckins, logs] = await Promise.all([
      Booking.find({ checkedInAt: { $exists: true, $ne: null } })
        .populate('user', 'firstName lastName email')
        .populate({ path: 'classSession', populate: { path: 'classType' } })
        .populate('checkedInBy', 'firstName lastName')
        .sort({ checkedInAt: -1 })
        .limit(50),
      EventBooking.find({ checkedInAt: { $exists: true, $ne: null } })
        .populate('event', 'title')
        .populate('user', 'firstName lastName email')
        .sort({ checkedInAt: -1 })
        .limit(50),
      ActivityLog.find({ action: { $regex: /checkin/i } })
        .populate('user', 'firstName lastName role')
        .sort({ createdAt: -1 })
        .limit(50)
    ]);
    res.json({ classCheckins, eventCheckins, logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const bcrypt = require('bcryptjs');

// ── User & Staff Management Endpoints ──

// 1. List & Filter Users
router.get('/users', async (req, res) => {
  try {
    const { search, role, status } = req.query;
    const filter = {};

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [
        { firstName: regex },
        { lastName: regex },
        { email: regex },
        { phone: regex }
      ];
    }

    if (role && role !== 'all') {
      if (role === 'staff') {
        filter.role = { $in: ['admin', 'clerk', 'content_editor', 'instructor', 'finance'] };
      } else if (role === 'members') {
        filter.role = { $in: ['member', 'user'] };
      } else {
        filter.role = role;
      }
    }

    if (status && status !== 'all') {
      if (status === 'active') filter.isActive = true;
      else if (status === 'inactive') filter.isActive = false;
      else if (status === 'unverified') filter.isEmailVerified = false;
    }

    const users = await User.find(filter)
      .select('-passwordHash -twoFactorSecret')
      .sort({ createdAt: -1 });

    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Provision New Staff or User Account
router.post('/users/provision', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, role, password } = req.body;

    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ error: 'First name, last name, email, and password are required.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: 'A user account with this email address already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userRole = role || 'member';

    const newUser = await User.create({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: normalizedEmail,
      phone: phone ? phone.trim() : undefined,
      role: userRole,
      passwordHash,
      isActive: true,
      isEmailVerified: true
    });

    if (userRole === 'instructor') {
      const Instructor = require('../models/Instructor');
      // Create corresponding public instructor profile
      await Instructor.create({
        userId: newUser._id,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        isActive: true,
        bio: 'New instructor profile',
      });
    }

    await logActivity.entry({
      user: req.user._id,
      action: 'staff_provisioned',
      category: 'USERS',
      itemAffected: `${newUser.firstName} ${newUser.lastName} (${userRole.toUpperCase()})`,
      entityModel: 'User',
      entityId: newUser._id,
      description: `Provisioned ${userRole.toUpperCase()} account for ${newUser.firstName} ${newUser.lastName} (${newUser.email})`
    });

    res.status(201).json({
      message: `Successfully provisioned ${userRole} account for ${newUser.firstName} ${newUser.lastName}.`,
      user: newUser
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Edit User Profile & Role
router.put('/users/:id', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, role, membershipStatus, classCredits, isActive, isEmailVerified } = req.body;
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    // Validate email if changed
    if (email && email.toLowerCase().trim() !== targetUser.email) {
      const normalizedEmail = email.toLowerCase().trim();
      const existing = await User.findOne({ email: normalizedEmail });
      if (existing) return res.status(409).json({ error: 'Email address already in use.' });
      targetUser.email = normalizedEmail;
    }

    if (firstName) targetUser.firstName = firstName.trim();
    if (lastName) targetUser.lastName = lastName.trim();
    if (phone !== undefined) targetUser.phone = phone.trim();
    if (role) targetUser.role = role;
    if (membershipStatus) targetUser.membershipStatus = membershipStatus;
    if (isActive !== undefined) targetUser.isActive = Boolean(isActive);
    if (isEmailVerified !== undefined) targetUser.isEmailVerified = Boolean(isEmailVerified);
    if (classCredits !== undefined && !isNaN(Number(classCredits))) {
      targetUser.classCredits = Math.max(0, Number(classCredits));
    }

    await targetUser.save();

    if (role === 'instructor') {
      const Instructor = require('../models/Instructor');
      const existingInst = await Instructor.findOne({ userId: targetUser._id });
      if (!existingInst) {
        await Instructor.create({
          userId: targetUser._id,
          firstName: targetUser.firstName,
          lastName: targetUser.lastName,
          isActive: true,
          bio: 'New instructor profile',
        });
      }
    }

    await logActivity.entry({
      user: req.user._id,
      action: 'user_updated',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${targetUser.role})`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `Updated profile & role for ${targetUser.firstName} ${targetUser.lastName} (Role: ${targetUser.role})`
    });

    res.json({ message: 'User updated successfully.', user: targetUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Admin Direct Password Reset
router.post('/users/:id/reset-password', async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    targetUser.passwordHash = await bcrypt.hash(password, 12);
    await targetUser.save();

    await logActivity.entry({
      user: req.user._id,
      action: 'password_reset_admin',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${targetUser.email})`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `Directly reset password for ${targetUser.firstName} ${targetUser.lastName} (${targetUser.email})`
    });

    res.json({ message: `Password for ${targetUser.firstName} ${targetUser.lastName} has been successfully reset.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Toggle Active Status
router.patch('/users/:id/toggle-status', async (req, res) => {
  try {
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    if (String(targetUser._id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot deactivate your own administrative account.' });
    }

    targetUser.isActive = !targetUser.isActive;
    await targetUser.save();

    await logActivity.entry({
      user: req.user._id,
      action: targetUser.isActive ? 'user_reactivated' : 'user_deactivated',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${targetUser.isActive ? 'Active' : 'Inactive'})`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `${targetUser.isActive ? 'Reactivated' : 'Deactivated'} account for ${targetUser.firstName} ${targetUser.lastName}`
    });

    res.json({
      message: `Account has been ${targetUser.isActive ? 'activated' : 'deactivated'}.`,
      isActive: targetUser.isActive
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Toggle Email Verification Status
router.patch('/users/:id/toggle-verify', async (req, res) => {
  try {
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    targetUser.isEmailVerified = !targetUser.isEmailVerified;
    await targetUser.save();

    await logActivity.entry({
      user: req.user._id,
      action: 'email_verification_toggle',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${targetUser.isEmailVerified ? 'Verified' : 'Unverified'})`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `Marked email as ${targetUser.isEmailVerified ? 'Verified' : 'Unverified'} for ${targetUser.firstName} ${targetUser.lastName}`
    });

    res.json({
      message: `Email status updated to ${targetUser.isEmailVerified ? 'Verified' : 'Unverified'}.`,
      isEmailVerified: targetUser.isEmailVerified
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Adjust Class Credits
router.post('/users/:id/adjust-credits', async (req, res) => {
  try {
    const { amount, reason } = req.body;
    const delta = Number(amount);
    if (isNaN(delta) || delta === 0) {
      return res.status(400).json({ error: 'A valid non-zero credit adjustment amount is required.' });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const prevCredits = targetUser.classCredits || 0;
    targetUser.classCredits = Math.max(0, prevCredits + delta);
    await targetUser.save();

    await logActivity.entry({
      user: req.user._id,
      action: 'credits_adjusted_admin',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${delta > 0 ? `+${delta}` : delta} credits)`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `Adjusted credits for ${targetUser.firstName} ${targetUser.lastName}: ${delta > 0 ? `+${delta}` : delta} (New Balance: ${targetUser.classCredits})${reason ? ` · Reason: ${reason}` : ''}`
    });

    res.json({
      message: `Adjusted credits for ${targetUser.firstName} ${targetUser.lastName}. New balance: ${targetUser.classCredits}`,
      classCredits: targetUser.classCredits
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Delete User (Safe deletion check)
router.delete('/users/:id', async (req, res) => {
  try {
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    if (String(targetUser._id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot delete your own administrative account.' });
    }

    await User.findByIdAndDelete(req.params.id);

    await logActivity.entry({
      user: req.user._id,
      action: 'user_deleted',
      category: 'USERS',
      itemAffected: `${targetUser.firstName} ${targetUser.lastName} (${targetUser.email})`,
      entityModel: 'User',
      entityId: targetUser._id,
      description: `Permanently deleted user account for ${targetUser.firstName} ${targetUser.lastName} (${targetUser.email})`
    });

    res.json({ message: `User ${targetUser.firstName} ${targetUser.lastName} has been deleted.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 9. Waiting List Management ──────────────────────────────────────────
const Waitlist = require('../models/Waitlist');

// List waitlist entries
router.get('/waitlist', async (req, res) => {
  try {
    const { search, perkStatus, page = 1, limit = 50 } = req.query;
    const query = {};

    if (search && search.trim()) {
      query.email = { $regex: search.trim(), $options: 'i' };
    }

    if (perkStatus && ['pending', 'perk_granted', 'contacted'].includes(perkStatus)) {
      query.perkStatus = perkStatus;
    }

    const total = await Waitlist.countDocuments(query);
    const entries = await Waitlist.find(query)
      .sort({ joinedAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    const counts = {
      all: await Waitlist.countDocuments(),
      pending: await Waitlist.countDocuments({ perkStatus: 'pending' }),
      perk_granted: await Waitlist.countDocuments({ perkStatus: 'perk_granted' }),
      contacted: await Waitlist.countDocuments({ perkStatus: 'contacted' }),
    };

    res.json({
      entries,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
      counts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update perk status & notes
router.patch('/waitlist/:id', async (req, res) => {
  try {
    const { perkStatus, perkNotes } = req.body;
    const updates = {};
    if (perkStatus && ['pending', 'perk_granted', 'contacted'].includes(perkStatus)) {
      updates.perkStatus = perkStatus;
    }
    if (typeof perkNotes === 'string') {
      updates.perkNotes = perkNotes.trim();
    }

    const updated = await Waitlist.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!updated) return res.status(404).json({ error: 'Waitlist entry not found.' });

    await logActivity.entry({
      user: req.user._id,
      action: 'waitlist_updated',
      category: 'WAITLIST',
      itemAffected: `${updated.email} (${updated.perkStatus})`,
      entityModel: 'Waitlist',
      entityId: updated._id,
      description: `Updated waitlist status for ${updated.email} to ${updated.perkStatus}`
    });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete entry
router.delete('/waitlist/:id', async (req, res) => {
  try {
    const entry = await Waitlist.findByIdAndDelete(req.params.id);
    if (!entry) return res.status(404).json({ error: 'Waitlist entry not found.' });

    await logActivity.entry({
      user: req.user._id,
      action: 'waitlist_deleted',
      category: 'WAITLIST',
      itemAffected: entry.email,
      entityModel: 'Waitlist',
      entityId: entry._id,
      description: `Removed ${entry.email} from the waiting list`
    });

    res.json({ message: 'Entry removed successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Manually add entry
router.post('/waitlist', async (req, res) => {
  try {
    const { email, perkStatus, perkNotes } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await Waitlist.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(400).json({ error: 'Email already exists in waiting list.' });
    }

    const entry = await Waitlist.create({
      email: cleanEmail,
      perkStatus: perkStatus || 'pending',
      perkNotes: perkNotes || '',
      source: 'admin_manual',
      joinedAt: new Date()
    });

    await logActivity.entry({
      user: req.user._id,
      action: 'waitlist_manual_add',
      category: 'WAITLIST',
      itemAffected: cleanEmail,
      entityModel: 'Waitlist',
      entityId: entry._id,
      description: `Manually added ${cleanEmail} to waitlist`
    });

    res.status(201).json(entry);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Export waitlist as CSV
router.get('/waitlist-export', async (req, res) => {
  try {
    const entries = await Waitlist.find().sort({ joinedAt: -1 });
    const rows = [
      ['Email', 'Joined Date', 'Perk Status', 'Perk Notes', 'Source', 'IP Address'],
      ...entries.map(e => [
        `"${e.email}"`,
        `"${new Date(e.joinedAt).toISOString()}"`,
        `"${e.perkStatus}"`,
        `"${(e.perkNotes || '').replace(/"/g, '""')}"`,
        `"${e.source || ''}"`,
        `"${e.ipAddress || ''}"`
      ])
    ];

    const csvContent = rows.map(r => r.join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="aora-house-waitlist-${new Date().toISOString().split('T')[0]}.csv"`);
    res.status(200).send(csvContent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── NAME CHANGE REQUEST GOVERNANCE (ID UPLOAD + SUPER ADMIN APPROVAL) ────────

// List name change requests (defaults to pending first)
router.get('/name-change-requests', async (req, res) => {
  try {
    const statusFilter = req.query.status;
    const query = statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)
      ? { status: statusFilter }
      : {};

    const [allRequests, pendingCount] = await Promise.all([
      NameChangeRequest.find(query)
        .populate('userId', 'firstName lastName email phone avatar role')
        .populate('reviewedBy', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .lean(),
      NameChangeRequest.countDocuments({ status: 'pending' })
    ]);

    // Default sort: 'pending' first, then newest first
    const statusPriority = { pending: 0, approved: 1, rejected: 2 };
    const requests = allRequests
      .map(({ documentPath, ...rest }) => ({
        ...rest,
        hasDocument: Boolean(documentPath)
      }))
      .sort((a, b) => {
        const pa = statusPriority[a.status] ?? 3;
        const pb = statusPriority[b.status] ?? 3;
        if (pa !== pb) return pa - pb;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

    res.json({
      requests,
      pendingCount
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stream uploaded Government ID document securely to authenticated admin
router.get('/name-change-requests/:id/document', async (req, res) => {
  try {
    const requestDoc = await NameChangeRequest.findById(req.params.id);
    if (!requestDoc || !requestDoc.documentPath) {
      return res.status(404).json({ error: 'Name change request or ID document not found.' });
    }

    const resolvedPath = path.resolve(requestDoc.documentPath);
    const allowedDir = path.resolve(path.join(__dirname, '..', 'private_uploads', 'id_documents'));
    if (!resolvedPath.startsWith(allowedDir)) {
      return res.status(403).json({ error: 'Access to requested file path is forbidden.' });
    }

    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'ID document file is missing from server storage.' });
    }

    const safeFilename = (requestDoc.documentOriginalName || path.basename(resolvedPath)).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', requestDoc.documentMimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.sendFile(resolvedPath);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Approve name change request
router.post('/name-change-requests/:id/approve', async (req, res) => {
  try {
    const requestDoc = await NameChangeRequest.findById(req.params.id);
    if (!requestDoc) {
      return res.status(404).json({ error: 'Name change request not found.' });
    }
    if (requestDoc.status !== 'pending') {
      return res.status(400).json({ error: `This request has already been ${requestDoc.status}.` });
    }

    const updatedUser = await User.findByIdAndUpdate(
      requestDoc.userId,
      {
        firstName: requestDoc.requestedFirstName,
        lastName: requestDoc.requestedLastName
      },
      { new: true, runValidators: true }
    );
    if (!updatedUser) {
      return res.status(404).json({ error: 'Associated member account no longer exists.' });
    }

    requestDoc.status = 'approved';
    requestDoc.reviewedBy = req.user._id;
    requestDoc.reviewedAt = new Date();
    requestDoc.reviewNote = typeof req.body.reviewNote === 'string' ? req.body.reviewNote.trim() : '';
    await requestDoc.save();

    await logActivity({
      req,
      action: 'name_change_approved',
      category: 'USERS',
      itemAffected: `${requestDoc.currentFirstName} ${requestDoc.currentLastName} → ${requestDoc.requestedFirstName} ${requestDoc.requestedLastName}`,
      entityModel: 'NameChangeRequest',
      entityId: requestDoc._id,
      details: `Approved legal name change for ${updatedUser.email}: "${requestDoc.currentFirstName} ${requestDoc.currentLastName}" → "${requestDoc.requestedFirstName} ${requestDoc.requestedLastName}"`
    });

    const populated = await NameChangeRequest.findById(requestDoc._id)
      .populate('userId', 'firstName lastName email phone avatar role')
      .populate('reviewedBy', 'firstName lastName email')
      .select('-documentPath');

    res.json({
      message: `Approved name change to ${updatedUser.firstName} ${updatedUser.lastName}.`,
      request: populated,
      user: updatedUser
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reject name change request
router.post('/name-change-requests/:id/reject', async (req, res) => {
  try {
    const requestDoc = await NameChangeRequest.findById(req.params.id).populate('userId', 'email firstName lastName');
    if (!requestDoc) {
      return res.status(404).json({ error: 'Name change request not found.' });
    }
    if (requestDoc.status !== 'pending') {
      return res.status(400).json({ error: `This request has already been ${requestDoc.status}.` });
    }

    requestDoc.status = 'rejected';
    requestDoc.reviewedBy = req.user._id;
    requestDoc.reviewedAt = new Date();
    requestDoc.reviewNote = typeof req.body.reviewNote === 'string' ? req.body.reviewNote.trim() : '';
    await requestDoc.save();

    await logActivity({
      req,
      action: 'name_change_rejected',
      category: 'USERS',
      itemAffected: `${requestDoc.currentFirstName} ${requestDoc.currentLastName} (Requested: ${requestDoc.requestedFirstName} ${requestDoc.requestedLastName})`,
      entityModel: 'NameChangeRequest',
      entityId: requestDoc._id,
      details: `Rejected legal name change request for ${requestDoc.userId?.email || requestDoc.userId}${requestDoc.reviewNote ? ` — Note: ${requestDoc.reviewNote}` : ''}`
    });

    const populated = await NameChangeRequest.findById(requestDoc._id)
      .populate('userId', 'firstName lastName email phone avatar role')
      .populate('reviewedBy', 'firstName lastName email')
      .select('-documentPath');

    res.json({
      message: 'Name change request rejected.',
      request: populated
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;


