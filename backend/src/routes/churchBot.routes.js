import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { requireRole } from '../middlewares/auth.js';
import * as c from '../controllers/churchBot.controller.js';

// The church bot's settings, events and members' birthdays: service managers and admins.
const router = Router();
router.use(requireRole('manager'));

router.get('/settings', h(c.getSettings));
router.put('/settings', h(c.updateSettings));
router.get('/events', h(c.listEvents));
router.post('/events', h(c.createEvent));
router.patch('/events/:id', h(c.updateEvent));
router.delete('/events/:id', h(c.deleteEvent));
router.get('/members', h(c.listMembers));
router.post('/members', h(c.createMember));
router.patch('/members/:id', h(c.updateMember));
router.delete('/members/:id', h(c.deleteMember));
router.post('/ask', h(c.ask));

export default router;
