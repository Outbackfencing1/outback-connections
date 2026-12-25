type DbError = { code?: string; message: string } | null | undefined;

/** The table or function isn't there: the database step hasn't been run. */
export function isMissingTable(error: DbError): boolean {
  return !!error && ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "");
}
