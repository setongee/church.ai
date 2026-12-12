import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { requireRole } from '../middlewares/auth.js';
import * as c from '../controllers/churchBot.controller.js';
import { PUSH_DIR } from '../services/churchPush.service.js';

// The church bot's settings, services and events, birthdays, invitations and pushed messages: service managers and admins.
const router = Router();
router.use(requireRole('manager'));

// Attachments for a pushed message: kept on disk until it has been sent (a scheduled one waits for its time).
fs.mkdirSync(PUSH_DIR, { recursive: true });
const attach = multer({
  storage: multer.diskStorage({
    destination: PUSH_DIR,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).slice(0, 10)}`),
  }),
  limits: { fileSize: 64 * 1024 * 1024, files: 6 },
});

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
router.get('/groups/:groupId/members', h(c.groupMembers));
router.get('/notes', h(c.listNotes));
router.post('/notes', h(c.createNote));
router.patch('/notes/:id', h(c.updateNote));
router.delete('/notes/:id', h(c.deleteNote));
router.get('/messages', h(c.listMessages));
router.post('/messages', attach.array('files', 6), h(c.pushMessage));
router.delete('/messages/:id', h(c.removeMessage));
router.get('/invites', h(c.listInvites));
router.delete('/invites/:id', h(c.cancelInvite));

export default router;
