import { useSWRConfig } from "swr";

/** Al entrar, salir o borrar la cuenta: nada de la anterior debe quedar en pantalla. */
export function useForgetData() {
  const { mutate } = useSWRConfig();
  return () => mutate(() => true, undefined, { revalidate: true });
}
