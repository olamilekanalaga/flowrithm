"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LinkButton } from "@/app/owner/_ui";
import { createGuidedProject, useGuidedProjects } from "@/features/saas/guided-project-store";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { ProjectCreationForm, ProjectsWorkspace } from "./_projects-workspace";

export function GuidedProjects() {
  const router = useRouter();
  const { registration } = useGuidedRegistration();
  const { projects } = useGuidedProjects();
  const [creating, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  if (!registration) return null;

  const companyName = registration.details.companyName.trim() ? registration.details.companyName : undefined;
  const company = { id: "registered-company", name: companyName ?? "Registered company" };

  function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;

    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    const location = String(fields.get("location") ?? "").trim();
    if (name.length < 2 || name.length > 160 || location.length < 2 || location.length > 160) {
      setError("Enter a project name and location.");
      return;
    }

    setError(undefined);
    try {
      const project = createGuidedProject({ name, location });
      event.currentTarget.reset();
      startTransition(() => router.push(`/app/projects/${project.id}/manage?result=created`));
    } catch {
      setError("The project could not be created. Try again.");
    }
  }

  return <ProjectsWorkspace companyName={companyName}
    projects={projects.map(project => ({ ...project, companyName, href: `/app/projects/${project.id}/manage`, canManage: true }))}
    managedCompanyCount={1} actions={<LinkButton href="/register?edit=1">Edit registration</LinkButton>}>
    <ProjectCreationForm companies={[company]} onSubmit={createProject} disabled={creating} error={error} />
  </ProjectsWorkspace>;
}
