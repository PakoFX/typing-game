/**
 * Todos los emojis del juego, sustituidos por iconos Phosphor.
 *
 * Se centralizan aquí para que el mapa emoji→icono sea revisable de un vistazo
 * y para no repetir tamaños ni pesos por toda la interfaz. Phosphor tiene
 * `Horse` de verdad, que es lo que decidió elegirlo frente a Lucide.
 */
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/csr/ClipboardText";
import { CrownIcon } from "@phosphor-icons/react/dist/csr/Crown";
import { FireIcon } from "@phosphor-icons/react/dist/csr/Fire";
import { FlagIcon } from "@phosphor-icons/react/dist/csr/Flag";
import { GearIcon } from "@phosphor-icons/react/dist/csr/Gear";
import { HeartIcon } from "@phosphor-icons/react/dist/csr/Heart";
import { HorseIcon as PhosphorHorse } from "@phosphor-icons/react/dist/csr/Horse";
import { HourglassIcon } from "@phosphor-icons/react/dist/csr/Hourglass";
import { MedalIcon } from "@phosphor-icons/react/dist/csr/Medal";
import { PaintBrushIcon } from "@phosphor-icons/react/dist/csr/PaintBrush";
import { DropIcon } from "@phosphor-icons/react/dist/csr/Drop";
import { GoogleLogoIcon } from "@phosphor-icons/react/dist/csr/GoogleLogo";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { RobotIcon } from "@phosphor-icons/react/dist/csr/Robot";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { CloudRainIcon } from "@phosphor-icons/react/dist/csr/CloudRain";
import { LockIcon } from "@phosphor-icons/react/dist/csr/Lock";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { DeviceMobileIcon } from "@phosphor-icons/react/dist/csr/DeviceMobile";
import { ShieldIcon } from "@phosphor-icons/react/dist/csr/Shield";
import { SkullIcon } from "@phosphor-icons/react/dist/csr/Skull";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { DEFAULT_MOUNT, findItem } from "../../shared/stable";
import type { Device } from "../../shared/protocol";
import { DEVICE_NAMES } from "../lib/device";
import { figureOf } from "../lib/gaits";
import { hatStyle, stableImage } from "../lib/hats";

export {
  ArrowDownIcon as ArrowDown,
  ArrowRightIcon as ArrowRight,
  ArrowUpIcon as ArrowUp,
  CheckCircleIcon as CheckCircle,
  ClipboardTextIcon as ClipboardText,
  CrownIcon as Crown,
  FireIcon as Fire,
  FlagIcon as Flag,
  GearIcon as Gear,
  HeartIcon as Heart,
  PhosphorHorse as Horse,
  HourglassIcon as Hourglass,
  MedalIcon as Medal,
  PaintBrushIcon as PaintBrush,
  DropIcon as Drop,
  EyeIcon as Eye,
  GoogleLogoIcon as GoogleLogo,
  RobotIcon as Robot,
  ShareNetworkIcon as ShareNetwork,
  CloudRainIcon as Storm,
  LockIcon as Lock,
  UserPlusIcon as UserPlus,
  UsersIcon as Users,
  ShieldIcon as Shield,
  SkullIcon as Skull,
  TrophyIcon as Trophy,
  WarningIcon as Warning,
  XIcon as X,
};

/**
 * El sprite de carrera es el dibujo de 🏇, no un icono de Phosphor.
 *
 * El caballo de Phosphor es una CABEZA de caballo y se lee como una pieza de
 * ajedrez; este lleva jinete y se entiende al instante a tamaño pequeño.
 *
 * El tinte es un hue-rotate por dorsal, como en la versión original.
 */
const TINTES = [
  "hue-rotate(0deg) saturate(4)",      // 1 castaño / naranja
  "hue-rotate(175deg) saturate(4)",    // 2 azul
  "hue-rotate(120deg) saturate(4)",    // 3 verde
  "hue-rotate(38deg) saturate(5) brightness(1.15)", // 4 dorado
  "hue-rotate(255deg) saturate(4)",    // 5 morado
  "hue-rotate(300deg) saturate(4)",    // 6 magenta
];

export function HorseIcon({
  slot = 0,
  size = 32,
  mount = DEFAULT_MOUNT,
  hat,
  tint,
  run = false,
}: {
  /** El dorsal decide el tinte, igual que decide los colores de cuadra. */
  slot?: number;
  color?: string;
  size?: number;
  /** Identificadores del establo. */
  mount?: string;
  hat?: string;
  /** Color con el que se tiñe la montura entera. Sin él va al natural. */
  tint?: string;
  /** Lista para correr: se mueve cuando algo que la contiene lleva `data-run`. */
  run?: boolean;
}) {
  const id = findItem("mount", mount)?.id ?? DEFAULT_MOUNT;
  // Al natural solo cambia el caballo, por dorsal: las demás ya se distinguen entre sí.
  const filter = id === DEFAULT_MOUNT && !tint ? TINTES[slot % TINTES.length] : undefined;
  const style = hatStyle(id, hat);
  const drawing = (
    <>
      <img className="mount-body" src={stableImage(id)} alt="" style={{ filter }} />
      {tint && <i className="mount-tint" style={{ background: tint, maskImage: `url(${stableImage(id)})` }} />}
    </>
  );
  const hatImage = style && <img className="mount-hat" src={stableImage(hat!)} alt="" style={style} />;
  const figure = run ? figureOf(id) : null;
  return (
    <span className="mount" style={{ fontSize: size }} aria-hidden="true">
      {figure ? (
        <span className="mount-gait" style={figure.gait}>
          <span className="mount-part mount-still" style={figure.body}>{drawing}</span>
          {figure.parts.map((part, i) => <span key={i} className="mount-part" style={part}>{drawing}</span>)}
          {hatImage}
        </span>
      ) : <>{drawing}{hatImage}</>}
    </span>
  );
}

/** Con qué juega: celular o computadora. */
export function DeviceMark({ device }: { device: Device | null }) {
  if (!device) return null;
  const Icon = device === "phone" ? DeviceMobileIcon : DesktopIcon;
  return (
    <span className="device-mark" role="img" aria-label={DEVICE_NAMES[device]} title={DEVICE_NAMES[device]}>
      <Icon size={15} />
    </span>
  );
}

/** Más de cinco corazones no caben en el carril. */
const MAX_HEARTS = 5;

/** ❤️ / 🖤 — las vidas restantes. */
export function Lives({ current, max }: { current: number; max: number }) {
  if (max > MAX_HEARTS) {
    return (
      <span className="lives lives-count" role="img" aria-label={`${current} de ${max} vidas`}>
        <HeartIcon size={14} weight={current > 0 ? "fill" : "regular"} className={current > 0 ? "life-on" : "life-off"} />
        {current}/{max}
      </span>
    );
  }
  return (
    <span className="lives" aria-label={`${current} de ${max} vidas`}>
      {Array.from({ length: max }, (_, i) => (
        <HeartIcon
          key={i}
          size={14}
          weight={i < current ? "fill" : "regular"}
          className={i < current ? "life-on" : "life-off"}
        />
      ))}
    </span>
  );
}

export function RankBadge({ rank }: { rank: number }) {
  const medalColor =
    rank === 1 ? "#e9c46a" : rank === 2 ? "#c7ccd1" : "#cd7f32";
  return (
    <span className="rank-badge">
      {rank <= 3 ? (
        <MedalIcon size={20} weight="fill" color={medalColor} />
      ) : null}
      <span>{rank}º</span>
    </span>
  );
}

/** 🔺🔻➖ — cambio de puesto respecto a la ronda anterior. */
export function RankDelta({ delta }: { delta: number }) {
  if (!Number.isFinite(delta) || delta === 0) {
    return (
      <span className="delta delta-same" title="sin cambios">
        <ArrowRightIcon size={12} />
      </span>
    );
  }
  return delta > 0 ? (
    <span className="delta delta-up" title={`sube ${delta}`}>
      <ArrowUpIcon size={12} weight="bold" />
      {delta}
    </span>
  ) : (
    <span className="delta delta-down" title={`baja ${-delta}`}>
      <ArrowDownIcon size={12} weight="bold" />
      {-delta}
    </span>
  );
}
