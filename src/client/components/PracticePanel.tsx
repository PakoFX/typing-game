import { usePractice, type SoloPhrase } from "../state/useSoloPhrase";
import { Retry } from "./Retry";

export function PracticePanel({ onPractice }: { onPractice: (phrase: SoloPhrase) => void }) {
  const { data, error, retry } = usePractice();

  return (
    <section className="panel" aria-labelledby="practice-title">
      <div className="panel-head"><h3 id="practice-title">Tus teclas difíciles</h3></div>
      {error ? <Retry error={error} retry={retry} /> :
        !data ? <p role="status">Cargando…</p> : (
          <>
            {data.weak.length ? (
              <ul className="weak-keys" aria-label="Porcentaje de aciertos por tecla">
                {data.weak.map(({ ch, accuracy }) => (
                  <li key={ch}><kbd>{ch}</kbd> {Math.round(accuracy * 100)}% de aciertos</li>
                ))}
              </ul>
            ) : (
              <p>Todavía no detectamos teclas difíciles. Practica con una frase al azar para reunir más datos.</p>
            )}
            <button className="btn btn-primary" onClick={() => onPractice(data.phrase)}>Practicar</button>
          </>
        )}
    </section>
  );
}
