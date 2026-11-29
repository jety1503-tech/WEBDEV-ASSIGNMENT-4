/** Example protected resources: any logged-in user may call these. */
const router = require('express').Router();
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

router.get('/profile', (req, res) => {
  res.json({ success: true, message: `Welcome, ${req.user.username}! This is a protected route.`, user: req.user });
});

router.get('/dashboard', (req, res) => {
  res.json({
    success: true,
    message: 'Protected dashboard data',
    role: req.user.role,
    permissions:
      req.user.role === 'admin'
        ? ['manage-users', 'view-stats', 'manage-notes', 'chat', 'announce']
        : ['manage-own-notes', 'chat'],
  });
});

module.exports = router;
