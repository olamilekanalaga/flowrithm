"use client";

import Link from "next/link";
import { Card, DetailList } from "@/components/ui";
import { GuidedCompanyShell } from "@/features/saas/guided-company-shell";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { ProfileIdentity } from "./profile-identity";
import styles from "./profile.module.css";

export function GuidedProfile() {
  const { registration } = useGuidedRegistration();

  return <GuidedCompanyShell>
    {registration && <main className={styles.page}>
      <section className={styles.profileCard} aria-label="Profile">
        <ProfileIdentity
          name={[registration.details.firstName, registration.details.lastName].filter(Boolean).join(" ") || "Your profile"}
          photo={registration.photo}
          role="Company Admin"
          assignment={registration.details.companyName}
        />
        <div className={styles.menu}>
          <div className="actions">
            <Link className="button button-secondary" href="/register?edit=1&from=profile">Edit details and photo</Link>
          </div>
        </div>
      </section>
      <Card title="Account details">
        <DetailList label="Account details" items={[
          { label: "Email address", value: registration.details.email || undefined },
          { label: "Company phone number", value: registration.details.phone || undefined },
        ]} />
      </Card>
    </main>}
  </GuidedCompanyShell>;
}
