import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { QueryFilter, Types } from 'mongoose';
import FormUpload, { type IFormUpload } from '../models/formUploadModel';
import FormResponse from '../models/formResponseModel';
import AppError from './appError';
import { env } from './env';
import logger from './logger';

/**
 * Disk storage for files attached to form responses.
 *
 * Unlike avatars (see storage.ts) these files are private: they are written
 * outside the `public` folder that express.static serves, are never sent to an
 * image host, and can only be read through the owner-only download endpoint.
 */

const serverRoot = path.join(__dirname, '..', '..');

export const uploadDir = path.resolve(
  env.UPLOAD_DIR || path.join(serverRoot, 'uploads'),
);

// Refuse a configuration that would publish every upload.
for (const publicDir of [
  path.resolve('public'),
  path.join(serverRoot, 'public'),
]) {
  if (uploadDir === publicDir || uploadDir.startsWith(publicDir + path.sep))
    throw new Error(
      `UPLOAD_DIR (${uploadDir}) must not be inside the public folder (${publicDir})`,
    );
}

/** Upload ids are 128 random bits in hex; nothing else is ever used as a file name. */
export const UPLOAD_ID_PATTERN = /^[a-f0-9]{32}$/;

export const newUploadId = () => crypto.randomBytes(16).toString('hex');

export const isUploadId = (value: unknown): value is string =>
  typeof value === 'string' && UPLOAD_ID_PATTERN.test(value);

export const uploadPath = (id: string) => {
  if (!isUploadId(id)) throw new AppError('No file found with that ID', 404);
  return path.join(uploadDir, id);
};

export const writeUploadFile = async (id: string, buffer: Buffer) => {
  await fs.promises.mkdir(uploadDir, { recursive: true });
  // 'wx' never overwrites an existing file.
  await fs.promises.writeFile(uploadPath(id), buffer, {
    flag: 'wx',
    mode: 0o600,
  });
};

export const removeUploadFile = async (id: string) => {
  try {
    await fs.promises.unlink(uploadPath(id));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
      logger.error({ err, id }, 'Could not delete an uploaded file');
  }
};

/** Deletes the matching upload records and their files. Returns how many. */
export const deleteUploads = async (filter: QueryFilter<IFormUpload>) => {
  const ids = (await FormUpload.find(filter).distinct('_id')) as string[];
  if (ids.length === 0) return 0;

  await FormUpload.deleteMany({ _id: { $in: ids } });
  await Promise.all(ids.map(removeUploadFile));
  return ids.length;
};

/** Every file of the given forms: attached to a response or still pending. */
export const deleteUploadsForForms = (formIds: Types.ObjectId[]) =>
  formIds.length === 0
    ? Promise.resolve(0)
    : deleteUploads({ form: { $in: formIds } });

/** Bytes used by all stored uploads. */
export const totalUploadBytes = async () => {
  const [result] = await FormUpload.aggregate<{ total: number }>([
    { $group: { _id: null, total: { $sum: '$size' } } },
  ]);
  return result?.total ?? 0;
};

const SWEEP_BATCH = 500;

/**
 * Deletes orphans older than `maxAgeMs`: files that were uploaded but never
 * submitted with a response, and files whose response no longer exists (a
 * crash between claiming the files and saving the response).
 */
export const sweepOrphanUploads = async (
  maxAgeMs = env.UPLOAD_ORPHAN_HOURS * 60 * 60 * 1000,
) => {
  const cutoff = new Date(Date.now() - maxAgeMs);
  let removed = 0;

  const pending = (await FormUpload.find({
    response: null,
    createdAt: { $lt: cutoff },
  })
    .limit(SWEEP_BATCH)
    .distinct('_id')) as string[];
  for (const id of pending) {
    // Only if still unclaimed: a response may have claimed it meanwhile.
    const deleted = await FormUpload.findOneAndDelete({
      _id: id,
      response: null,
    });
    if (!deleted) continue;
    await removeUploadFile(id);
    removed++;
  }

  const dangling = await FormUpload.aggregate<{ _id: string }>([
    { $match: { response: { $ne: null }, createdAt: { $lt: cutoff } } },
    {
      $lookup: {
        from: FormResponse.collection.name,
        localField: 'response',
        foreignField: '_id',
        as: 'owner',
      },
    },
    { $match: { owner: { $size: 0 } } },
    { $limit: SWEEP_BATCH },
    { $project: { _id: 1 } },
  ]);
  removed += await deleteUploads({
    _id: { $in: dangling.map(doc => doc._id) },
  });

  return removed;
};

const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/** Sweeps once now and then every hour. Call after the database is connected. */
export const startUploadSweeper = () => {
  const run = () =>
    sweepOrphanUploads()
      .then(removed => {
        if (removed > 0) logger.info({ removed }, 'Removed orphaned uploads');
      })
      .catch(err => logger.error(err, 'Orphaned upload sweep failed'));

  void run();
  // unref: the timer alone must not keep the process alive.
  return setInterval(run, SWEEP_INTERVAL_MS).unref();
};
