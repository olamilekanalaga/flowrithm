import Link from "next/link";
import styles from "./auth-screen.module.css";

export function SignInOptions({ keepSignedIn = true }: { keepSignedIn?: boolean }) {
  return <div className={styles.options}>
    <label className={styles.remember}>
      <input name="keep_signed_in" type="checkbox" defaultChecked={keepSignedIn} />
      Keep me signed in
    </label>
    <Link href="/forgot-password">Forgot your password?</Link>
  </div>;
}
