require('dotenv').config(); 
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { authenticateToken, isAdmin } = require('./authMiddleware');

const User = require('./models/User');
const Book = require('./models/Book');
const Borrow = require('./models/Borrow');
const Return = require('./models/Return');

const app = express();
app.use(express.json());

const YOUR_JWT_SECRET = process.env.JWT_SECRET;
const FINE_PER_DAY = 1; 

const DB_URL = process.env.DATABASE_URL;
mongoose.connect(DB_URL)
  .then(() => console.log('Connected to MongoDB...'))
  .catch(err => console.error('Could not connect to MongoDB.', err));

app.post('/auth/register', async (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password) {
    return res.status(400).send('Username and password are required.');
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const user = new User({
    username: username,
    password: hashedPassword,
    role: role || 'member' 
  });

  try {
    await user.save();
    res.status(201).send('User registered successfully.');
  } catch (error) {
    res.status(400).send('Error registering user. Username may already exist.');
  }
});

app.post('/auth/login', async (req, res) => {
  const { username, password } = req.body;

  const user = await User.findOne({ username: username });
  if (!user) {
    return res.status(400).send('Invalid username or password.');
  }

  const validPassword = await bcrypt.compare(password, user.password);
  if (!validPassword) {
    return res.status(400).send('Invalid username or password.');
  }

  const tokenPayload = { id: user._id, username: user.username, role: user.role };
  const token = jwt.sign(tokenPayload, YOUR_JWT_SECRET, { expiresIn: '1h' });

  res.json({ token: token });
});

app.get('/books', authenticateToken, async (req, res) => {
  try {
    const availableBooks = await Book.find({ isAvailable: true });
    res.json(availableBooks);
  } catch (error) {
    res.status(500).send('Error fetching books.');
  }
});

app.get('/users', [authenticateToken, isAdmin], async (req, res) => {
  try {
    const users = await User.find().select('-password');
    res.json(users);
  } catch (error) {
    res.status(500).send('Error fetching users.');
  }
});

app.post('/books', [authenticateToken, isAdmin], async (req, res) => {
  const { title, author, isbn } = req.body;
  if (!title || !author || !isbn) {
    return res.status(400).send('Title, author, and ISBN are required.');
  }

  const book = new Book({
    title: title,
    author: author,
    isbn: isbn
  });

  try {
    await book.save();
    res.status(201).json(book);
  } catch (error) {
    res.status(400).send('Error creating book. ISBN may already exist.');
  }
});

app.post('/library/borrow/:bookId', authenticateToken, async (req, res) => {
  const bookId = req.params.bookId;
  const userId = req.user.id;

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const book = await Book.findById(bookId).session(session);
    if (!book) {
      throw new Error('Book not found.');
    }
    if (!book.isAvailable) {
      throw new Error('Book is not available.');
    }

    const dueDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); 
    book.isAvailable = false;
    book.borrower = userId;
    book.dueDate = dueDate;
    await book.save({ session });

    const borrow = new Borrow({
      user: userId,
      book: bookId,
      dueDate: dueDate
    });
    await borrow.save({ session });

    await session.commitTransaction();
    res.status(200).json({ message: 'Book borrowed successfully.', dueDate: dueDate });
  } catch (error) {
    await session.abortTransaction();
    res.status(400).send(error.message);
  } finally {
    session.endSession();
  }
});

app.post('/library/return/:bookId', authenticateToken, async (req, res) => {
  const bookId = req.params.bookId;
  const userId = req.user.id;

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const borrowRecord = await Borrow.findOne({
      book: bookId,
      user: userId,
      isReturned: false
    }).session(session);

    if (!borrowRecord) {
      throw new Error('No active borrow record found for this book and user.');
    }

    const book = await Book.findById(bookId).session(session);
    book.isAvailable = true;
    book.borrower = null;
    book.dueDate = null;
    await book.save({ session });

    borrowRecord.isReturned = true;
    await borrowRecord.save({ session });

    let fine = 0;
    const today = new Date();
    if (today > borrowRecord.dueDate) {
      const diffTime = Math.abs(today - borrowRecord.dueDate);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      fine = diffDays * FINE_PER_DAY;
      
      await User.findByIdAndUpdate(userId, { $inc: { fine: fine } }).session(session);
    }

    const returnRecord = new Return({
      borrowRecord: borrowRecord._id,
      user: userId,
      book: bookId,
      finePaid: 0 
    });
    await returnRecord.save({ session });

    await session.commitTransaction();
    res.status(200).json({ message: 'Book returned successfully.', fineIncurred: fine });
  } catch (error) {
    await session.abortTransaction();
    res.status(400).send(error.message);
  } finally {
    session.endSession();
  }
});

app.put('/books/:id', [authenticateToken, isAdmin], async (req, res) => {
  try {
    const updatedBook = await Book.findByIdAndUpdate(
      req.params.id,
      req.body, 
      { new: true, runValidators: true } 
    );
    if (!updatedBook) {
      return res.status(404).send('Book not found.');
    }
    res.json(updatedBook);
  } catch (error) {
    res.status(400).send('Error updating book.');
  }
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});