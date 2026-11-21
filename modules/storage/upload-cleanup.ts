// A failed publication response does not prove the metadata write failed.
// Preserve bytes unless D1 positively confirms they are unreferenced.
export async function cleanupFailedPublication(
  objectKey: string,
  isReferenced: (key: string) => Promise<boolean>,
  deleteObject: (key: string) => Promise<void>,
): Promise<boolean> {
  try {
    if (await isReferenced(objectKey)) {
      console.warn("video.upload.cleanup_skipped_referenced", { objectKey });
      return false;
    }
  } catch (error) {
    console.error("video.upload.cleanup_deferred", { objectKey, error });
    return false;
  }
  return cleanupUnpublishedVideo(objectKey, deleteObject);
}

export async function cleanupUnpublishedVideo(
  objectKey: string,
  deleteObject: (key: string) => Promise<void>,
): Promise<boolean> {
  try {
    await deleteObject(objectKey);
    return true;
  } catch (error) {
    // Preserve the stable object key so an operator can reconcile this orphan
    // with D1 before attempting a later cleanup. Never log uploaded bytes.
    console.error("video.upload.cleanup_failed", { objectKey, error });
    return false;
  }
}
