const router = require('express').Router();
const notes = require('../controllers/notesController');
const { authenticate } = require('../middleware/auth');

// Every notes endpoint requires a valid JWT.
router.use(authenticate);

router.route('/').get(notes.list).post(notes.create);
router.route('/:id').get(notes.getOne).put(notes.update).patch(notes.update).delete(notes.remove);

module.exports = router;
