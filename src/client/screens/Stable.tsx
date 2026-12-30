import { Credits } from "../components/Credits";
import { HorseIcon } from "../components/icons";
import { useWardrobe, Wardrobe } from "../components/Wardrobe";

export function Stable({ onBack }: { onBack: () => void }) {
  const wardrobe = useWardrobe();
  const { data } = wardrobe;
  return (
    <div className="stable">
      <div className="card-title"><h2>Establo</h2></div>
      {data && (
        <section className="panel stable-preview" data-run>
          <HorseIcon size={72} mount={data.mount} hat={data.hat} run />
          <p className="muted">Así te ven en la pista. Es solo adorno: no da ventaja.</p>
        </section>
      )}
      <Wardrobe wardrobe={wardrobe} className="panel" />
      <div className="results-actions">
        <button className="btn btn-ghost btn-lg" onClick={onBack}>Volver</button>
      </div>
      <Credits />
    </div>
  );
}
