import { goToGoogle } from "../lib/account-link";
import { useSubmit } from "../state/useSubmit";
import { FormError } from "./Field";
import { GoogleLogo } from "./icons";

export function GoogleButton({ label, link }: { label: string; link?: boolean }) {
  const { busy, error, submit } = useSubmit(() => goToGoogle(link));
  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => submit()}>
        <GoogleLogo size={17} weight="bold" /> {label}
      </button>
      <FormError>{error}</FormError>
    </>
  );
}
