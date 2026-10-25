/** ## Modification Guide: authorization must finish successfully before any renderer or download begins. */
export async function runAuthorizedExport(
  authorize: () => Promise<boolean>,
  render: () => Promise<void>
): Promise<boolean> {
  if (!(await authorize())) return false;
  await render();
  return true;
}
