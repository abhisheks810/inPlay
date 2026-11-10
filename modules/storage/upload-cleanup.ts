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
