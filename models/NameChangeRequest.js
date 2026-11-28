const mongoose = require('mongoose');

const nameChangeRequestSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  currentFirstName: {
    type: String,
    required: true,
    trim: true
  },
  currentLastName: {
    type: String,
    required: true,
    trim: true
  },
  requestedFirstName: {
    type: String,
    required: true,
    trim: true
  },
  requestedLastName: {
    type: String,
    required: true,
    trim: true
  },
  reason: {
    type: String,
    default: '',
    trim: true
  },
  documentPath: {
    type: String,
    required: true
  },
  documentMimeType: {
    type: String,
    required: true
  },
  documentOriginalName: {
    type: String,
    default: ''
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  reviewNote: {
    type: String,
    default: '',
    trim: true
  }
}, { timestamps: true });

module.exports = mongoose.model('NameChangeRequest', nameChangeRequestSchema);
