import { ProfileAvatar } from "@/components/profile-avatar";
import styles from "./profile.module.css";

export function ProfileIdentity({ name, photo, role, assignment }: {
  name: string;
  photo?: string | null;
  role: string;
  assignment?: string;
}) {
  return <div className={styles.identity}>
    <ProfileAvatar name={name} src={photo} size={96} className={styles.avatar} />
    <div className={styles.identityText}>
      <h1>{name}</h1>
      <p className={styles.role}>{role}</p>
      {assignment && <p className={styles.assignment}>{assignment}</p>}
    </div>
  </div>;
}
