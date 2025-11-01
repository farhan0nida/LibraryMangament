const mongoose = require('mongoose');
const ReturnSchema = new mongoose.Schema({
  borrowRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'Borrow', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  book: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
  returnDate: { type: Date, default: Date.now },
  finePaid: { type: Number, default: 0 }
});
module.exports = mongoose.model('Return', ReturnSchema);