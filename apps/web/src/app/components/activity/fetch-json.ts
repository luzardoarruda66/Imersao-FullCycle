/** A sessão não vale mais: o BFF já apagou o cookie; reler a casca leva a "Entrar" (LLD, seção 8). */
export class SessionEndedError extends Error {}

/** Uma leitura do BFF para o SWR. */
export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (response.status === 401) throw new SessionEndedError();
  if (!response.ok) throw new Error("A leitura de Atividade falhou.");
  return (await response.json()) as T;
}
