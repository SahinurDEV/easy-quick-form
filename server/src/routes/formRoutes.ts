import { Router } from 'express';
import {
  createForm,
  deleteForm,
  deleteForms,
  getAllForms,
  getForm,
  updateForm,
} from '../controllers/formController';
import verifyJWT from '../middleware/verifyJWT';
import {
  createResponse,
  getAllResponses,
} from '../controllers/formResponseController';

import {
  getNotifications,
  regenerateWebhookSecret,
  testWebhook,
  updateNotifications,
} from '../controllers/formNotificationController';
import { webhookActionLimiter } from '../middleware/rateLimiters';

const router = Router();

router.route('/').get(verifyJWT, getAllForms).post(verifyJWT, createForm);
router.patch('/bulk-delete', verifyJWT, deleteForms);
router
  .route('/:id')
  .get(getForm)
  .patch(verifyJWT, updateForm)
  .delete(verifyJWT, deleteForm);
router
  .route('/:id/responses')
  .get(verifyJWT, getAllResponses)
  .post(createResponse);

router
  .route('/:id/notifications')
  .get(verifyJWT, getNotifications)
  .patch(verifyJWT, webhookActionLimiter, updateNotifications);
router.post(
  '/:id/notifications/webhook-secret',
  verifyJWT,
  webhookActionLimiter,
  regenerateWebhookSecret,
);
router.post(
  '/:id/notifications/webhook-test',
  verifyJWT,
  webhookActionLimiter,
  testWebhook,
);

export default router;
