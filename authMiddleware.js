const jwt = require('jsonwebtoken');
const YOUR_JWT_SECRET = 'your-secret-key'; 

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; 

  if (!token) {
    return res.status(401).send('Access denied. No token provided.');
  }

  try {
    const payload = jwt.verify(token, YOUR_JWT_SECRET);
    req.user = payload; 
    next();
  } catch (ex) {
    res.status(400).send('Invalid token.');
  }
};

const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).send('Forbidden: This resource requires admin access.');
  }
  next();
};

module.exports = { authenticateToken, isAdmin };