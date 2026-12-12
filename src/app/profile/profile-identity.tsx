import { ProfileAvatar } from "@/components/profile-avatar";
import styles from "./profile.module.css";

export function ProfileIdentity({ name, photo, role, assignment, companyAvatar }: {
  name: string;
  photo?: string | null;
  role: string;
  assignment?: string;
  companyAvatar?: { name: string; logo?: string };
}) {
  return <div className={styles.identity}>
    <ProfileAvatar name={companyAvatar?.name ?? name} src={companyAvatar ? companyAvatar.logo : photo}
      size={96} className={companyAvatar ? styles.avatar + " company-avatar" : styles.avatar} />
    <div className={styles.identityText}>
      <h1>{name}</h1>
      <p className={styles.role}>{role}</p>
      {assignment && <p className={styles.assignment}>{assignment}</p>}
    </div>
  </div>;
}
