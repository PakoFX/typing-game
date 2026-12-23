export function Retry({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="error">
      {error instanceof Error ? error.message : "No se pudo completar la solicitud."}
      <button className="btn btn-ghost" onClick={retry}>Reintentar</button>
    </div>
  );
}
