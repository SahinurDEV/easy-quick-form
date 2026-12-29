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
  getResponseSummary,
} from '../controllers/formResponseController';

import {
  getNotifications,
  regenerateWebhookSecret,
  testWebhook,
  updateNotifications,
} from '../controllers/formNotificationController';
import {
  downloadResponseFile,
  getUploadConfig,
  receiveUpload,
  resolveUploadTarget,
  storeUpload,
} from '../controllers/formUploadController';
import {
  getProtectionConfig,
  getSubmissionSettings,
  updateSubmissionSettings,
} from '../controllers/formSubmissionSettingsController';
import {
  submitLimiter,
  uploadLimiter,
  webhookActionLimiter,
} from '../middleware/rateLimiters';

const router = Router();

router.route('/').get(verifyJWT, getAllForms).post(verifyJWT, createForm);
router.patch('/bulk-delete', verifyJWT, deleteForms);
router.get('/upload-config', getUploadConfig);
router.get('/protection-config', getProtectionConfig);
router
  .route('/:id')
  .get(getForm)
  .patch(verifyJWT, updateForm)
  .delete(verifyJWT, deleteForm);
router
  .route('/:id/responses')
  .get(verifyJWT, getAllResponses)
  // Public: anyone with the link can answer, so it is rate limited per IP.
  .post(submitLimiter, createResponse);

// Owner only: counts and statistics over all responses.
router.get('/:id/responses/summary', verifyJWT, getResponseSummary);

// Public, like submitting the form itself: rate limited, and the target is
// checked before the body is read.
router.post(
  '/:id/uploads/:elementId',
  uploadLimiter,
  resolveUploadTarget,
  receiveUpload,
  storeUpload,
);
// Owner only. Uploaded files are never reachable through a static URL.
router.get(
  '/:id/responses/:responseId/files/:fileId',
  verifyJWT,
  downloadResponseFile,
);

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

// Owner only: spam protection and response limits of one form.
router
  .route('/:id/submission-settings')
  .get(verifyJWT, getSubmissionSettings)
  .patch(verifyJWT, updateSubmissionSettings);

export default router;
