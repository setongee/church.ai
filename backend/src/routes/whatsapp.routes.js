import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { requireRole } from '../middlewares/auth.js';
import * as c from '../controllers/whatsapp.controller.js';

const router = Router();

router.get('/status', c.status);
router.get('/groups', h(c.groups));
router.post('/send', h(c.send));
// Linking or unlinking the number is for service managers (and admins).
router.post('/connect', requireRole('manager'), h(c.connect));
router.post('/logout', requireRole('manager'), h(c.logout));

export default router;
