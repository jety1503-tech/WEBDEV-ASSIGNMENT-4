const router = require('express').Router();
const admin = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');

// RBAC: authenticated AND role === "admin".
router.use(authenticate, authorize('admin'));

router.get('/users', admin.listUsers);
router.patch('/users/:id/role', admin.changeRole);
router.delete('/users/:id', admin.deleteUser);
router.get('/stats', admin.getStats);

module.exports = router;
