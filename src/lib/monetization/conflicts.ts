/** ## Modification Guide: map protected RPC conflict codes; never retry stale writes automatically. */
export function isEditConflict(error: { code?: string } | null): boolean {
  return error?.code === "PT409" || error?.code === "40001";
}
